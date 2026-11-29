import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildLayerRun, clearedPointersOf, dsAnnotationsOf } from '../backend/src/custom-code/engine-layers.js';
import { engineHealth, traceProgram } from '../backend/src/custom-code/detect-engine.js';

// 步骤3：引擎事件 → layers[]（项目自己的层格式），结构层再用项目自己的 treeviz 真渲染一遍。
// 判据照 dom-leftover-test：每一步"画出来的结点/连线 == 层里的数据"，不残留、不抛异常。

const compilerReady = () => {
  try { return engineHealth().ok; } catch { return false; }
};
const SAMPLES = fileURLToPath(new URL('../drivenengine/base/samples/ds/', import.meta.url));

/* ---------------- 假 DOM（够 svg-stage / prim-dom 用） ---------------- */
function makeEl(tag) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    nodeName: String(tag || 'div'),
    className: '', textContent: '', dataset: {}, style: {}, attributes: {}, childNodes: [],
    classList: {
      _s: new Set(),
      add(...names) { names.forEach((n) => this._s.add(n)); },
      remove(...names) { names.forEach((n) => this._s.delete(n)); },
      contains(name) { return this._s.has(name); },
      toString() { return [...this._s].join(' '); },
    },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    appendChild(child) { this.childNodes.push(child); child.parentNode = this; return child; },
    removeChild(child) { const i = this.childNodes.indexOf(child); if (i >= 0) this.childNodes.splice(i, 1); return child; },
    remove() { if (this.parentNode && this.parentNode.removeChild) this.parentNode.removeChild(this); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return { x: 0, y: 0, width: 720, height: this.style.height ? parseFloat(this.style.height) : 300, left: 0, top: 0, right: 720, bottom: 300 }; },
    getContext() { return globalThis.__ctx; },
    addEventListener() {}, removeEventListener() {},
  };
  return el;
}

async function stageHarness() {
  globalThis.window = globalThis;
  globalThis.devicePixelRatio = 1;
  globalThis.location = { href: 'http://127.0.0.1/', search: '' };
  globalThis.document = { body: makeEl('body'), createElement: (t) => makeEl(t), createElementNS: (_ns, t) => makeEl(t) };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
  const mod = await import('../frontend/vendor/plus/app/svg-stage.js');
  return mod;
}

const countElements = (node) => {
  let total = 0;
  const walk = (el) => {
    for (const child of el.childNodes || []) { total += 1; walk(child); }
  };
  walk(node);
  return total;
};

/* 结构层现在走项目自己的 treeviz（不是 vendor 的 svg-stage）：它用 append/replaceChildren/children
   这套面，与上面给 svg-stage 准备的最小 DOM 不同，所以单开一份（同 tests/tree-view.test.mjs）。 */
function withTreeDom(run) {
  const previousDocument = globalThis.document;
  const makeNode = (tagName) => {
    const node = {
      tagName, attributes: {}, dataset: {}, classes: new Set(), children: [], textContent: '',
      style: { setProperty(name, value) { node.style[name] = value; } },
      append(...children) { node.children.push(...children); },
      replaceChildren(...children) { node.children = [...children]; },
      remove() { node.removed = true; },
      setAttribute(name, value) {
        node.attributes[name] = String(value);
        if (name === 'class') for (const token of String(value).split(/\s+/)) node.classes.add(token);
      },
    };
    node.classList = {
      add(...names) { for (const name of names) node.classes.add(name); },
      has(name) { return node.classes.has(name); },
    };
    Object.defineProperty(node, 'className', {
      set(value) { for (const token of String(value).split(/\s+/)) if (token) node.classes.add(token); },
      get() { return [...node.classes].join(' '); },
    });
    return node;
  };
  globalThis.document = {
    createElement: (tagName) => makeNode(tagName),
    createElementNS: (_namespace, tagName) => makeNode(tagName),
  };
  try { return run(); } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}
const countWhere = (root, predicate) => {
  let total = 0;
  const walk = (node) => { if (predicate(node)) total += 1; for (const child of node.children ?? []) walk(child); };
  walk(root);
  return total;
};
const countDataNodes = (root) => countWhere(root, (node) => node.attributes?.['data-node-id'] !== undefined);
const countLines = (root) => countWhere(root, (node) => node.tagName === 'line');

