import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { CUSTOM_SAMPLES, customSample, loadCustomSample } from '../frontend/src/features/custom-code/samples.js';
import { engineHealth, traceProgram } from '../backend/src/custom-code/detect-engine.js';
import { buildLayerRun } from '../backend/src/custom-code/engine-layers.js';
import { runCustomCodeWithEngine } from '../backend/src/custom-code/runner.js';

// 步骤4：网上取的真实自定义代码样例 —— 元数据、原样性（sha256）、端到端（编译→插桩→折叠→渲染）。

const compilerReady = () => {
  try { return engineHealth().ok; } catch { return false; }
};
const SAMPLE_FILE = new URL('../frontend/samples/ll-iitg.c', import.meta.url);
const WEB = customSample('web-ll-iitg');

test('示例库：每条示例都有 id/标题/语言/模式，网上样例带来源与 sha256', () => {
  assert.ok(CUSTOM_SAMPLES.length >= 2);
  for (const sample of CUSTOM_SAMPLES) {
    assert.ok(sample.id && sample.title, '示例缺 id/标题');
    assert.ok(sample.language === 'c' || sample.language === 'cpp');
    assert.ok(sample.mode === 'program' || sample.mode === 'function');
    assert.ok(sample.expect && Array.isArray(sample.expect.families) && sample.expect.minSteps > 0);
  }
  assert.equal(WEB.mode, 'program');
  assert.match(WEB.source, /^https:\/\//, '网上样例必须写来源');
  assert.match(WEB.sha256, /^[0-9a-f]{64}$/);
});

test('网上样例是**原样**的：文件存在、无 BOM、sha256 与记录一致、含 main', async () => {
  const bytes = await readFile(SAMPLE_FILE);
  assert.notEqual(bytes[0], 0xEF, '文件不该带 UTF-8 BOM');
  /* 换行归一化后再算哈希：`.gitattributes` 已把该文件锁成 -text，
     但不同平台/历史 checkout 上仍可能带 CRLF —— 那不算"内容被改过"，
     真正要盯的是"代码本身有没有被人动过"（行尾不是代码）。 */
  const normalized = Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
  const hash = createHash('sha256').update(normalized).digest('hex');
  assert.equal(hash, WEB.sha256, '样例文件被改过了（sha256 不一致；按 LF 归一化后计算）');
  const text = normalized.toString('utf8');
  assert.match(text, /\bint\s+main\s*\(/, '网上样例应是整程序');
  assert.match(text, /typedef struct Node/, '样例应定义链表结点');
  assert.ok(text.split('\n').length >= 100, '样例行数偏少：' + text.split('\n').length);
});

test('loadCustomSample：整程序读本地文件、函数示例用内联代码、未知 id 报错', async () => {
  const program = await loadCustomSample('web-ll-iitg', async (path) => {
    assert.equal(path, WEB.path);
    return { ok: true, text: async () => 'int main(void){return 0;}' };
  });
  assert.equal(program.code, 'int main(void){return 0;}');
  assert.equal(program.mode, 'program');

  const inline = await loadCustomSample('builtin-bubble');
  assert.match(inline.code, /void sort\(int a\[\], int n\)/);
  assert.equal(inline.mode, 'function');

  await assert.rejects(() => loadCustomSample('nope'), /没有这个自定义代码示例/);
});

test('端到端：网上样例（未改动）→ 真编译 + 插桩 → 折叠出链表层 → 能进项目自己的视图渲染', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = await readFile(SAMPLE_FILE, 'utf8');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 240));
  assert.equal(trace.degradedMode, 'full', '应完整插桩，不该降级：' + trace.degradedMode);
  assert.ok(trace.steps >= WEB.expect.minSteps, `步数偏少：${trace.steps}`);
  assert.ok(trace.events.length > 200, '事件偏少：' + trace.events.length);

  const layerRun = trace.layerRun;
  assert.ok(layerRun && layerRun.ok === true, '折叠失败：' + (layerRun && layerRun.error));
  for (const family of WEB.expect.families) assert.ok(layerRun.families.includes(family), `没识别出 ${family}：` + layerRun.families.join(','));
  assert.ok(layerRun.style === 3, '链表样例的主画法应是 style 3：' + layerRun.style);
  const counts = layerRun.stats.nodeCounts.filter((row) => row.shape === 'list');
  assert.ok(counts.length >= 1 && counts.every((row) => row.nodes <= 32), '结点数应在上限内：' + JSON.stringify(counts));

  /* 真渲染一遍：链表走的是项目自己的 treeviz（与主菜单同源），每步画出的结点/连线要多于 0
     且不抛异常；最后一步的结点数应等于该步层里的结点数。
     用生产路径同一个选层函数（layerOf）取层：一步里同一个结构可能有好几份 dump（每个指针变量一份），
     视图画的是"结点最多、上一次那条"的那层，测试也得按它算，否则拿碎片层去比必然对不上。 */
  const { structureKindOf, createLayerAdapter, layerOf } = await import('../frontend/src/features/custom-code/engine-frame.js');
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const stats = withTreeDom(() => {
    const view = createStructureView({ title: '链表', adapter: createLayerAdapter() });
    view.setRun(layerRun);
    let rendered = 0;
    let peakNodes = 0;
    let previous = null;
    for (const step of layerRun.steps.slice(0, 40)) {
      const layer = layerOf(step, previous);
      previous = layer;
      assert.equal(structureKindOf(layer), 'list', '链表层应判成线性结构');
      view.showStep(step);
      const drawn = countWhere(view.element, (node) => node.attributes?.['data-node-id'] !== undefined);
      if (layer && (layer.data?.nodes ?? []).length) {
        assert.equal(drawn, layer.data.nodes.length, `第 ${step.stepIndex} 步结点数应等于层数据`);
        peakNodes = Math.max(peakNodes, drawn);
      }
      rendered += 1;
    }
    view.destroy();
    return { rendered, peakNodes };
  });
  assert.ok(stats.rendered >= 10, '至少渲染 10 步，实际 ' + stats.rendered);
  /* 看"峰值"而不是"末帧"：这是插入/删除混合的整程序，日志末段可能只剩两个结点；
     而且 if/while 条件行现在也各占一步（比较要看得见），末帧不一定是"最长的那条链" */
  assert.ok(stats.peakNodes >= 3, '渲染出来的结点偏少：峰值 ' + stats.peakNodes);
});