/* ---------------- 1. 折叠规则（合成事件，不依赖编译器） ---------------- */
test('数组事件 → style 1 层：按步累积、聚焦最后变化的元素', () => {
  const trace = { events: [
    ['S', 1], ['V', 1, 'a[0]', 'i', '5'], ['V', 1, 'a[1]', 'i', '1'],
    ['S', 2], ['V', 2, 'a[0]', 'i', '1'], ['V', 2, 'a[1]', 'i', '5'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['x', 'y'] });
  assert.equal(run.ok, true, run.error);
  assert.equal(run.style, 1);
  assert.deepEqual(run.families, ['array']);
  assert.deepEqual(run.steps[0].layers[0].data.values, [5, 1]);
  assert.deepEqual(run.steps[1].layers[0].data.values, [1, 5]);
  assert.deepEqual(run.steps[1].layers[0].roles.focus1, [0]);
});

test('链表事件（L + LE shape=list）→ style 3 层：结点按落库顺序连成后继链', () => {
  const trace = { events: [
    ['S', 1],
    ['L', 'p', 0, '10', 1000, 1], ['L', 'p', 1, '20', 2000, 1], ['L', 'p', 2, '30', 0, 0],
    ['LE', 'p', 3, 'list'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a'] });
  assert.equal(run.style, 3);
  const layer = run.steps.at(-1).layers.find((l) => l.style === 3);
  assert.ok(layer, '应有一层 style 3');
  assert.deepEqual(layer.data.nodes.map((n) => n.value), ['10', '20', '30']);
  assert.equal(layer.data.links.length, 2);
  assert.equal(layer.data.head, 'n0');
});

test('树事件（L + NM left/right + LE shape=tree）→ style 9 层：父子是真实索引，根是没有父亲的结点', () => {
  const trace = { events: [
    ['S', 1],
    ['L', 'root', 0, '1', 1000, 1], ['NM', 'root', 0, 'left=1'], ['NM', 'root', 0, 'right=2'],
    ['L', 'root', 1, '2', 2000, 0], ['NM', 'root', 1, 'left=-1'], ['NM', 'root', 1, 'right=-1'],
    ['L', 'root', 2, '3', 3000, 0], ['NM', 'root', 2, 'left=-1'], ['NM', 'root', 2, 'right=-1'],
    ['LE', 'root', 3, 'tree'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a'] });
  assert.equal(run.style, 9);
  const layer = run.steps.at(-1).layers.find((l) => l.style === 9);
  assert.deepEqual(layer.data.nodes.map((n) => n.label), ['1', '2', '3']);
  assert.equal(layer.data.nodes[0].left, 'n1');
  assert.equal(layer.data.nodes[0].right, 'n2');
  assert.deepEqual(layer.data.roots, ['n0']);
  assert.equal(layer.data.edgeTags && typeof layer.data.edgeTags, 'object');
});

test('图事件（N + NE）→ style 10 层：边只连到真实存在的结点', () => {
  const trace = { events: [
    ['S', 1], ['N', 'g', 0, 'A'], ['N', 'g', 1, 'B'], ['NE', 'g', 0, 1, 'next'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a'] });
  assert.equal(run.style, 10);
  const layer = run.steps.at(-1).layers[0];
  const ids = new Set(layer.data.nodes.map((n) => n.id));
  assert.ok(layer.data.edges.every((e) => ids.has(e.from) && ids.has(e.to)));
});

test('没有行事件 / 前面还没 dump 出结构：要么报错，要么把空白步骤丢掉', () => {
  assert.equal(buildLayerRun({ trace: { events: [] } }).ok, false);
  const run = buildLayerRun({ trace: { events: [['S', 1], ['S', 2], ['L', 'p', 0, '9', 0, 0], ['LE', 'p', 1, 'list']] }, sourceLines: ['a'] });
  assert.equal(run.ok, true);
  assert.equal(run.steps.length, 1, '只有 dump 之后的那一步有层');
  assert.equal(run.stats.droppedSteps, 1);
});

/* ---------------- 2. 真渲染：结构层 → 项目自己的 treeviz 内核 ---------------- */
test('结构层能进项目自己的视图渲染：每步结点/连线数与层数据一致，不抛异常', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const { createLayerAdapter, layerOf } = await import('../frontend/src/features/custom-code/engine-frame.js');
  const trace = { events: [
    ['S', 1], ['V', 1, 'a[0]', 'i', '3'], ['V', 1, 'a[1]', 'i', '1'],
    ['S', 2], ['V', 2, 'a[0]', 'i', '1'], ['V', 2, 'a[1]', 'i', '3'],
    ['S', 3], ['L', 'root', 0, '1', 1000, 1], ['NM', 'root', 0, 'left=1'], ['NM', 'root', 0, 'right=2'],
    ['L', 'root', 1, '2', 2000, 0], ['L', 'root', 2, '3', 3000, 0], ['LE', 'root', 3, 'tree'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a', 'b', 'c'] });
  assert.equal(run.ok, true);
  const structureSteps = run.steps.filter((step) => layerOf(step));
  assert.ok(structureSteps.length >= 1, '至少一步带结构层');

  const view = withTreeDom(() => {
    const instance = createStructureView({ title: '链/树', adapter: createLayerAdapter() });
    instance.setRun(run);
    for (const step of run.steps) instance.showStep(step);
    return instance;
  });
  for (const step of structureSteps) {
    const layer = layerOf(step);
    const dataNodes = layer.data.nodes ?? [];
    const dataEdges = layer.style === 3
      ? (layer.data.links ?? []).length
      : dataNodes.reduce((total, node) => total + (node.left ? 1 : 0) + (node.right ? 1 : 0), 0);
    const drawnNodes = countDataNodes(view.element);
    const drawnLines = countLines(view.element);
    assert.ok(drawnNodes >= dataNodes.length, `第 ${step.stepIndex} 步结点少画了：DOM ${drawnNodes} / 层 ${dataNodes.length}`);
    assert.equal(drawnLines, dataEdges, `第 ${step.stepIndex} 步连线数应等于层里的边数`);
  }
  view.destroy();
});

/* ---------------- 3. 端到端：真编译 → 折叠 → 层 ---------------- */
test('端到端（链表）：真编译插桩 → style 3 层，结点链与程序输出一致', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = await readFile(SAMPLES + '02_linklist.c', 'utf8');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000 });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const run = buildLayerRun({ trace, sourceLines: code.split('\n') });
  assert.equal(run.ok, true);
  assert.ok(run.families.includes('list'), '应识别出链表：' + run.families.join(','));
  const counts = run.stats.nodeCounts.filter((row) => row.shape === 'list');
  assert.ok(counts.length >= 1, '至少有一个链表结构');
  const best = counts.reduce((a, b) => (a.nodes >= b.nodes ? a : b));
  assert.ok(best.nodes >= 3, '链表结点数偏少：' + JSON.stringify(counts));
  const layer = run.steps.at(-1).layers.find((item) => item.style === 3);
  assert.ok(layer.data.nodes.length >= 3);
  assert.equal(layer.data.links.length, layer.data.nodes.length - 1);
});

test('端到端（二叉树）：真编译插桩 → style 9 层，7 结点带左/右孩子且只有一个根', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = await readFile(SAMPLES + '07_bitree.c', 'utf8');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000 });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const run = buildLayerRun({ trace, sourceLines: code.split('\n') });
  assert.equal(run.ok, true);
  assert.ok(run.families.includes('tree'), '应识别出树：' + run.families.join(','));
  const treeRow = run.stats.nodeCounts.find((row) => row.shape === 'tree' && row.nodes >= 7);
  assert.ok(treeRow, '应有 ≥7 结点的树结构：' + JSON.stringify(run.stats.nodeCounts));
  /* 遍历过程里 p 会一路走到叶子，最后一步的层可能只有一两个结点；
     这里找"结点最多的那一层"，那才是整棵树被 dump 出来的样子。 */
  const treeLayers = run.steps.flatMap((step) => step.layers.filter((item) => item.style === 9));
  const layer = treeLayers.reduce((best, item) => (!best || item.data.nodes.length > best.data.nodes.length ? item : best), null);
  assert.ok(layer, '没有任何 style 9 层');
  assert.equal(layer.data.nodes.length >= 7, true, '最大树层只有 ' + layer.data.nodes.length + ' 个结点');
  assert.equal(layer.data.roots.length, 1, '根必须唯一：' + JSON.stringify(layer.data.roots));
  const ids = new Set(layer.data.nodes.map((node) => node.id));
  for (const node of layer.data.nodes) {
    for (const key of ['left', 'right']) {
      if (node[key]) assert.ok(ids.has(node[key]), `${node.id}.${key} 指向了不存在的结点 ${node[key]}`);
    }
  }
  assert.ok(layer.data.nodes.some((node) => node.left || node.right), '至少要有一个结点有孩子');
});

/* ---------------- 4. 整程序模式的接线（浏览器里最容易断的一环） ---------------- */
import { createEngineProgramRun } from '../frontend/src/features/custom-code/engine-program.js';

test('整程序接线：把 /api/detect/trace 的结果组装成结构族 run（层数据原样带出来）', async () => {
  const calls = [];
  const runEngineProgram = createEngineProgramRun({
    request: async (path, opts) => {
      calls.push({ path, opts });
      return {
        ok: true,
        degradedMode: 'full',
        layerRun: {
          ok: true,
          style: 9,
          families: ['tree'],
          steps: [
            { stepIndex: 0, lineId: '5', layers: [{ id: 'tree:root', style: 9, title: 'root', props: {}, data: { nodes: [{ id: 'n0', label: '1' }], roots: ['n0'] }, roles: {} }] },
            { stepIndex: 1, lineId: '7', layers: [{ id: 'tree:root', style: 9, title: 'root', props: {}, data: { nodes: [{ id: 'n0', label: '1' }, { id: 'n1', label: '2' }], roots: ['n0'] }, roles: {} }] },
          ],
        },
      };
    },
    now: () => 1234567890,
  });
  const code = 'int main(void){\n  /* 1 */\n  return 0;\n}';
  const run = await runEngineProgram({ code, language: 'c' });
  assert.equal(calls[0].path, '/api/detect/trace');
  assert.equal(calls[0].opts.body.withLayers, true);
  assert.equal(calls[0].opts.body.code, code);

  assert.equal(run.plus, true, '必须走 plus 分支（自定义代码的 run 形态）');
  assert.equal(run.structure, 'structure', '结构族按结构视图渲染（treeviz / 图预览），不走数组视图');
  assert.equal(run.algorithm, 'custom-engine');
  assert.equal(run.style, 9);
  assert.equal(run.steps.length, 2);
  assert.equal(run.rawSteps.length, 2, 'rawSteps 与 steps 同源（历史消费者还在读）');
  assert.deepEqual(run.steps.map((step) => step.lineId), ['5', '7']);
  assert.equal(run.steps.at(-1).done, true);
  assert.equal(run.steps[0].done, false);
  assert.equal(run.steps[0].layers.length, 1);
  assert.equal(run.sourceLines.length, 4);
  assert.ok(run.steps.every((step) => step.variables.line === Number(step.lineId)));
});

test('整程序接线：编译失败/折叠失败都要抛出可读错误，不返回半成品', async () => {
  const failing = createEngineProgramRun({ request: async () => ({ ok: false, stage: 'compile', log: 'main.c(3): Error! E1011' }) });
  await assert.rejects(() => failing({ code: 'x' }), /E1011/);

  const noLayers = createEngineProgramRun({ request: async () => ({ ok: true, layerRun: { ok: false, error: '引擎没有产生任何行事件（S）' } }) });
  await assert.rejects(() => noLayers({ code: 'x' }), /没有产生任何行事件/);

  const bare = createEngineProgramRun({ request: async () => ({ ok: true }) });
  await assert.rejects(() => bare({ code: 'x' }), /没能折叠出可画的结构/);
});

/* ---------------- 5. 数组裁剪 / 长度标量 / 栈队列语义 ---------------- */
test('数组裁剪：普通数组按声明范围展示，未写过的格子标 ?（不裁掉、也不摆垃圾）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int trap(int height[], int n) {',
    '  int leftMax[32], rightMax[32], ans = 0, i;',
    '  leftMax[0] = height[0];',
    '  for (i = 1; i < n; ++i) {',
    '    leftMax[i] = (leftMax[i - 1] > height[i]) ? leftMax[i - 1] : height[i];',
    '  }',
    '  rightMax[n - 1] = height[n - 1];',
    '  for (i = n - 2; i >= 0; --i) {',
    '    rightMax[i] = (rightMax[i + 1] > height[i]) ? rightMax[i + 1] : height[i];',
    '  }',
    '  for (i = 0; i < n; ++i) {',
    '    ans += ((leftMax[i] < rightMax[i]) ? leftMax[i] : rightMax[i]) - height[i];',
    '  }',
    '  return ans;',
    '}',
    'int main(void) {',
    '  int height[12] = {0,1,0,2,1,0,1,3,2,1,2,1};',
    '  printf("%d\\n", trap(height, 12));',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const layers = trace.layerRun.steps.at(-1).layers;
  const byName = new Map(layers.map((layer) => [layer.title, layer]));
  const height = byName.get('height');
  const leftMax = byName.get('leftMax');
  const rightMax = byName.get('rightMax');
  assert.ok(height && leftMax && rightMax, '三个数组层都应在：' + [...byName.keys()].join(','));
  assert.equal(height.data.values.length, 12);
  /* 普通数组不再按"写过的最大下标/最短数组"裁剪（评审报告 §2）：
     声明 32 格 → 采样 16 格全部列出，写过的 12 格是真实值，剩下 4 格标 ?。 */
  assert.equal(leftMax.data.values.length, 16, 'leftMax 应按采样长度展示：' + JSON.stringify(leftMax.data.values));
  assert.equal(rightMax.data.values.length, 16);
  assert.deepEqual(leftMax.data.values.slice(0, 12), [0, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
  assert.deepEqual(rightMax.data.values.slice(0, 12), [3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 1]);
  for (const layer of [leftMax, rightMax]) {
    assert.deepEqual(layer.data.labels.slice(12), ['?', '?', '?', '?'], layer.title + ' 未写过的格子要标 ?：' + JSON.stringify(layer.data.labels));
  }
  for (const layer of [height, leftMax, rightMax]) {
    assert.ok(layer.data.values.every((v) => Math.abs(v) < 1e6), layer.title + ' 里不该有未初始化栈垃圾');
  }
});

test('数组方向语义：顺序栈按 top 裁长度，空栈那一步是空数组', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int s[16];',
    '  int top = -1;',
    '  int i;',
    '  for (i = 1; i <= 4; i++) {',
    '    top = top + 1;',
    '    s[top] = i * 10;',
    '  }',
    '  while (top >= 0) {',
    '    printf("%d ", s[top]);',
    '    top = top - 1;',
    '  }',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  /* 顺序栈现在走 style 7（竖版栈视图）：元素在 data.cells 里，不是 data.values */
  const sizes = [];
  for (const step of trace.layerRun.steps) {
    const layer = step.layers[0];
    if (!layer) continue;
    const n = layer.style === 7 ? (layer.data.cells || []).length : (layer.data.values || []).length;
    if (sizes[sizes.length - 1] !== n) sizes.push(n);
  }
  assert.deepEqual(sizes, [1, 2, 3, 4, 3, 2, 1, 0],
    '栈内元素数必须跟着 top 走（最后一步是空栈）：' + sizes.join(' → '));
  const semantic = trace.layerRun.steps[0].layers[0].data.semantic;
  assert.ok(semantic, '数组应带方向语义');
  assert.match(semantic.zh + semantic.direction, /顺序栈|末尾进出/, JSON.stringify(semantic));
});

test('普通数组没有栈/队列语义（不硬套标签）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int a[4];',
    '  int i;',
    '  for (i = 0; i < 4; i++) {',
    '    a[i] = i * i;',
    '  }',
    '  printf("%d\\n", a[3]);',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  for (const step of trace.layerRun.steps) {
    for (const layer of step.layers) {
      if (layer.style !== 1) continue;
      assert.equal(layer.data.semantic, undefined, '不该给普通数组套栈/队列语义：' + JSON.stringify(layer.data.semantic));
    }
  }
});

/* ---------------- 6. 栈/队列视图（与普通数组区分开） ---------------- */
test('顺序栈：走 style 7 竖版栈视图（带 top、容量），元素数跟着 top 走', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int s[8];',
    '  int top = -1;',
    '  int i;',
    '  for (i = 1; i <= 3; i++) {',
    '    top = top + 1;',
    '    s[top] = i * 10;',
    '  }',
    '  printf("%d\\n", s[top]);',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 3000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const stackSteps = trace.layerRun.steps.filter((step) => (step.layers[0] || {}).style === 7);
  assert.ok(stackSteps.length >= 5, '栈视图步数偏少：' + stackSteps.length);
  const layer = trace.layerRun.steps.at(-1).layers[0];
  assert.equal(layer.style, 7, '顺序栈必须用竖版栈视图');
  assert.equal(layer.data.cells.length, 3);
  assert.equal(layer.data.top, 2, 'top 指向最后一个元素');
  assert.equal(layer.data.capacity, 8, '容量记的是声明长度');
  assert.match(String(layer.data.topLabel), /top/);
  assert.match(String(layer.data.bottomLabel), /bottom/);
  const semantic = layer.data.semantic;
  assert.ok(semantic && /栈/.test(semantic.zh), '应带栈语义：' + JSON.stringify(semantic));
  // 元素随 top 增长
  const sizes = trace.layerRun.steps.filter((s) => (s.layers[0] || {}).style === 7).map((s) => s.layers[0].data.cells.length);
  assert.ok(sizes.includes(1) && sizes.includes(2) && sizes.includes(3), '栈内元素数应逐步变化：' + sizes.join(','));
});

test('循环队列：横版数组 + front 指针 + 队头出队尾进语义', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int q[8];',
    '  int front = 0;',
    '  int rear = 0;',
    '  int i;',
    '  for (i = 1; i <= 3; i++) {',
    '    q[rear] = i * 10;',
    '    rear = (rear + 1) % 8;',
    '  }',
    '  printf("%d\\n", q[front]);',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 3000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const layer = trace.layerRun.steps.at(-1).layers[0];
  assert.equal(layer.style, 1, '队列是横版数组');
  assert.match(String(layer.data.semantic && layer.data.semantic.zh), /队列/, '应带队列语义');
  assert.match(String(layer.data.semantic.direction), /队头出|FIFO/);
  const pointers = layer.roles.pointers || [];
  assert.ok(pointers.some((p) => p.id === 'front' && Number.isInteger(p.index)), '应画出 front 指针：' + JSON.stringify(pointers));
});

test('普通数组不套栈/队列：仍是 style 1、没有方向语义，指针只有它自己的下标', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int a[4];',
    '  int i;',
    '  for (i = 0; i < 4; i++) {',
    '    a[i] = i * i;',
    '  }',
    '  printf("%d\\n", a[3]);',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  const layer = trace.layerRun.steps.at(-1).layers[0];
  assert.equal(layer.style, 1);
  assert.equal(layer.data.semantic, undefined, '普通数组不该有方向语义');
  /* 指针现在常驻（用户 2026-11-26）：`i` 是这个数组自己的下标，会一直在；
     但绝不能冒出栈/队列的游标（front / rear / top）。 */
  const ids = (layer.roles.pointers || []).map((pointer) => pointer.id);
  assert.deepEqual(ids, ['i'], '只有它自己的下标 i：' + JSON.stringify(ids));
  for (const forbidden of ['front', 'rear', 'top']) assert.ok(!ids.includes(forbidden), '不该有 ' + forbidden);
});

test('栈视图能进仓内 vendor 的 svg-stage 渲染：每步 DOM 元素数 ≥ 图元数、不抛异常', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int s[6];',
    '  int top = -1;',
    '  int i;',
    '  for (i = 1; i <= 3; i++) {',
    '    top = top + 1;',
    '    s[top] = i;',
    '  }',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  const { createStage } = await stageHarness();
  const host = makeEl('div');
  host.clientWidth = 720;
  const stage = createStage(host);
  let rendered = 0;
  for (const step of trace.layerRun.steps) {
    if (!step.layers.length) continue;
    const metrics = stage.render(step.layers, { animate: true });
    assert.ok(metrics.prims > 0, '第 ' + step.stepIndex + ' 步没有图元');
    assert.ok(countElements(host) >= metrics.prims);
    rendered += 1;
  }
  assert.ok(rendered >= 5, '至少渲染 5 步：' + rendered);
  stage.clear();
});

/* ---------------- 6.5 栈卡片 / 数组卡片的版式（用户看图后的要求） ---------------- */
test('一般数组卡片：同一格上的多个指针不许重叠', async () => {
  const { layout } = await import('../frontend/vendor/plus/vendor/engine/renderers/one-array.js');
  const layer = {
    style: 1,
    props: { shape: 0, showValues: true },
    data: { name: 'trow', values: [0, 1, 0, 0, 0], labels: ['0', '1', '?', '?', '?'] },
    roles: { pointers: [{ id: 't', label: 't', index: 1 }, { id: 'i', label: 'i', index: 1 }, { id: 'j', label: 'j', index: 2 }] },
  };
  const prims = layout(layer, { x: 0, y: 0, w: 620, h: 300 }, {}).prims;
  const chips = prims.filter((p) => /^ptr-[a-z]$/.test(p.key)).map((p) => ({ key: p.key, x: p.x, y: p.y }));
  assert.equal(chips.length, 3, '三个指针都要画：' + JSON.stringify(chips));
  /* 同一格（index 1）上的 t 与 i 必须错开（上下错开或左右错开，总之不能同一个点） */
  const sameCell = chips.filter((chip) => chip.key === 'ptr-t' || chip.key === 'ptr-i');
  assert.equal(sameCell.length, 2);
  assert.ok(sameCell[0].x !== sameCell[1].x || sameCell[0].y !== sameCell[1].y,
    '同格的两个指针叠在同一点了：' + JSON.stringify(sameCell));
});

test('一般数组卡片：不画坐标系，只保留格子与下标行（下标 = 数组长度）', async () => {
  const { layout } = await import('../frontend/vendor/plus/vendor/engine/renderers/one-array.js');
  const layer = {
    style: 1,
    props: { shape: 0, showGrid: true, showLine: false, showValues: true },
    data: { name: 'post', values: [3, 5, 2, -3, -1, 0, 0, 0], labels: ['3', '5', '2', '-3', '-1', '?', '?', '?'] },
    roles: { pointers: [{ id: 'pn', label: 'pn', index: 4 }] },
  };
  const prims = layout(layer, { x: 0, y: 0, w: 620, h: 300 }, {}).prims;
  const keys = prims.map((p) => p.key);
  /* 坐标系（X/Y 轴 + 箭头 + X/Y 字样）与竖直网格线都不该再出现 —— 即使 props.showGrid 是 true */
  assert.deepEqual(keys.filter((key) => /^axis-|^grid-/.test(key)), [], '一般数组不该有坐标系/网格：' + keys.join(','));
  /* 下标行必须留着：它就是"数组有多长"的唯一线索 */
  const idx = prims.filter((p) => /^idx-/.test(p.key));
  assert.equal(idx.length, 8, '8 格就要有 8 个下标');
  assert.deepEqual(idx.map((p) => p.text), ['0', '1', '2', '3', '4', '5', '6', '7']);
  assert.equal(keys.filter((key) => /^cell-/.test(key)).length, 8, '格子还在');
  assert.equal(keys.filter((key) => /^val-/.test(key)).length, 8, '值还在');
  assert.ok(keys.includes('ptr-pn'), '指针药丸要保留');
  /* 下标紧贴格子下方，不额外留出"轴线"那一大截空白 */
  const cell = prims.find((p) => p.key === 'cell-0');
  assert.ok(idx[0].y > cell.y + cell.h, '下标要在格子下方');
  assert.ok(idx[0].y - (cell.y + cell.h) <= 24, '下标与格子之间不该再留轴线的空隙：' + (idx[0].y - (cell.y + cell.h)));
});
test('栈卡片：格子宽度是默认的三分之一，栈顶/栈底只用文字提示且都在右侧', async () => {
  const { layout } = await import('../frontend/vendor/plus/vendor/engine/renderers/stack-heap.js');
  const cells = [3, 0, 0, 0, 0].map((value, i) => ({ value, label: '#' + i }));
  const layerOf = (data) => ({ style: 7, props: { cellH: 30, cellW: 150 }, data, roles: {} });
  const rect = { x: 0, y: 0, w: 650, h: 300 };
  const rich = layout(layerOf({
    name: 'infix', cells, top: 4, capacity: 5,
    topLabel: 'top（栈顶）', bottomLabel: 'bottom（栈底）',
  }), rect, {});
  const cellRects = rich.prims.filter((p) => String(p.key || '').startsWith('cell-') && p.kind === 'rect');
  assert.equal(cellRects.length, 5);
  assert.equal(cellRects[0].w, 50, '格子宽度应是 150 的三分之一：' + cellRects[0].w);
  assert.ok(cellRects[0].w <= rect.w * 0.2, '窄格子不能超过画布宽度的 20%');

  const right = cellRects[0].x + cellRects[0].w;
  const top = rich.prims.find((p) => p.key === 'top');
  const bottom = rich.prims.find((p) => p.key === 'bottom');
  assert.ok(top && bottom, '栈顶栈底两个提示都要在');
  assert.ok(!rich.prims.some((p) => p.key === 'top' && p.kind === 'chip'), '栈顶只用文字，不再画胶囊');
  assert.equal(top.text, 'top（栈顶）');
  assert.equal(bottom.text, 'bottom（栈底）');
  for (const hint of [top, bottom]) {
    assert.ok(hint.x > right, '提示必须放在格子右侧（x=' + hint.x + '，格子右边界=' + right + '）');
    assert.equal(hint.align, 'left', '提示左对齐，别向右溢出画布');
  }
  assert.ok(bottom.y > top.y, '栈底提示应在栈顶提示下方');

  /* 单元素：栈顶＝栈底同一格，两个提示要错开，不能叠成一团 */
  const single = layout(layerOf({ cells: [{ value: 7, label: '#0' }], top: 0, capacity: 8, topLabel: 'top', bottomLabel: 'bottom' }), rect, {});
  const singleTop = single.prims.find((p) => p.key === 'top');
  const singleBottom = single.prims.find((p) => p.key === 'bottom');
  assert.ok(Math.abs(singleTop.y - singleBottom.y) > 6, '单元素时两个提示要错开：' + singleTop.y + ' / ' + singleBottom.y);

  /* 空栈：也要给两个文字提示（空着也不能没有任何说明） */
  const empty = layout(layerOf({ cells: [], top: -1, capacity: 4, topLabel: 'top', bottomLabel: 'bottom' }), rect, {});
  assert.ok(empty.prims.find((p) => p.key === 'top') && empty.prims.find((p) => p.key === 'bottom'), '空栈也要有顶/底提示');
});

/* ---------------- 7. 整程序 run 的分流：数组走本项目链路（有动画），结构走 svg 卡片 ---------------- */
test('纯数组的整程序走本项目的数组链路（structure=array，steps 带 array）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const { createEngineProgramRun } = await import('../frontend/src/features/custom-code/engine-program.js');
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int a[5];',
    '  int i;',
    '  for (i = 0; i < 5; i++) {',
    '    a[i] = i * i;',
    '  }',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  const run = await createEngineProgramRun({ request: async () => ({ ok: true, degradedMode: trace.degradedMode, layerRun: trace.layerRun }) })({ code, language: 'c' });
  assert.equal(run.structure, 'array', '纯数组必须走数组链路（否则没有数组动画）');
  assert.ok(run.steps.some((step) => step.array.length > 0), 'steps.array 不能一直是空数组');
  assert.ok(run.steps.some((step) => step.event === 'write'), '值变化的那一步要标成 write（CSS 写入动画靠它）');
  assert.equal(run.steps.at(-1).done, true);
  assert.deepEqual(run.steps.at(-1).result, [0, 1, 4, 9, 16]);
  /* 本项目数组链路的帧构造器必须能吃下这些 steps，否则页面上是空白 */
  const { asFrameBuilder } = await import('../frontend/vendor/plus/app/host-frame.js');
  const doc = { createElementNS: (_n, t) => makeEl(t) };
  const frames = run.steps.map((step) => asFrameBuilder(step, { doc })).filter(Boolean);
  assert.ok(frames.length > 0, 'asFrameBuilder 必须能构造出帧');
  /* 一帧的 cells 永远是"一张 svg"（宿主契约），格子是它的子结点 —— 数格子，不数 cells.length */
  const cellsOf = (frame) => frame.cells[0].childNodes.filter((n) => String(n.attributes.class || '').includes('prototype-array-cell'));
  assert.ok(frames.some((frame) => cellsOf(frame).length >= 3), '帧里格子数应与数组长度对应：' + frames.map((f) => cellsOf(f).length).join(','));
  assert.deepEqual(cellsOf(frames.at(-1)).map((c) => (c.childNodes[0].childNodes[1] || {}).textContent), ['0', '1', '4', '9', '16']);
});

test('结构族的整程序仍走 svg 卡片（structure=structure，steps.array 为空）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const { createEngineProgramRun } = await import('../frontend/src/features/custom-code/engine-program.js');
  const code = [
    '#include <stdio.h>',
    '#include <stdlib.h>',
    'typedef struct N { int k; struct N *next; } N;',
    'int main(void) {',
    '  N* h = (N*)malloc(sizeof(N));',
    '  h->k = 1;',
    '  h->next = 0;',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  const run = await createEngineProgramRun({ request: async () => ({ ok: true, degradedMode: trace.degradedMode, layerRun: trace.layerRun }) })({ code, language: 'c' });
  assert.equal(run.structure, 'structure');
  assert.ok(run.steps.every((step) => step.array.length === 0), '结构族不需要 step.array');
  assert.ok(run.steps.some((step) => (step.layers || []).some((layer) => layer.style === 3)), '链表应折成 style 3 层');
});

/* ---------------- 8. 每步指针 / 聚焦：自定义代码的"动画跟着执行走" ---------------- */
test('数组游标：只有"当下标/计数器用过"的变量才画指针（暂存值 t 不算）', () => {
  const trace = { events: [
    ['S', 1], ['V', 1, 'a[0]', 'i', '5'], ['V', 1, 'a[1]', 'i', '1'], ['V', 1, 'i', 'i', '0'], ['V', 1, 't', 'i', '5'],
    ['S', 2], ['V', 2, 't', 'i', '7'], ['V', 2, 'i', 'i', '1'],
  ] };
  /* 源码第 1 行用 i 当下标；第 2 行把数组值取到 t 里（t 是值，不是游标） */
  const run = buildLayerRun({ trace, sourceLines: ['a[i] = 0;', 't = a[i];'] });
  assert.equal(run.ok, true);
  const first = run.steps[0].layers[0].roles.pointers || [];
  assert.deepEqual(first.map((p) => p.id + '@' + p.index), ['i@0'], '第 1 步应只画 i：' + JSON.stringify(first));
  const second = run.steps[1].layers[0].roles.pointers || [];
  assert.deepEqual(second.map((p) => p.id), ['i'], '第 2 步仍有 i（下标），但绝不能出现 t：' + JSON.stringify(second));
});