test('端到端：函数体示例走夹具链路，数组排好且每轮出步', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const sample = await loadCustomSample('builtin-bubble');
  const run = await runCustomCodeWithEngine({ language: sample.language, source: sample.code, array: [5, 1, 4, 2] });
  assert.deepEqual(run.result, [1, 2, 4, 5]);
  assert.ok(run.steps.length >= sample.expect.minSteps);
  const innerLoop = run.steps.filter((step) => step.lineId === '4').length;
  assert.ok(innerLoop >= 3, '内层循环应每轮出步：' + innerLoop);
});

/* 笔记里的链接（第二章、第三/四章、第 5/6 章）都指向这些样例 —— 它们必须**真的能跑**：
   编译 + 完整插桩（不降级）+ 步数够 + 折叠出预期的结构族。链接坏了这里先红。 */
test('所有整程序样例都能真编译、完整插桩并折叠出预期结构族', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const programs = CUSTOM_SAMPLES.filter((sample) => sample.mode === 'program');
  assert.ok(programs.length >= 16, '整程序样例偏少：' + programs.length);
  const problems = [];
  for (const sample of programs) {
    const code = await readFile(new URL('../frontend' + sample.path, import.meta.url), 'utf8');
    const trace = await traceProgram({ code, lang: sample.language, maxSteps: 4000, withLayers: true });
    if (trace.ok !== true) {
      problems.push(sample.id + '：编译/运行失败 ' + String(trace.log || '').slice(0, 160));
      continue;
    }
    if (trace.degradedMode !== 'full') {
      problems.push(sample.id + '：插桩降级成 ' + trace.degradedMode + '（看不到结构变化，等于没动画）');
      continue;
    }
    if (trace.steps < sample.expect.minSteps) {
      problems.push(sample.id + '：步数 ' + trace.steps + ' 少于 ' + sample.expect.minSteps);
      continue;
    }
    const layerRun = trace.layerRun;
    if (!layerRun || layerRun.ok !== true) {
      problems.push(sample.id + '：折叠失败 ' + String(layerRun && layerRun.error));
      continue;
    }
    for (const family of sample.expect.families) {
      if (!layerRun.families.includes(family)) problems.push(sample.id + '：没识别出 ' + family + '（实际 ' + layerRun.families.join(',') + '）');
    }
  }
  assert.deepEqual(problems, [], '有样例跑不起来：\n' + problems.join('\n'));
});

/* ---------------- 假 DOM（够 treeviz 画一帧：append/replaceChildren/children 这套面） ---------------- */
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