test('循环头里的计数器也算游标：for (j = 0; j < n - 1 - i; j++) 的 i / j 都要画', () => {
  const trace = { events: [
    ['S', 1], ['V', 1, 'i', 'i', '0'], ['V', 1, 'j', 'i', '0'], ['V', 1, 'n', 'i', '4'],
    ['S', 2], ['V', 2, 'a[0]', 'i', '3'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['', 'for (j = 0; j < n - 1 - i; j++) {', 'x = a[0];'] });
  const ptrs = (run.steps[0].layers[0].roles.pointers || []).map((p) => p.id).sort();
  assert.deepEqual(ptrs, ['i', 'j'], '循环头的 i / j 都要画，长度标量 n 不画：' + JSON.stringify(ptrs));
});

test('链表指针：多个指针变量按"链头地址"对到同一层的结点上（不是每个变量各画一张）', () => {
  const trace = { events: [
    ['S', 1],
    ['L', 'head', 0, '10', 1000, 1], ['L', 'head', 1, '20', 2000, 1], ['LE', 'head', 2, 'list'],
    ['L', 'cur', 0, '20', 2000, 1], ['LE', 'cur', 1, 'list'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a'] });
  const headLayer = run.steps.at(-1).layers.find((l) => l.id === 'list:head');
  assert.ok(headLayer, '应有 head 层');
  const byId = new Map((headLayer.roles.pointers || []).map((p) => [p.id, p.node]));
  assert.equal(byId.get('head'), 'n0', 'head 应指第 0 个结点：' + JSON.stringify([...byId]));
  assert.equal(byId.get('cur'), 'n1', 'cur 指向地址 2000 的结点（n1）：' + JSON.stringify([...byId]));
  assert.deepEqual(headLayer.roles.focus1, ['n0'], '本行的 head 同时是聚焦结点');
});

test('指针空掉（LE count=0）后不能还挂在原来的结点上', () => {
  const trace = { events: [
    ['S', 1],
    ['L', 'p', 0, '10', 1000, 1], ['LE', 'p', 1, 'list'],
    ['S', 2],
    ['LE', 'p', 0, 'list'],
  ] };
  const run = buildLayerRun({ trace, sourceLines: ['a', 'b'] });
  const last = run.steps.at(-1).layers.find((l) => l.style === 3);
  assert.equal((last.roles.pointers || []).length, 0, '指针变 NULL 后不该再画：' + JSON.stringify(last.roles));
});

test('宿主数组帧：自由指针用同一套 .prototype-marker（键=变量名，供 FLIP 量取），focus 用 is-comparing', async () => {
  const { asFrameBuilder } = await import('../frontend/vendor/plus/app/host-frame.js');
  const doc = { createElementNS: (_n, t) => makeEl(t) };
  const frame = asFrameBuilder({
    array: [5, 2, 9, 1],
    variables: { left: null, right: null, mid: null },
    event: 'write',
    pointers: [{ id: 'j', label: 'j', index: 1 }],
    focus: [1],
  }, { doc });
  assert.ok(frame, '应能构造帧');
  const chart = frame.cells[0];
  const markers = chart.childNodes.filter((n) => String(n.attributes.class || '').includes('prototype-marker'));
  assert.equal(markers.length, 1, '应有一个指针药丸：' + markers.map((m) => m.attributes.class).join(','));
  assert.match(String(markers[0].attributes.class), /is-free/);
  assert.equal(markers[0].attributes['data-ptr'], 'j', 'FLIP 靠 data-ptr / map 键对齐');
  assert.equal(markers[0].childNodes[1].textContent, 'j', '药丸文字必须是变量名（不是 L/R/M）');
  assert.ok(frame.pointers.has('j'), '指针要进 Map，宿主才能量旧位置');
  const cells = chart.childNodes.filter((n) => String(n.attributes.class || '').includes('prototype-array-cell'));
  assert.ok(cells[1].classList.contains('is-comparing'), '本步改的格子要有高亮状态');
  assert.ok(!cells[0].classList.contains('is-comparing'), '没动的格子不该高亮');
});

test('端到端（冒泡）：每步指针/高亮真的在变，暂存值 t 不冒充游标', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'void bubble(int a[], int n)',
    '{',
    '  int i, j, t;',
    '  for (i = 0; i < n - 1; i++) {',
    '    for (j = 0; j < n - 1 - i; j++) {',
    '      if (a[j] > a[j + 1]) {',
    '        t = a[j];',
    '        a[j] = a[j + 1];',
    '        a[j + 1] = t;',
    '      }',
    '    }',
    '  }',
    '}',
    'int main(void)',
    '{',
    '  int a[6] = {5, 2, 9, 1, 7, 3};',
    '  bubble(a, 6);',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const steps = trace.layerRun.steps;
  const signature = (step) => (step.layers[0].roles.pointers || []).map((p) => p.id + '@' + p.index).sort().join(',');
  const distinct = new Set(steps.map(signature));
  assert.ok(steps.some((step) => signature(step).includes('j@')), 'j 应该出现：' + [...distinct].slice(0, 6).join(' | '));
  assert.ok(distinct.size >= 3, '指针位置必须随执行变化（否则等于没有动画）：' + [...distinct].join(' | '));
  const allIds = new Set(steps.flatMap((step) => (step.layers[0].roles.pointers || []).map((p) => p.id)));
  assert.ok(!allIds.has('t'), 't 是暂存值，不能画成游标：' + [...allIds].join(','));
});
/* ---------------- 9. 类的成员数组（力扣 MinStack 那种写法） ---------------- */
test('成员数组（s.data[64] + s.top）也画成栈视图，并按 top 裁到实际元素', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'class MinStack {',
    'private:',
    '    int data[64];',
    '    int mins[64];',
    '    int top;',
    'public:',
    '    MinStack() {',
    '        top = -1;',
    '    }',
    '    void push(int x) {',
    '        int m;',
    '        if (top < 0) {',
    '            m = x;',
    '        } else {',
    '            m = mins[top];',
    '            if (x < m) {',
    '                m = x;',
    '            }',
    '        }',
    '        top = top + 1;',
    '        data[top] = x;',
    '        mins[top] = m;',
    '    }',
    '    void pop() {',
    '        if (top >= 0) {',
    '            top = top - 1;',
    '        }',
    '    }',
    '    int getMin() {',
    '        return mins[top];',
    '    }',
    '};',
    'int main(void) {',
    '    MinStack s;',
    '    s.push(-2);',
    '    s.push(0);',
    '    s.push(-3);',
    '    printf("%d\\n", s.getMin());',
    '    s.pop();',
    '    return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'cpp', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  assert.match(String(trace.stdout), /-3/, '判题结果应是 -3：' + trace.stdout);
  const steps = trace.layerRun.steps;
  const ids = new Set(steps.flatMap((step) => step.layers.map((layer) => layer.id)));
  assert.ok(ids.has('stack:s.data'), '成员数组 s.data 应折成栈视图层：' + [...ids].join(','));
  assert.ok(ids.has('stack:s.mins'), '成员数组 s.mins 也应画出来：' + [...ids].join(','));
  const last = steps.at(-1).layers;
  const byId = new Map(last.map((layer) => [layer.id, layer]));
  /* 三次 push 之后 pop 一次 → 两个栈都剩 2 个元素，最上面是刚 pop 掉的那个之前的值 */
  assert.deepEqual(byId.get('stack:s.data').data.cells.map((c) => c.value), [-2, 0], 'data 栈内容应跟 push/pop 同步');
  assert.deepEqual(byId.get('stack:s.mins').data.cells.map((c) => c.value), [-2, -2], 'mins 栈内容应是最小值序列');
  assert.equal(byId.get('stack:s.data').data.top, 1, 'top 应指向最后一个元素');
  assert.ok(byId.get('stack:s.data').data.cells.length < 16, '声明 64 格时应按 top 裁掉未初始化部分');
});
/* ---------------- 10. 二维数组 / 字符数组 / 结构体数组（审计扫出来的三个空白） ---------------- */
test('二维数组 → style 2 矩阵层（值按行列摆好，未初始化格写 ·）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void)',
    '{',
    '    int a[3][3] = {{1, 2, 3}, {4, 5, 6}, {7, 8, 9}};',
    '    int b[3][3];',
    '    int i, j;',
    '    for (i = 0; i < 3; i++) {',
    '        for (j = 0; j < 3; j++) {',
    '            b[j][i] = a[i][j];',
    '        }',
    '    }',
    '    printf("%d\\n", b[2][2]);',
    '    return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  assert.ok(trace.layerRun.families.includes('matrix'), '应识别成矩阵：' + trace.layerRun.families.join(','));
  const mats = trace.layerRun.steps.flatMap((s) => s.layers.filter((l) => l.style === 2));
  assert.ok(mats.length >= 4, '至少几步有矩阵层：' + mats.length);
  const byName = new Map(mats.map((l) => [l.title, l]));
  assert.ok(byName.has('a') && byName.has('b'), '两个矩阵都要有：' + [...byName.keys()].join(','));
  const lastA = mats.filter((l) => l.title === 'a').at(-1);
  assert.deepEqual(lastA.data.values, [[1, 2, 3], [4, 5, 6], [7, 8, 9]], '矩阵值要按行列摆好：' + JSON.stringify(lastA.data.values));
  const lastB = mats.filter((l) => l.title === 'b').at(-1);
  assert.deepEqual(lastB.data.values, [[1, 4, 7], [2, 5, 8], [3, 6, 9]], '转置后 b 的每一行都要对：' + JSON.stringify(lastB.data.values));
  /* 未初始化（还没写到的）格子不能把栈垃圾当数据摆出来 */
  for (const layer of mats) {
    for (const row of layer.data.values) {
      for (const v of row) {
        if (typeof v === 'number') assert.ok(Math.abs(v) < 1e6, '矩阵里不该出现未初始化垃圾：' + v);
      }
    }
  }
});

test('字符数组显示成字符（不是 104/101/108），二维字符数组走矩阵', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const oneD = [
    '#include <stdio.h>',
    'int main(void)',
    '{',
    '    char s[16] = "hello";',
    '    int i = 0, j = 4, t;',
    '    while (i < j) {',
    '        t = s[i];',
    '        s[i] = s[j];',
    '        s[j] = t;',
    '        i = i + 1;',
    '        j = j - 1;',
    '    }',
    '    return 0;',
    '}',
  ].join('\n');
  const t1 = await traceProgram({ code: oneD, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(t1.ok, true);
  const last = t1.layerRun.steps.at(-1).layers[0];
  assert.deepEqual(last.data.labels, ['o', 'l', 'l', 'e', 'h'], '一格一个字符：' + JSON.stringify(last.data.labels));

  const twoD = [
    '#include <stdio.h>',
    'int main(void)',
    '{',
    '    char g[3][3];',
    '    int i, j;',
    '    for (i = 0; i < 3; i++) {',
    '        for (j = 0; j < 3; j++) {',
    "            g[i][j] = '.';",
    '        }',
    '    }',
    "    g[1][1] = '#';",
    '    printf("%c\\n", g[1][1]);',
    '    return 0;',
    '}',
  ].join('\n');
  const t2 = await traceProgram({ code: twoD, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(t2.ok, true);
  const mat = t2.layerRun.steps.at(-1).layers.find((l) => l.style === 2);
  assert.ok(mat, '二维字符数组应折成矩阵层：' + JSON.stringify(t2.layerRun.families));
  assert.deepEqual(mat.data.values, [['.', '.', '.'], ['.', '#', '.'], ['.', '.', '.']], '棋盘应按字符显示：' + JSON.stringify(mat.data.values));
});

test('结构体数组（Item a[4]）不再让插桩整体失败，key 字段按元素成列', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'typedef struct Item {',
    '    int key;',
    '    int aux;',
    '} Item;',
    'int main(void)',
    '{',
    '    Item a[4];',
    '    int i, j;',
    '    a[0].key = 3; a[0].aux = 30;',
    '    a[1].key = 1; a[1].aux = 10;',
    '    a[2].key = 4; a[2].aux = 40;',
    '    for (i = 0; i < 3; i++) {',
    '        for (j = 0; j < 2 - i; j++) {',
    '            if (a[j].key > a[j + 1].key) {',
    '                Item t = a[j];',
    '                a[j] = a[j + 1];',
    '                a[j + 1] = t;',
    '            }',
    '        }',
    '    }',
    '    printf("%d\\n", a[0].key);',
    '    return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  assert.equal(trace.degradedMode, 'full', '结构体数组不该把插桩拖降级：' + trace.degradedMode);
  const ids = new Set(trace.layerRun.steps.flatMap((s) => s.layers.map((l) => l.id)));
  assert.ok(ids.has('arr:a.key'), 'key 字段应成为一列：' + [...ids].join(','));
  const lastKey = trace.layerRun.steps.flatMap((s) => s.layers.filter((l) => l.id === 'arr:a.key')).at(-1);
  assert.deepEqual(lastKey.data.values.slice(0, 3), [1, 3, 4], '排序后 key 列应是 1,3,4：' + JSON.stringify(lastKey.data.values));
});

test('指针数组（HNode* bucket[7]）不当数值数组画出来（地址不是数据）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    '#include <stdlib.h>',
    'typedef struct HNode {',
    '    int key;',
    '    struct HNode* next;',
    '} HNode;',
    'HNode* bucket[7];',
    'int main(void)',
    '{',
    '    int h = 3;',
    '    HNode* n = (HNode*)malloc(sizeof(HNode));',
    '    n->key = 10;',
    '    n->next = bucket[h];',
    '    bucket[h] = n;',
    '    printf("%d\\n", 10);',
    '    return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true);
  const arrays = trace.layerRun.steps.flatMap((s) => s.layers.filter((l) => l.style === 1));
  assert.equal(arrays.filter((l) => l.title === 'bucket').length, 0, '指针数组不该被画成数值数组');
});
/* ---------------- 11. 合法大整数 vs 未初始化内存（复审报告问题 1） ---------------- */
test('合法大整数照原样显示；没初始化过的格子才打码（不按数值大小裁）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  /* 初始化列表给了 2000000 / 3000000：它们是大整数，不是垃圾，一格都不能少 */
  const withInit = [
    '#include <stdio.h>',
    'int main(void)',
    '{',
    '    int a[3] = {1, 2000000, 3000000};',
    '    int i, s = 0;',
    '    for (i = 0; i < 3; i++) {',
    '        s = s + a[i];',
    '    }',
    '    printf("%d\\n", s);',
    '    return 0;',
    '}',
  ].join('\n');
  const t1 = await traceProgram({ code: withInit, lang: 'c', maxSteps: 500, withLayers: true });
  assert.equal(t1.ok, true);
  const a1 = t1.layerRun.steps.at(-1).layers.find((l) => l.id === 'arr:a');
  assert.deepEqual(a1.data.values, [1, 2000000, 3000000], '大整数不能被当垃圾删掉：' + JSON.stringify(a1.data.values));
  assert.deepEqual(a1.data.labels, ['1', '2000000', '3000000']);

  /* 没有初始化列表、只写了前两格：剩下的格子必须标成未知（?），而不是把栈垃圾摆出来 */
  const noInit = [
    '#include <stdio.h>',
    'int main(void)',
    '{',
    '    int b[6];',
    '    b[0] = 7;',
    '    b[1] = 8;',
    '    printf("%d\\n", b[1]);',
    '    return 0;',
    '}',
  ].join('\n');
  const t2 = await traceProgram({ code: noInit, lang: 'c', maxSteps: 500, withLayers: true });
  assert.equal(t2.ok, true);
  const b2 = t2.layerRun.steps.at(-1).layers.find((l) => String(l.id).startsWith('arr:b'));
  assert.deepEqual(b2.data.values, [7, 8, 0, 0, 0, 0], '普通数组按声明范围展示（写过的两格是真值）：' + JSON.stringify(b2.data.values));
  assert.deepEqual(b2.data.labels, ['7', '8', '?', '?', '?', '?'], '未写过的格子必须标 ?：' + JSON.stringify(b2.data.labels));
  for (const v of b2.data.values) assert.ok(Math.abs(Number(v)) < 1e6, '不该出现未初始化垃圾：' + v);
});

/* ---------------- 8. 顺序栈的两种 top 约定 + 指针归属（导出核对那批的回归） ---------------- */

test('`s[top++] = x` 约定下不画幽灵格：元素数 = 真正写过的格数，不是 top+1', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int ops[8];',
    '  int top = 0;',
    '  int i;',
    '  for (i = 1; i <= 3; i++) {',
    '    ops[top] = i * 10;',
    '    top = top + 1;',
    '  }',
    '  top = top - 1;',
    '  top = top - 1;',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 2000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const stack = trace.layerRun.steps.at(-1).layers.find((layer) => layer.style === 7);
  assert.ok(stack, '应画成顺序栈');
  /* 压栈阶段只看"写过的格"：top=3 时元素是 10,20,30 三个（旧实现会多画一格 0） */
  const sizes = trace.layerRun.steps
    .map((step) => step.layers.find((layer) => layer.style === 7))
    .filter(Boolean)
    .map((layer) => layer.data.cells.map((cell) => cell.value));
  for (const cells of sizes) {
    assert.ok(cells.length <= 3, '压栈阶段不该超过真正写过的格数：' + JSON.stringify(cells));
    assert.ok(cells.every((value) => value !== 0), '不该凭空出现未写过的 0：' + JSON.stringify(cells));
  }
  /* 弹出两格后必须收起：hint = min(top+1, 写过的格数) = 2 */
  assert.deepEqual(sizes.at(-1), [10, 20], '弹出两格后只剩两个元素：' + JSON.stringify(sizes.at(-1)));
  assert.ok(sizes.some((cells) => cells.length === 3), '压栈满时是三个：' + JSON.stringify(sizes));
});

test('数组上的游标要有归属：post 只挂 pn、values 只挂 vn、只读数组不挂别人的指针', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = [
    '#include <stdio.h>',
    'int main(void) {',
    '  int infix[3];',
    '  int post[8];',
    '  int ops[8];',
    '  int values[8];',
    '  int pn = 0;',
    '  int vn = 0;',
    '  int top = 0;',
    '  int i = 0;',
    '  infix[0] = 3;',
    '  infix[1] = 5;',
    '  infix[2] = 2;',
    '  while (i < 3) {',
    '    post[pn] = infix[i];',
    '    pn = pn + 1;',
    '    i = i + 1;',
    '  }',
    '  values[vn] = post[0];',
    '  vn = vn + 1;',
    '  ops[top] = 7;',
    '  top = top + 1;',
    '  return 0;',
    '}',
  ].join('\n');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 3000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const ids = new Set();
  for (const step of trace.layerRun.steps) {
    for (const layer of step.layers) {
      const pointers = layer.roles?.pointers || [];
      for (const pointer of pointers) ids.add(layer.title + ':' + pointer.id);
      /* 每个数组只允许挂它自己的下标：别的数组的游标一个都不能出现 */
      const allowed = { post: ['pn'], values: ['vn'], infix: ['i'] }[layer.title];
      if (!allowed) continue;
      for (const pointer of pointers) {
        assert.ok(allowed.includes(pointer.id),
          layer.title + ' 上出现了不属于它的指针 ' + pointer.id + '（允许：' + allowed.join('/') + '）');
      }
    }
  }
  assert.ok(ids.has('post:pn'), 'post 应该挂 pn：' + [...ids].join(', '));
  assert.ok(ids.has('values:vn'), 'values 应该挂 vn（操作数栈深度）：' + [...ids].join(', '));
  assert.ok(!ids.has('post:top') && !ids.has('values:top') && !ids.has('values:pn'),
    '不该把 top / pn 广播到别的数组上：' + [...ids].join(', '));
});

/* ---------------- 9. 比较 / 交换标记（效仿主菜单：比较变色、多组标序号、交换带动效） ---------------- */

import { annotateCompareSwap } from '../backend/src/custom-code/engine-layers.js';

const gridLayer = (title, values, pointers = []) => ({
  id: 'arr:' + title,
  title,
  style: 1,
  props: {},
  data: { values, labels: values.map(String) },
  roles: pointers.length ? { pointers } : {},
});

test('比较标记：同一行里两组比较要分组（①②），只有一组时不编号', () => {
  const steps = [
    {
      stepIndex: 0,
      lineId: 1,
      layers: [gridLayer('a', [5, 3, 1], [{ id: 'i', label: 'i', index: 0 }, { id: 'j', label: 'j', index: 1 }, { id: 'k', label: 'k', index: 2 }])],
    },
  ];
  annotateCompareSwap(steps, ['if (a[i] > a[j] && a[j] > a[k]) {']);
  const marks = steps[0].compares;
  assert.deepEqual(marks.filter((m) => m.group === 1).map((m) => m.index).sort(), [0, 1], '第 1 组比的是 a[i] 与 a[j]');
  assert.deepEqual(marks.filter((m) => m.group === 2).map((m) => m.index).sort(), [1, 2], '第 2 组比的是 a[j] 与 a[k]');
  assert.deepEqual(steps[0].layers[0].roles.compares, marks.map(({ array, ...rest }) => rest),
    '标记也要挂到层的 roles 上（层上的不带 array 名，卡片渲染端才拿得到）');

  /* 单组比较：不产生第二个编号 */
  const single = [{ stepIndex: 0, lineId: 1, layers: [gridLayer('a', [5, 3], [{ id: 'i', index: 0 }, { id: 'j', index: 1 }])] }];
  annotateCompareSwap(single, ['if (a[i] > a[j]) {']);
  assert.deepEqual([...new Set(single[0].compares.map((m) => m.group))], [1], '只有一组时组号就只有 1');
});

test('比较标记：栈"先读进变量再比较"要标到被读的那一格（括号匹配那种写法）', () => {
  const stackLayer = { id: 'stack:stack', title: 'stack', style: 7, props: {}, data: { name: 'stack', cells: [{ value: 1, label: '#0' }, { value: 3, label: '#1' }], top: 1, capacity: 8 }, roles: {} };
  const steps = [
    { stepIndex: 0, lineId: 1, layers: [stackLayer] },   // int left = stack[top - 1];
    { stepIndex: 1, lineId: 2, layers: [stackLayer] },   // if (token == 2 && left != 1) ok = 0;
  ];
  annotateCompareSwap(steps, ['int left = stack[top - 1];', 'if (token == 2 && left != 1) ok = 0;']);
  assert.deepEqual(steps[0].compares, [], '读的那一行没有比较 → 不标');
  assert.deepEqual(steps[1].compares.map((m) => ({ array: m.array, index: m.index })), [{ array: 'stack', index: 1 }],
    '比较 left 时，被读的那一格（栈顶 #1）要标出来：' + JSON.stringify(steps[1].compares));
});

test('交换标记：两格值互换才算交换（temp 三步换完也能认出来），只改一格不算', () => {
  const steps = [
    { stepIndex: 0, lineId: 1, layers: [gridLayer('a', [4, 2])] },
    { stepIndex: 1, lineId: 2, layers: [gridLayer('a', [4, 2])] },   // t = a[i]
    { stepIndex: 2, lineId: 3, layers: [gridLayer('a', [2, 2])] },   // a[i] = a[j]
    { stepIndex: 3, lineId: 4, layers: [gridLayer('a', [2, 4])] },   // a[j] = t  ← 到这一步才换完
  ];
  annotateCompareSwap(steps, ['t = a[0];', 'a[0] = a[1];', 'a[1] = t;', 'a[0] = 9;']);
  assert.deepEqual(steps.map((s) => (s.swaps || []).length), [0, 0, 0, 1], '只有"换完"的那一步才标交换');
  assert.deepEqual(steps[3].swaps, [{ array: 'a', i: 0, j: 1 }]);
  assert.deepEqual(steps[3].layers[0].roles.swaps, [[0, 1]], '层上也要有，卡片渲染端才拿得到');

  /* 只是把一格改成同样的值（没有互换）→ 不是交换 */
  const single = [
    { stepIndex: 0, lineId: 1, layers: [gridLayer('a', [4, 2])] },
    { stepIndex: 1, lineId: 2, layers: [gridLayer('a', [4, 4])] },
  ];
  annotateCompareSwap(single, ['a[1] = a[1];']);
  assert.deepEqual(single[1].swaps, [], '不是互换就不标');
});

test('比较标记：只认"比较运算符两侧的操作数"，赋值右边的操作数不算在比较', () => {
  /* `if (token == -1) values[vn] = a + b;`：被比较的是 token；
     a/b 虽然是从 values 读出来的，但它们只出现在赋值右边 —— 不能标成"比较中"。 */
  const layer = gridLayer('values', [3, 5], []);
  const steps = [{ stepIndex: 0, lineId: 1, layers: [layer] }];
  annotateCompareSwap(steps, ['int a = values[0];', 'int b = values[1];', 'if (token == -1) values[0] = a + b;']);
  assert.deepEqual(steps[0].compares, [], '赋值右边的操作数不该被标成比较：' + JSON.stringify(steps[0].compares));

  /* 同一个元素被比两次（`ops[top-1] != -5 && prec(ops[top-1]) >= prec(token)`）→ 两组 */
  const ops = { id: 'stack:ops', title: 'ops', style: 7, props: {}, data: { cells: [{ value: -1, label: '#0' }], top: 0, capacity: 8, filled: 1 }, roles: {} };
  const two = [{ stepIndex: 0, lineId: 1, layers: [ops] }];
  annotateCompareSwap(two, ['while (top > 0 && ops[top - 1] != -5 && prec(ops[top - 1]) >= prec(token)) {']);
  assert.deepEqual(two[0].compares.map((m) => m.group).sort(), [1, 2], '同一个格子被比两次要出两组：' + JSON.stringify(two[0].compares));
  assert.deepEqual([...new Set(two[0].compares.map((m) => m.index))], [0]);

  /* 空栈里那格占位格（filled=0）不该被染色 */
  const empty = { ...ops, data: { ...ops.data, cells: [{ value: 0, label: '#0' }], top: 0, filled: 0 } };
  const blank = [{ stepIndex: 0, lineId: 1, layers: [empty] }];
  annotateCompareSwap(blank, ['while (top > 0 && ops[top - 1] != -5) {']);
  assert.deepEqual(blank[0].compares, [], '一格都没写过时不许染色');
});

test('插桩：if / else if 的条件也要出步（否则"谁在被比较"永远看不见）', async () => {  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { markLoopCondition } = require('../backend/src/custom-code/source-engine/server/instrument.js');
  assert.equal(markLoopCondition('  if (a[j] > a[j + 1]) {', 8), '  if ((__avc_t(8), (a[j] > a[j + 1]))) {',
    '块式 if：条件里塞打点，块体不动');
  assert.equal(markLoopCondition('  } else if (v < 3) {', 12), '  } else if ((__avc_t(12), (v < 3))) {',
    'else if 的前缀要保留');
  assert.equal(markLoopCondition('  if (token == 2 && left != 1) ok = 0;', 30),
    '  if ((__avc_t(30), (token == 2 && left != 1))) { ok = 0; }', '单语句体包花括号，语句本身不能丢');
  assert.equal(markLoopCondition('  if (x) a[i] = 0;', 44), null, '体内写数组的绝不改（会丢掉写入打点）');
  assert.equal(markLoopCondition('  if (a &&', 90), null, '条件跨行不动');
  assert.equal(markLoopCondition('  while (top > 0) {', 57), '  while ((__avc_t(57), (top > 0))) {', 'while 照旧');
});

/* ---------------- 10. 指示变量常驻（不再"一步有一 step 没有"） ---------------- */

test('指示变量常驻：`trow[t]` 里的 t 在**没用到 t 的那些步**也要画出来', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const sourceText = await readFile(new URL('../frontend/samples/ch3-sparse-transpose.c', import.meta.url), 'utf8');
  const sourceLines = sourceText.split('\n');
  const trace = await traceProgram({ code: sourceText, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));
  const steps = trace.layerRun.steps;
  const trowSteps = steps.filter((step) => step.layers.some((layer) => layer.title === 'trow'));
  assert.ok(trowSteps.length > 50, '这个样例步数偏少：' + trowSteps.length);
  const pointerOf = (step) => (step.layers.find((item) => item.title === 'trow')?.roles?.pointers || []).find((p) => p.id === 't');
  const withPointer = trowSteps.filter((step) => Boolean(pointerOf(step)));
  assert.ok(withPointer.length / trowSteps.length > 0.8,
    't 应该常驻（旧实现只在"用到 t 的那一行"才画）：' + withPointer.length + '/' + trowSteps.length);
  /* 挑一步"源码行里根本没有 t"的，确认指针还在 —— 这就是"不闪"的直接证据 */
  const idle = trowSteps.find((step) => !/\bt\b/.test(String(sourceLines[Number(step.lineId) - 1] ?? '')) && pointerOf(step));
  assert.ok(idle, '应有"这一行没用到 t、但 t 仍显示"的步');
});
/* ---------------- 结构族：字符类型标记 + 堆账本（本轮修的两个缺陷） ---------------- */

test('L 事件带 char 标记 → 结点画字符（A），不带就照旧画数字（65）', () => {
  const makeTrace = (tag) => ({ events: [
    ['S', 1],
    ['L', 'root', 0, '65', 1000, 1, tag], ['NM', 'root', 0, 'left=1'], ['NM', 'root', 0, 'right=-1'],
    ['L', 'root', 1, '66', 2000, 0, tag], ['NM', 'root', 1, 'left=-1'], ['NM', 'root', 1, 'right=-1'],
    ['LE', 'root', 2, 'tree'],
  ] });
  const chars = buildLayerRun({ trace: makeTrace('c'), sourceLines: ['a'] }).steps.at(-1).layers.find((l) => l.style === 9);
  assert.deepEqual(chars.data.nodes.map((n) => n.label), ['A', 'B'], 'char 关键字应画成字符');

  const numbers = buildLayerRun({ trace: makeTrace(undefined), sourceLines: ['a'] }).steps.at(-1).layers.find((l) => l.style === 9);
  assert.deepEqual(numbers.data.nodes.map((n) => n.label), ['65', '66'], '没有标记就不能猜成字符（int key 放 65 不是 A）');

  /* 不可打印（未赋值的 0 / 控制字符）画 ?，原始码值放 value 里备查 */
  const raw = buildLayerRun({ trace: { events: [
    ['S', 1], ['L', 'p', 0, '0', 1000, 0, 'c'], ['LE', 'p', 1, 'list'],
  ] }, sourceLines: ['a'] }).steps.at(-1).layers.find((l) => l.style === 3);
  assert.equal(raw.data.nodes[0].value, '?');
  assert.equal(raw.data.nodes[0].sub, '0');
});

test('堆账本：malloc 之后还没赋值的孩子指针不画（幽灵结点），free 掉的不再画（悬垂结点）', () => {
  /* 探针 p 的真正块在 2000..2012；孩子指针是垃圾值 4000（不在任何活块里） */
  const ghost = buildLayerRun({ trace: { events: [
    ['S', 1],
    ['HA', 2000, 12, 1],
    ['L', 'p', 0, '65', 2000, 1, 'c'], ['NM', 'p', 0, 'left=1'], ['NM', 'p', 0, 'right=-1'],
    ['L', 'p', 1, '0', 4000, 0, 'c'], ['NM', 'p', 1, 'left=-1'], ['NM', 'p', 1, 'right=-1'],
    ['LE', 'p', 2, 'tree'],
  ] }, sourceLines: ['a'] }).steps.at(-1).layers.find((l) => l.style === 9);
  assert.deepEqual(ghost.data.nodes.map((n) => n.label), ['A'], '不在活堆块里的地址不是你的结点');
  assert.equal(ghost.data.nodes[0].left, undefined, '指向幽灵结点的孩子要裁掉');

  /* 没有堆事件（C++ new / 静态结点）：匹配数为 0 → 一个都不筛，宁可多画也不误删 */
  const noHeap = buildLayerRun({ trace: { events: [
    ['S', 1],
    ['L', 'p', 0, '65', 2000, 1, 'c'], ['NM', 'p', 0, 'left=1'], ['NM', 'p', 0, 'right=-1'],
    ['L', 'p', 1, '66', 4000, 0, 'c'], ['NM', 'p', 1, 'left=-1'], ['NM', 'p', 1, 'right=-1'],
    ['LE', 'p', 2, 'tree'],
  ] }, sourceLines: ['a'] }).steps.at(-1).layers.find((l) => l.style === 9);
  assert.deepEqual(noHeap.data.nodes.map((n) => n.label), ['A', 'B']);

  /* free 之后再 dump：地址已知被释放 → 不画（旧指针指着它也不算活结点） */
  const dangling = buildLayerRun({ trace: { events: [
    ['S', 1],
    ['HA', 2000, 12, 1],
    ['L', 'p', 0, '65', 2000, 1, 'c'], ['NM', 'p', 0, 'left=-1'], ['NM', 'p', 0, 'right=-1'],
    ['LE', 'p', 1, 'tree'],
    ['S', 2],
    ['HF', 2000, 1],
    ['L', 'p', 0, '76', 2000, 0, 'c'], ['NM', 'p', 0, 'left=-1'], ['NM', 'p', 0, 'right=-1'],
    ['LE', 'p', 1, 'tree'],
  ] }, sourceLines: ['a', 'b'] });
  const last = dangling.steps.at(-1).layers.find((l) => l.style === 9);
  assert.equal(last, undefined, '释放后这一层不该还有结点');
});

/* ---------------- 结构族：跨步标记（指针移动 / 改值 / 申请 / 释放 / 递归深度） ---------------- */

/* 一条链的 dump 事件：L + LE。addr 从 base 起每格 +1000（测试里当"结点地址"用） */
const chainDump = (name, labels, base = 1000, from = 0) => {
  const events = [];
  labels.slice(from).forEach((label, offset) => {
    events.push(['L', name, offset, String(label), base + (from + offset) * 1000, offset < labels.length - from - 1 ? 1 : 0]);
  });
  events.push(['LE', name, labels.length - from, 'list']);
  return events;
};
const chainStep = (line, labels, from = 0) => [
  ['S', line],
  ...chainDump('head', labels, 1000, 0),
  ...chainDump('p', labels, 1000, from),
];

test('跨步标记：指针按地址移动 → moved（from/to 都用本步的编号），换函数帧就不算', () => {
  const events = [
    ['E', 1, 'main'],
    ['S', 1], ['HA', 1000, 16, 1], ['HA', 2000, 16, 1], ['HA', 3000, 16, 1],
    ...chainDump('head', [1, 2, 3]), ...chainDump('p', [1, 2, 3]),
    ...chainStep(2, [1, 2, 3], 1),          // p 走到第二个结点：地址 1000 → 2000
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['a', 'b'] });
  const last = run.steps.at(-1).layers.find((layer) => layer.title === 'head');
  assert.deepEqual(last.roles.moved, [{ name: 'p', from: 'n0', to: 'n1' }], '指针移动要按地址算出来');

  /* 换到另一个函数帧（递归里同名的 p 是另一个实例）→ 不报"移动" */
  const crossFrame = [
    ['E', 1, 'main'],
    ['S', 1], ['HA', 1000, 16, 1], ['HA', 2000, 16, 1],
    ...chainDump('head', [1, 2]), ...chainDump('p', [1, 2]),
    ['E', 2, 'walk'],
    ['S', 2],
    ...chainDump('head', [1, 2]), ...chainDump('p', [1, 2], 1000, 1),
  ];
  const run2 = buildLayerRun({ trace: { events: crossFrame }, sourceLines: ['a', 'b'] });
  const layer2 = run2.steps.at(-1).layers.find((layer) => layer.title === 'head');
  assert.equal(layer2.roles.moved, undefined, '跨递归帧不算指针移动');
  assert.deepEqual(run2.steps.at(-1).call, { depth: 2, name: 'walk', stack: ['main', 'walk'] });
});

test('跨步标记：结点改值 / 本步新申请 / 本步释放，各归各的帧', () => {
  const events = [
    ['E', 1, 'main'],
    /* 第 1 步：两个结点都是这一步 malloc 出来的，也第一次被画出来 */
    ['S', 1], ['HA', 1000, 16, 1], ['HA', 2000, 16, 1],
    ...chainDump('head', [1, 2]), ...chainDump('p', [1, 2]),
    /* 第 2 步：p 走到第二个结点 */
    ...chainStep(2, [1, 2], 1),
    /* 第 3 步：把第一个结点的值改成 9 */
    ...chainStep(3, [9, 2], 1),
    /* 第 4 步：释放第二个结点 */
    ['S', 4],
    ...chainDump('head', [9, 2]), ...chainDump('p', [9, 2], 1000, 1),
    ['HF', 2000, 4],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['a', 'b', 'c', 'd'] });
  const layers = run.steps.map((step) => step.layers.find((layer) => layer.title === 'head'));
  assert.deepEqual(layers[0].roles.allocated, ['n0', 'n1'], '这一步 malloc 出来、第一次画出来的结点要标出来');
  assert.equal(layers[1].roles.allocated, undefined, '已经画过的结点不再重复标"新申请"');
  assert.deepEqual(layers[2].roles.changed, ['n0'], '值变了的结点要标出来');
  const freed = run.steps.filter((step) => (step.layers.find((layer) => layer.title === 'head')?.roles.freedCount || 0) > 0);
  assert.equal(freed.length, 1, '释放只记在发生的那一步');
  assert.equal(freed[0].layers.find((layer) => layer.title === 'head').roles.freedCount, 1, '这一步释放了几块内存');
});

test('递归深度：E/X 事件维护的调用栈进入每一步', () => {
  const events = [
    ['E', 1, 'main'], ['S', 1],
    ['E', 2, 'walk'], ['S', 2], ['E', 3, 'walk'], ['S', 3],
    ['X', 3], ['S', 4],
    ['X', 2], ['S', 5],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['a', 'b', 'c', 'd', 'e'] });
  assert.deepEqual(run.steps.map((step) => step.call && step.call.depth), [1, 2, 3, 2, 1]);
  assert.deepEqual(run.steps.map((step) => step.call && step.call.name), ['main', 'walk', 'walk', 'walk', 'main']);
});

/* ---------------- 「把子指针置空」单独可视化（p->lchild = NULL / p->rchild = NULL） ---------------- */

test('置空识别：只认指针字段 + NULL/nullptr/0，计数清零不算', () => {
  assert.deepEqual(clearedPointersOf('p->lchild = NULL;'), [{ name: 'p', field: 'lchild', side: 'left' }]);
  assert.deepEqual(clearedPointersOf('p->rchild = nullptr;'), [{ name: 'p', field: 'rchild', side: 'right' }]);
  assert.deepEqual(clearedPointersOf('cur.next = 0;'), [{ name: 'cur', field: 'next', side: 'next' }]);
  /* 普通计数清零、非指针字段不许当成置空 */
  assert.deepEqual(clearedPointersOf('cnt = 0;'), []);
  assert.deepEqual(clearedPointersOf('p->data = 0;'), []);
  assert.deepEqual(clearedPointersOf('p->lchild = q;'), []);
  /* 注释里的写法不算 */
  assert.deepEqual(clearedPointersOf('// p->lchild = NULL;'), []);
});

test('置空落到具体结点：指针对上地址、地址在本层里，才给出空槽', () => {
  const events = [
    ['E', 1, 'main'],
    ['S', 1], ['HA', 1000, 16, 1],
    ...chainDump('head', [1]), ...chainDump('p', [1]),
    /* 第二步：把 p 的左孩子置空（p 此刻指向 1000，能对上 head 层里的 n0） */
    ['S', 2], ...chainDump('head', [1]),
  ];
  const run = buildLayerRun({
    trace: { events },
    sourceLines: ['a', 'p->lchild = NULL;'],
  });
  const layer = run.steps.at(-1).layers.find((item) => item.title === 'head');
  assert.deepEqual(layer.roles.cleared, [{ node: 'n0', side: 'left', field: 'lchild', name: 'p' }]);

  /* 指针对不上任何结点（比如那一行用的不是被 dump 的指针）→ 不画空槽 */
  const stray = buildLayerRun({
    trace: { events: [['E', 1, 'main'], ['S', 1], ...chainDump('head', [1])] },
    sourceLines: ['q->lchild = NULL;'],
  });
  assert.equal(stray.steps.at(-1).layers.find((item) => item.title === 'head').roles.cleared, undefined);
});

/* ---------------- 顺序存储的树：源码标注 `@ds tree:` ---------------- */

test('标注解析：值数组 / 标记数组 / base / n，注释里的中文说明不算数组名', () => {
  const one = dsAnnotationsOf(['/* 顺序存储的树 */', ' * // @ds tree: data, used, base=1, n=16   ← 十六格', 'int main(void) {']);
  assert.deepEqual(one.trees, [{ value: 'data', presence: 'used', base: 1, size: 16 }]);

  const plain = dsAnnotationsOf(['// @ds tree: buf']);
  assert.deepEqual(plain.trees, [{ value: 'buf', presence: null, base: 0, size: null }]);

  /* 没有标注就没有树 —— 引擎不猜"这个数组是不是树" */
  assert.deepEqual(dsAnnotationsOf(['int a[8];']).trees, []);
});

const treeOf = (run) => run.steps.at(-1).layers.find((layer) => layer.style === 9) || null;

test('标注之后：数组按完全二叉树折出树形层（base=0 孩子是 2i+1/2i+2，标记数组说了算）', () => {
  const events = [
    ['S', 1],
    ['V', 1, 'a[0]', 'i', '1'], ['V', 1, 'a[1]', 'i', '2'], ['V', 1, 'a[2]', 'i', '3'],
    ['V', 1, 'used[0]', 'i', '1'], ['V', 1, 'used[1]', 'i', '1'], ['V', 1, 'used[2]', 'i', '1'],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['// @ds tree: a, used, base=0, n=3', 'x'] });
  const tree = treeOf(run);
  assert.ok(tree, '应多出一张 style 9 的树形层');
  assert.deepEqual(tree.data.roots, ['t0']);
  assert.deepEqual(tree.data.nodes.map((node) => [node.id, node.left, node.right]), [
    ['t0', 't1', 't2'], ['t1', undefined, undefined], ['t2', undefined, undefined],
  ]);
  assert.ok(run.families.includes('tree'), '结构族要记上 tree，UI 才会走树视图');
});

test('标记数组决定"哪些位置有结点"：0 的位置不画，垃圾值也不当结点', () => {
  const events = [
    ['S', 1],
    ['V', 1, 'a[0]', 'i', '1'], ['V', 1, 'a[1]', 'i', '2'], ['V', 1, 'a[2]', 'i', '3'],
    /* used[2] 是 0 → 右孩子不存在；used[3] 是未初始化垃圾 → 也不能变成结点 */
    ['V', 1, 'used[0]', 'i', '1'], ['V', 1, 'used[1]', 'i', '1'], ['V', 1, 'used[2]', 'i', '0'],
    ['V', 1, 'used[3]', 'i', '1061109567'],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['// @ds tree: a, used, base=0, n=4', 'x'] });
  const tree = treeOf(run);
  assert.deepEqual(tree.data.nodes.map((node) => node.id), ['t0', 't1']);
  assert.equal(tree.data.nodes[0].right, undefined, 'used=0 的位置不该有孩子');
});

test('base=1（教材里 1 号位当根）：孩子是 2i / 2i+1，0 号位不参与、也没有自环', () => {
  const events = [
    ['S', 1],
    ['V', 1, 'a[1]', 'i', '10'], ['V', 1, 'a[2]', 'i', '20'], ['V', 1, 'a[3]', 'i', '30'],
    ['V', 1, 'used[0]', 'i', '0'], ['V', 1, 'used[1]', 'i', '1'], ['V', 1, 'used[2]', 'i', '1'], ['V', 1, 'used[3]', 'i', '1'],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['// @ds tree: a, used, base=1, n=4', 'x'] });
  const tree = treeOf(run);
  assert.deepEqual(tree.data.roots, ['t1']);
  assert.deepEqual(tree.data.nodes.map((node) => [node.id, node.left, node.right]), [
    ['t1', 't2', 't3'], ['t2', undefined, undefined], ['t3', undefined, undefined],
  ]);
});

test('数组里放树：当前节点来自"这一步写了哪一格"，删掉的位置在父亲一侧画 ∅', () => {
  /* base=1：1 号位当根，孩子是 2i / 2i+1；used 标记哪些位置有结点 */
  const events = [
    ['S', 1], ['V', 1, 'a[1]', 'i', '7'], ['V', 1, 'used[1]', 'i', '1'], ['W', 1, 'used', 1, null],
    /* 第二步：写入 2 号位（结点要到后面才画出来） */
    ['S', 2], ['V', 2, 'a[1]', 'i', '7'], ['V', 2, 'used[1]', 'i', '1'], ['W', 2, 'a', 2, null], ['W', 2, 'used', 2, null],
    /* 第三步：2 号位有结点了 → 当前节点应指向它（回看最近的写入） */
    ['S', 3], ['V', 3, 'a[2]', 'i', '8'], ['V', 3, 'used[2]', 'i', '1'],
    /* 第四步：把 2 号位清空（used[2]=0）→ 父亲（1 号位）右侧画 ∅ */
    ['S', 4], ['V', 4, 'used[2]', 'i', '0'],
  ];
  const run = buildLayerRun({
    trace: { events },
    sourceLines: ['// @ds tree: a, used, base=1, n=4', 'x', 'y', 'z'],
  });
  const treeAt = (index) => (run.steps[index].layers || []).find((layer) => String(layer.id).startsWith('tree-arr:'));
  assert.ok(treeAt(2), '第三步应画出树');
  assert.deepEqual(treeAt(2).roles.cursor, { name: 'a[2]', label: 'a[2]', node: 't2' }, '当前节点 = 最近写入的那一格');
  const last = treeAt(3);
  assert.equal(last.data.nodes.map((node) => node.id).includes('t2'), false, '2 号位清空后不该再有这个结点');
  assert.deepEqual((last.roles.cleared || []).map((item) => [item.node, item.side]),
    [['t1', 'left']], '2 号位是 1 号位的左孩子（base=1：孩子是 2i / 2i+1），清空要在左侧画空槽');
});

test('邻接矩阵 + 字符顶点名 → 图状层（不用指针），新增的那条边成为当前边', () => {
  const events = [
    ['S', 1],
    /* 顶点名：char vex[3] = {'A','B','C'} */
    ['V', 1, 'vex[0]', 'c', '65'], ['V', 1, 'vex[1]', 'c', '66'], ['V', 1, 'vex[2]', 'c', '67'],
    /* 3×3 邻接矩阵 */
    ['I', 1, 'edge', '2', '3', '3'],
    ['V', 1, 'edge[0][1]', 'i', '1'], ['V', 1, 'edge[1][0]', 'i', '1'],
    /* 第二步：再连一条 B—C（一条无向边写两个位置） */
    ['S', 2], ['W', 2, 'edge', 1, 2],
    ['V', 2, 'edge[1][2]', 'i', '1'], ['V', 2, 'edge[2][1]', 'i', '1'],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['int main(void) {', 'zz'] });
  const graphAt = (index) => (run.steps[index].layers || []).find((layer) => layer.style === 10) || null;
  const first = graphAt(0);
  assert.ok(first, '邻接矩阵应折出图状层');
  assert.deepEqual(first.data.nodes.map((node) => node.label), ['A', 'B', 'C']);
  assert.deepEqual(first.data.edges.map((edge) => edge.from + '>' + edge.to), ['g0>g1'], '无向图一条边只画一次');
  assert.equal(first.props.directed, false, '对称矩阵 = 无向图');
  assert.ok(run.families.includes('graph'), '结构族要记上 graph，UI 才走图视图');

  const second = graphAt(1);
  assert.deepEqual(second.roles.activeEdge, { from: 'g1', to: 'g2' }, '这一步新连的边要成为当前边');
  assert.equal(second.roles.cursor.node, 'g1', '当前顶点是这条边的起点');
});

test('邻接表 + `@ds graph: heads = …` → 合成一张图（一个顶点多条出边），不再只画一条链', () => {
  /* hA → [1]（A→B）、hB → [0]（B→A）：两个链头合成一张图 */
  const events = [
    ['S', 1],
    ['L', 'hA', 0, '1', 1000, 0], ['LE', 'hA', 1, 'list'],
    ['L', 'hB', 0, '0', 2000, 0], ['LE', 'hB', 1, 'list'],
  ];
  const run = buildLayerRun({
    trace: { events },
    sourceLines: ['// @ds graph: heads = hA, hB', 'x'],
  });
  const graph = (run.steps.at(-1).layers || []).find((layer) => String(layer.id).startsWith('graph-list:'));
  assert.ok(graph, '应折出邻接表的图状层');
  assert.deepEqual(graph.data.nodes.map((node) => node.label), ['A', 'B'], '顶点名取"去掉共同前缀"的部分');
  assert.deepEqual(graph.data.edges.map((edge) => edge.from + '>' + edge.to), ['g0>g1', 'g1>g0'], '边 = 每条链里存的目标下标');
  assert.equal(graph.props.primaryGraph, true, '这是"整张图"，选层时要压过单条边链');
  assert.equal(graph.props.directed, true, '邻接表默认按有向图');
  assert.ok(run.families.includes('graph'));

  /* 被 free 之后顺着旧指针 dump 出来的垃圾不能进图：目标下标必须全部合法 */
  const garbage = buildLayerRun({
    trace: { events: [
      ['S', 1],
      ['L', 'hA', 0, '52720', 1000, 0], ['LE', 'hA', 1, 'list'],
      ['L', 'hB', 0, '3', 2000, 0], ['LE', 'hB', 1, 'list'],
    ] },
    sourceLines: ['// @ds graph: heads = hA, hB', 'x'],
  });
  const fallback = (garbage.steps.at(-1).layers || []).find((layer) => String(layer.id).startsWith('graph-list:'));
  assert.deepEqual(fallback.data.edges, [], '下标越界的垃圾链不参与建图');
});

test('邻接矩阵的未写过的格子不算边（未初始化内存里的乱值不能变成边权）', () => {
  /* 声明时没有初始化器：只写了两条边，(0,1)/(1,0) 与 (2,3)/(3,2)；
     其余格子是未初始化内存（这里塞两个大数模拟），不该出现在图里 */
  const events = [
    ['S', 1],
    /* shape ''0'' = 声明时没有初始化器（int edge[MAXV][MAXV];）→ 没写过的格子都不算数 */
    ['I', 1, 'edge', '0', '4', '4'],
    ['V', 1, 'edge[0][1]', 'i', '1'], ['V', 1, 'edge[1][0]', 'i', '1'],
    ['V', 1, 'edge[2][3]', 'i', '1'], ['V', 1, 'edge[3][2]', 'i', '1'],
    ['W', 1, 'edge', 0, 1], ['W', 1, 'edge', 1, 0], ['W', 1, 'edge', 2, 3], ['W', 1, 'edge', 3, 2],
    /* 没写过、但内存里有值的格子 */
    ['V', 1, 'edge[0][2]', 'i', '4241432'],
    ['V', 1, 'edge[3][1]', 'i', '-4'],
  ];
  const run = buildLayerRun({ trace: { events }, sourceLines: ['// @ds graph: edge', 'x'] });
  const graph = (run.steps.at(-1).layers || []).find((layer) => String(layer.id).startsWith('graph-arr:'));
  assert.ok(graph, '应折出图状层');
  const pairs = graph.data.edges.map((edge) => edge.from + '>' + edge.to).sort();
  /* 对称矩阵 → 无向图，一条边只画一次 */
  assert.deepEqual(pairs, ['g0>g1', 'g2>g3'], '只有写过的格子才算边：' + pairs.join(','));
  assert.equal(graph.props.directed, false, '两个位置都写了 → 无向图');
  assert.ok(!graph.data.edges.some((edge) => edge.from === 'g0' && edge.to === 'g2'), '未写过的格子不能凭空长出边');
});

test('图视图的顶点颜色语义：写边合成的游标要打 fromEdge，改 color[u] 的那一步要标出改的是哪个顶点', () => {
  /* 3×3 邻接矩阵 + 与矩阵共用下标的 color[]（三色标记） */
  const events = [
    ['S', 1],
    ['I', 1, 'edge', '2', '3', '3'],
    ['V', 1, 'color[0]', 'i', '0'], ['V', 1, 'color[1]', 'i', '0'], ['V', 1, 'color[2]', 'i', '0'],
    /* 第二步：连上 0→1 这条边（这一步的"当前顶点"是从新边推出来的，不是源码里的指针） */
    ['S', 2], ['W', 2, 'edge', 0, 1], ['V', 2, 'edge[0][1]', 'i', '1'],
    /* 第三步：color[1] = 1（进栈标灰）→ 本步改动的顶点是 1 号 */
    ['S', 3], ['W', 3, 'color', 1], ['V', 3, 'color[1]', 'i', '1'],
  ];
  /* 源码里 `edge[u][v]` 与 `color[u]` 用同一个下标 u：这就是"color[] 是顶点上的值"的判据，
     引擎只认这个，不靠名字猜。 */
  const run = buildLayerRun({
    trace: { events },
    sourceLines: ['// @ds graph: edge', 'color[u] = 1;', 'if (edge[u][v] == 0) {', '}'],
  });
  const graphAt = (index) => (run.steps[index].layers || []).find((layer) => String(layer.id).startsWith('graph-arr:'));

  const added = graphAt(1);
  assert.deepEqual(added.roles.activeEdge, { from: 'g0', to: 'g1' });
  assert.equal(added.roles.cursor.fromEdge, true, '写边推出来的游标要标 fromEdge：它不代表"游标走到过这里"');
  assert.equal(added.roles.focusVertex, undefined, '这一步没改顶点状态，就没有改动的顶点');

  const colored = graphAt(2);
  assert.deepEqual(colored.roles.focusVertex, { node: 'g1', name: 'color', value: '1' },
    '本步改了 color[1] → 图视图要能点亮 1 号顶点，并说出改成什么值');
});
