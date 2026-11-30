import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLayerRun } from '../backend/src/custom-code/engine-layers.js';
import {
  createLayerAdapter, frameFromLayer, graphFromLayer, graphStepVariables, layerOf, primaryViewOfRun, structureKindLabel, structureKindOf,
} from '../frontend/src/features/custom-code/engine-frame.js';

// 自定义代码的"基本元素"必须指向项目自己的视图（001 标准）：
//   链表 style 3 / 树 style 9 → treeviz；图 style 10（非 tree 布局）→ 图预览。
// 这里用**真的** engine-layers 折叠出的 step.layers 当夹具，避免自造形状与后端漂移。

const ONE_LINE = ['a'];

/** 链表：连续 L 事件 + LE(list) 收尾 */
const listTrace = () => ({
  events: [
    ['S', 1],
    ['L', 'p', 0, '10', 1000, 1],
    ['L', 'p', 1, '20', 2000, 1],
    ['L', 'p', 2, '30', 0, 0],
    ['LE', 'p', 3, 'list'],
  ],
});

/** 二叉树：root 带 left/right 子结点 */
const treeTrace = () => ({
  events: [
    ['S', 1],
    ['L', 'root', 0, '1', 1000, 1], ['NM', 'root', 0, 'left=1'], ['NM', 'root', 0, 'right=2'],
    ['L', 'root', 1, '2', 2000, 0], ['NM', 'root', 1, 'left=-1'], ['NM', 'root', 1, 'right=-1'],
    ['L', 'root', 2, '3', 3000, 0], ['NM', 'root', 2, 'left=-1'], ['NM', 'root', 2, 'right=-1'],
    ['LE', 'root', 3, 'tree'],
  ],
});

/** 图 walker：M 开一轮 dump，N 报结点标签，NE 报边（引擎里图就是这三种事件） */
const graphTrace = () => ({
  events: [
    ['S', 1],
    ['M', 'g', 'begin=1;len=0'],
    ['N', 'g', 0, 'A'],
    ['N', 'g', 1, 'B'],
    ['NE', 'g', 0, 1],
  ],
});

const runOf = (trace) => buildLayerRun({ trace, sourceLines: ONE_LINE });
const firstStep = (trace) => runOf(trace).steps[0];

test('基本元素判定：样式 3/9/10 各自落到 list/tree/graph，其余（数组、内存单元）不接管', () => {
  const list = firstStep(listTrace());
  const tree = firstStep(treeTrace());
  const graph = firstStep(graphTrace());

  assert.equal(structureKindOf(layerOf(list)), 'list');
  assert.equal(structureKindOf(layerOf(tree)), 'tree');
  assert.equal(structureKindOf(layerOf(graph)), 'graph');

  // 数组 / 内存单元不是这三种基本元素：不能抢走渲染
  assert.equal(structureKindOf({ style: 1 }), null);
  assert.equal(structureKindOf({ style: 7 }), null);
  assert.equal(structureKindOf(null), null);

  // style 10 也可能是"多路树"（Trie / B 树），靠 props.layout 区分
  assert.equal(structureKindOf({ style: 10, props: { layout: 'tree' } }), 'tree');
  assert.equal(structureKindOf({ style: 10, props: {} }), 'graph');
});

test('主视图判定：图/链/树各报自己的名字，纯数组仍是数组视图（PR #81 §1 的视口标题）', () => {
  /* run.structure 由 engine-program 组装时写入（纯数组 → 'array'，其余 → 'structure'），
     这里按同样的形状包一层，避免自造与真实 run 不同的对象。 */
  const asStructureRun = (trace) => ({ structure: 'structure', ...runOf(trace) });
  const asArrayRun = (steps) => ({ structure: 'array', steps });

  // 有向图 DFS：视口标题必须是「图视图」，不能还写着「数组视图」
  const graphRun = asStructureRun(graphTrace());
  assert.deepEqual({ kind: primaryViewOfRun(graphRun).kind, name: primaryViewOfRun(graphRun).name }, { kind: 'graph', name: '图视图' });
  assert.equal(primaryViewOfRun(asStructureRun(listTrace())).name, '结构视图');
  assert.equal(primaryViewOfRun(asStructureRun(treeTrace())).name, '结构视图');

  // 纯数组程序（没有结构层）：仍然是数组视图，标题/图例不该假装有结构
  assert.deepEqual(primaryViewOfRun(asArrayRun([{ layers: [{ style: 1, data: { values: [1, 2] } }] }])),
    { kind: 'array', name: '数组视图', layer: null });
  assert.equal(primaryViewOfRun(null).name, '数组视图');

  // 结构层只出现在第 3 步：不能因为第 0 步是数组就判成数组视图
  const late = {
    structure: 'structure',
    steps: [{ layers: [{ style: 1, data: { values: [0, 0] } }] }, { layers: [{ style: 1, data: { values: [1, 0] } }] }, ...graphRun.steps],
  };
  assert.equal(primaryViewOfRun(late).name, '图视图');
  assert.equal(primaryViewOfRun(late).layer?.style, 10);
});

test('layerOf：一步里有多个层时按 树 > 链表 > 图 取主结构层', () => {
  const step = {
    layers: [
      { style: 1, data: { values: [1, 2] } },
      { style: 10, data: { nodes: [], edges: [] } },
      { style: 3, data: { nodes: [], links: [] } },
      { style: 9, data: { nodes: [] } },
    ],
  };
  assert.equal(layerOf(step).style, 9);
  assert.equal(layerOf({ layers: [{ style: 3 }] }).style, 3);
  assert.equal(layerOf({ layers: [{ style: 1 }] }), null);
  assert.equal(layerOf({}), null);
});

test('链表层 → treeviz 帧：结点按链序、next 边成对、根是 head', () => {
  const frame = frameFromLayer(layerOf(firstStep(listTrace())));
  assert.equal(frame.layout, 'tree');
  assert.equal(frame.empty, false);
  assert.deepEqual(frame.nodes.map((node) => node.id), ['n0', 'n1', 'n2']);
  assert.deepEqual(frame.nodes.map((node) => node.label), ['10', '20', '30']);
  assert.deepEqual(frame.roots, ['n0']);
  assert.deepEqual(frame.edges.map((edge) => [edge.from, edge.to]), [['n0', 'n1'], ['n1', 'n2']]);
  assert.ok(frame.edges.every((edge) => edge.kind === 'child' && edge.label === 'next'), '链表的边应标 next');
});

test('树层 → treeviz 帧：left/right 变 child 边，根取 layer.data.roots', () => {
  const frame = frameFromLayer(layerOf(firstStep(treeTrace())));
  assert.equal(frame.empty, false);
  assert.deepEqual(frame.nodes.map((node) => node.id), ['n0', 'n1', 'n2']);
  assert.deepEqual(frame.roots, ['n0']);
  const pairs = frame.edges.map((edge) => edge.from + '->' + edge.to).sort();
  assert.deepEqual(pairs, ['n0->n1', 'n0->n2']);
  assert.deepEqual(frame.edges.map((edge) => edge.side).sort(), ['left', 'right']);
  // 同一份帧要能被 treeviz 内核直接吃下（有布局坐标、有连线端点）
  assert.ok(frame.nodes.every((node) => typeof node.id === 'string'));
});

test('图状层 → 图预览：label 当结点名、下标映射边、label/directed 透传', () => {
  const graph = graphFromLayer(layerOf(firstStep(graphTrace())));
  assert.deepEqual(graph.nodes, ['A', 'B']);
  assert.equal(graph.edges.length, 1);
  assert.deepEqual(graph.edges[0].slice(0, 2), ['A', 'B']);
  assert.equal(graph.directed, true, '引擎把图当有向图画（props.directed）');

  // 悬空边（端点不在结点表里）必须丢掉，不能让预览画出孤立线
  const dangling = graphFromLayer({ data: { nodes: [{ id: 'n0', label: 'A' }], edges: [{ from: 'n0', to: 'zz' }] } });
  assert.deepEqual(dangling.edges, []);
  assert.deepEqual(graphFromLayer(null), { nodes: [], edges: [], directed: false, badges: {} });
  assert.deepEqual(graphFromLayer({ data: { nodes: [{ id: 'g0', label: 'A', sub: '2' }], edges: [] } }).badges, { A: '2' },
    '顶点下方的小字（color/dist 这类每顶点一个值的数组）要透传成 badges');
});

test('没有结构层时给空帧（不是崩溃）：给用户一句能读懂的提示', () => {
  const frame = frameFromLayer(null);
  assert.equal(frame.empty, true);
  assert.deepEqual(frame.nodes, []);
  assert.match(frame.emptyText, /结构/);
  const adapted = createLayerAdapter()({ layers: [{ style: 1, data: { values: [3, 1, 2] } }] });
  assert.equal(adapted.empty, true, '数组步不该被结构视图接管');
});

test('适配器：首帧不标新增，之后新增结点=落点、新增边=本步活动边', () => {
  const adapt = createLayerAdapter();
  const steps = runOf(listTrace()).steps;
  const frames = steps.map((step) => adapt(step));
  const first = frames[0];
  assert.equal(first.incoming, null, '首帧应整条链一起入场，不标"新增"');
  assert.deepEqual(first.activeEdges, []);
  assert.deepEqual(first.candidates, []);

  const growing = [
    { layers: [{ style: 3, data: { head: 'n0', nodes: [{ id: 'n0', value: 10 }], links: [] } }] },
    { layers: [{ style: 3, data: { head: 'n0', nodes: [{ id: 'n0', value: 10 }, { id: 'n1', value: 20 }], links: [{ from: 'n0', to: 'n1' }] } }] },
  ];
  const grow = createLayerAdapter();
  assert.equal(grow(growing[0]).incoming, null);
  const second = grow(growing[1]);
  assert.equal(second.incoming, 'n1', '新增一个结点时应标成落点');
  assert.deepEqual(second.activeEdges.map((edge) => edge.from + '->' + edge.to), ['n0->n1']);

  const multi = createLayerAdapter();
  multi(growing[0]);
  const burst = multi({ layers: [{ style: 3, data: { head: 'n0', nodes: [{ id: 'n0', value: 10 }, { id: 'n1', value: 20 }, { id: 'n2', value: 30 }], links: [] } }] });
  assert.deepEqual(burst.candidates, ['n1', 'n2'], '一次新增多个结点时归为候选集');
  assert.equal(burst.incoming, null);
});

test('适配器是有状态的：换一步就重算，不留上一步的落点', () => {
  const adapt = createLayerAdapter();
  const a = { layers: [{ style: 9, data: { roots: ['n0'], nodes: [{ id: 'n0', value: 1 }], } }] };
  const b = { layers: [{ style: 9, data: { roots: ['n0'], nodes: [{ id: 'n0', value: 1 }, { id: 'n1', value: 2 }] } }] };
  adapt(a);
  assert.equal(adapt(b).incoming, 'n1');
  assert.equal(adapt(b).incoming, null, '同一形状再来一步不该重复弹动效');
});

test('结构名：三种基本元素各有中文名，其它兜底', () => {
  assert.equal(structureKindLabel('tree'), '树形结构');
  assert.equal(structureKindLabel('list'), '线性结构（链表）');
  assert.equal(structureKindLabel('graph'), '图状结构');
  assert.equal(structureKindLabel(null), '结构');
});

/* ---------------- 「当前节点」指示：这一行的指针指到哪，就点亮哪个结点 ---------------- */
// 主菜单的树视图靠 step.variables.currentNode 点亮当前节点；自定义代码没有算法语义，
// 只有"这一行源码写了哪个指针 + 那个指针的链头地址"这两件事实（见 engine-layers 的 cursorPointerOf）。

test('层里带 roles.cursor → 帧里就有 current（紫底 + 光环），没带就一个都不点亮', () => {
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [
        { id: 'n0', label: 'A', left: 'n1', right: null },
        { id: 'n1', label: 'B', left: null, right: null },
      ],
    },
    roles: { cursor: { name: 'p', label: 'p', node: 'n1' } },
  };
  const frame = frameFromLayer(layer);
  assert.equal(frame.current, 'n1', '当前节点必须来自 roles.cursor');
  assert.equal(frame.nodes.find(node => node.id === 'n1').tag, 'p', '当前结点上方要标出是哪个指针');
  assert.equal(frame.nodes.find(node => node.id === 'n0').tag, undefined);

  // 没有 cursor（这一行没提到任何指针）：不点亮、不编造
  assert.equal(frameFromLayer({ ...layer, roles: {} }).current, null);
  // cursor 指的结点不在这一层里：也不能点亮别处
  const stray = frameFromLayer({ ...layer, roles: { cursor: { name: 'p', label: 'p', node: 'zz' } } });
  assert.equal(stray.current, null);
});

test('多个指针指向同一结点时，结点上方按指针名标出（超过两个用 +n 收敛）', () => {
  const layer = {
    style: 3,
    data: { head: 'n0', nodes: [{ id: 'n0', value: 10 }, { id: 'n1', value: 20 }], links: [{ from: 'n0', to: 'n1' }] },
    roles: {
      cursor: { name: 'cur', label: 'cur', node: 'n1' },
      pointers: [
        { id: 'head', label: 'head', node: 'n0' },
        { id: 'cur', label: 'cur', node: 'n1' },
        { id: 'prev', label: 'prev', node: 'n1' },
        { id: 'q', label: 'q', node: 'n1' },
      ],
    },
  };
  const frame = frameFromLayer(layer);
  assert.equal(frame.current, 'n1');
  assert.equal(frame.nodes.find(node => node.id === 'n0').tag, 'head');
  assert.equal(frame.nodes.find(node => node.id === 'n1').tag, 'cur prev +1', '当前指针排在最前，最多列两个');
});

test('端到端：这一行写了指针才有 current；行里只出现别的变量就不点亮', () => {
  const toStep = (lineText) => {
    const trace = {
      events: [
        ['S', 1],
        ['L', 'p', 0, '10', 1000, 1],
        ['L', 'p', 1, '20', 2000, 0],
        ['LE', 'p', 2, 'list'],
      ],
    };
    const run = buildLayerRun({ trace, sourceLines: [lineText] });
    return { step: run.steps.at(-1), lineText };
  };
  /* `while (p != NULL)` / `p = p->next` 这类行：p 写在里面 → 当前节点 = p 指的那个结点 */
  for (const line of ['while (p != NULL) {', 'p = p->next;', 'Visit(p);']) {
    const { step } = toStep(line);
    assert.ok(step.layers[0].roles.cursor, `${line} 应给出 cursor`);
    assert.equal(step.layers[0].roles.cursor.name, 'p');
    assert.equal(frameFromLayer(step.layers[0]).current, 'n0');
  }
  /* 这一行没提到 p（比如 `count = count + 1;`）：不许凭空点亮 */
  const quiet = toStep('count = count + 1;');
  assert.equal(quiet.step.layers[0].roles.cursor, undefined, '行里没写指针就不该有 cursor');
  assert.equal(frameFromLayer(quiet.step.layers[0]).current, null);
});

test('接线：帧里有 current 时，treeviz 的图例真的列出「当前节点」并给结点挂 is-current', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [
        { id: 'n0', label: 'A', left: 'n1', right: null },
        { id: 'n1', label: 'B', left: null, right: null },
      ],
    },
    roles: { cursor: { name: 'p', label: 'p', node: 'n1' } },
  };
  const view = withDom(() => {
    const instance = createStructureView({ title: '树形结构', adapter: () => frameFromLayer(layer) });
    instance.showStep({ layers: [layer] });
    return instance;
  });
  const texts = [];
  const collect = (node) => {
    if (node.textContent) texts.push(String(node.textContent));
    for (const child of node.children ?? []) collect(child);
  };
  collect(view.element);
  assert.ok(texts.includes('当前节点'), '图例应出现「当前节点」：' + texts.join(' | '));
  const nodeGroup = findTag(view.element, (node) => node.attributes?.['data-node-id'] === 'n1');
  assert.ok(nodeGroup, '没画出 n1');
  assert.ok(nodeGroup.classes.has('is-current'), '当前节点要挂 is-current');
  const tag = findTag(view.element, (node) => String(node.attributes?.class ?? '').includes('treeviz-tag'));
  assert.ok(tag && tag.textContent === 'p', '结点上方要写指针名 p');
});

/* ---------------- 接线：层 → treeviz 内核真的画出结点与连线 ---------------- */
// 与 tests/tree-view.test.mjs 同款最小 DOM：能画一帧即可，不引依赖。
function withDom(run) {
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
        if (name.startsWith('data-')) {
          const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
          node.dataset[key] = String(value);
        }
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

const countTag = (root, predicate) => {
  let total = 0;
  const walk = (node) => {
    if (predicate(node)) total += 1;
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return total;
};

/** 找到第一个满足条件的节点（不短路内部遍历的复杂度无所谓，测试用） */
const findTag = (root, predicate) => {
  if (predicate(root)) return root;
  for (const child of root.children ?? []) {
    const found = findTag(child, predicate);
    if (found) return found;
  }
  return null;
};

test('接线：链表层/树层经适配器喂给 treeviz 内核，每步画出的结点与连线数 == 帧里的数据', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  for (const [name, trace, wantNodes, wantEdges] of [
    ['线性结构', listTrace(), 3, 2],
    ['树形结构', treeTrace(), 3, 2],
  ]) {
    const run = runOf(trace);
    const frames = [];
    const view = withDom(() => {
      const instance = createStructureView({ title: name, adapter: (step) => { const frame = createLayerAdapter()(step); frames.push(frame); return frame; } });
      instance.setRun(run);
      for (const step of run.steps) instance.showStep(step);
      return instance;
    });
    const nodes = countTag(view.element, (node) => node.attributes?.['data-node-id'] !== undefined);
    const lines = countTag(view.element, (node) => node.tagName === 'line');
    assert.equal(frames.length, run.steps.length, name + '：每步都要过一次适配器');
    const last = frames.at(-1);
    assert.equal(nodes, wantNodes, `${name}：结点数（画 ${nodes} / 帧 ${last.nodes.length}）`);
    assert.equal(lines, wantEdges, `${name}：连线数（画 ${lines} / 帧 ${last.edges.length}）`);
  }
});

test('接线：树按深度分层，链表走横向蛇形（不再一根长条竖下去）', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const depthOf = (trace) => {
    const run = runOf(trace);
    const view = withDom(() => {
      const instance = createStructureView({ title: '结构', adapter: createLayerAdapter() });
      instance.setRun(run);
      instance.showStep(run.steps.at(-1));
      return instance;
    });
    const svg = findTag(view.element, (node) => String(node.attributes?.class ?? '').includes('treeviz-svg'));
    assert.ok(svg, '没画出 treeviz-svg');
    /* 内核把"几层"写在 aria-label 里（层号来自 layoutTree 的 depthMax），比内部坐标更稳 */
    const match = /(\d+)\s*个节点，\s*(\d+)\s*层/.exec(String(svg.attributes['aria-label'] ?? ''));
    assert.ok(match, 'svg 缺少节点/层数说明：' + svg.attributes['aria-label']);
    return { nodes: Number(match[1]), depth: Number(match[2]) };
  };
  const tree = depthOf(treeTrace());
  assert.deepEqual(tree, { nodes: 3, depth: 2 }, '一棵 3 结点两层的树应占 2 个层号');
  const list = depthOf(listTrace());
  assert.deepEqual(list, { nodes: 3, depth: 1 }, '链表的 3 个结点应横向排在一行（以前是各占一层，真的变成一根长条）');
});

test('长链走蛇形：一行放不下就折到下一行，换行处上下对齐（连线不乱穿）', async () => {
  const { layoutTree } = await import('../frontend/src/features/visualization/tree-view.js');
  /* 12 个结点的链：一行 6 个，共 2 行；偶数行往右、奇数行往左 */
  const nodes = Array.from({ length: 12 }, (_, index) => ({
    id: 'n' + index,
    label: String(index),
    children: index < 11 ? ['n' + (index + 1)] : [],
  }));
  const layout = layoutTree(nodes, ['n0']);
  const positions = [...layout.positions.entries()];
  assert.equal(positions.length, 12);
  const rows = new Set(positions.map(([, point]) => point.y));
  assert.equal(rows.size, 2, '12 个结点应折成 2 行');
  const firstRow = positions.slice(0, 6).map(([, point]) => point.y);
  assert.equal(new Set(firstRow).size, 1, '前 6 个在同一行');
  assert.ok(positions[5][1].x > positions[0][1].x, '偶数行从左往右排');
  assert.ok(positions[6][1].x > positions[11][1].x, '奇数行从右往左排（蛇形折回）');
  assert.equal(positions[5][1].x, positions[6][1].x, '换行处的上下两个结点要同一列（连线是竖的）');
  assert.ok(layout.height < 300, '两行不该把画布拉到很长：' + layout.height);
});

/* ---------------- 选层：一步里有多份 dump 时，别挑碎片 ---------------- */
// 插桩对每个指针变量各 dump 一遍：`root`（整棵树）与 `p`（当前子树、甚至只是个刚 malloc 的半成品）
// 会同时出现在一步里。早先按数组顺序取第一层，画面上就是"树忽然只剩一个结点，过两步又长回来"。

const treeLayerOf = (title, count, extra = {}) => ({
  id: 'tree:' + title,
  title,
  style: 9,
  data: {
    roots: ['n0'],
    nodes: Array.from({ length: count }, (_, i) => ({ id: 'n' + i, label: 'n' + i })),
  },
  ...extra,
});

test('layerOf：同类里取结点最多的那层，碎片层不再把整棵树顶掉', () => {
  const step = { layers: [treeLayerOf('p', 1), treeLayerOf('root', 4), treeLayerOf('b', 2)] };
  assert.equal(layerOf(step).title, 'root');

  // 结点数打平时优先上一次画的那层（避免每步换一套结点编号 → 看起来"全是新结点"）
  const tie = { layers: [treeLayerOf('p', 3), treeLayerOf('root', 3)] };
  assert.equal(layerOf(tie).title, 'p');
  assert.equal(layerOf(tie, treeLayerOf('root', 3)).title, 'root');

  // 树优先于链表、链表优先于图的规则不变
  const mixed = { layers: [{ style: 3, id: 'list:x', data: { nodes: [{ id: 'n0' }, { id: 'n1' }, { id: 'n2' }] } }, treeLayerOf('root', 1)] };
  assert.equal(layerOf(mixed).style, 9);
});

test('适配器：整棵树与碎片同时存在时画整棵树，且 current 仍在同一棵树上', () => {
  const full = treeLayerOf('root', 4, { roles: { cursor: { name: 'p', label: 'p', node: 'n2' } } });
  const fragment = treeLayerOf('p', 1, { roles: { cursor: { name: 'p', label: 'p', node: 'n0' } } });
  const adapt = createLayerAdapter();
  const frame = adapt({ layers: [fragment, full] });
  assert.equal(frame.nodes.length, 4, '应画整棵树');
  assert.equal(frame.current, 'n2', '当前节点要落在画出来的那棵树上');
});

/* ---------------- 跨步标记在帧里的落地 ---------------- */

test('帧：根→当前节点的路径、指针移动箭头、改值/新申请/释放透传', () => {
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [
        { id: 'n0', label: 'A', left: 'n1', right: null },
        { id: 'n1', label: 'B', left: 'n2', right: null },
        { id: 'n2', label: 'C', left: null, right: null },
      ],
    },
    roles: {
      cursor: { name: 'p', label: 'p', node: 'n2' },
      pointers: [{ id: 'p', label: 'p', node: 'n2' }],
      moved: [{ name: 'p', from: 'n1', to: 'n2' }],
      changed: ['n1'],
      allocated: ['n2'],
      freedCount: 2,
    },
  };
  const frame = frameFromLayer(layer);
  assert.deepEqual(frame.path, ['n0', 'n1', 'n2'], '路径要沿父子边从根连到当前节点');
  assert.deepEqual(frame.moved, [{ name: 'p', from: 'n1', to: 'n2' }]);
  const moveEdge = frame.edges.find((edge) => edge.kind === 'move');
  assert.ok(moveEdge, '指针移动要在帧里变成一条边');
  assert.deepEqual([moveEdge.from, moveEdge.to, moveEdge.label], ['n1', 'n2', 'p']);
  assert.deepEqual(frame.changed, ['n1']);
  assert.deepEqual(frame.allocated, ['n2']);
  assert.equal(frame.freedCount, 2);

  /* 端点不在本层（旧结点已经没了）→ 不画假箭头 */
  const stray = frameFromLayer({ ...layer, roles: { ...layer.roles, moved: [{ name: 'p', from: 'zz', to: 'n2' }] } });
  assert.deepEqual(stray.moved, []);
  assert.equal(stray.edges.filter((edge) => edge.kind === 'move').length, 0);

  /* 链表也能算路径：head → 当前结点 */
  const list = frameFromLayer({
    style: 3,
    data: { head: 'n0', nodes: [{ id: 'n0', value: 1 }, { id: 'n1', value: 2 }], links: [{ from: 'n0', to: 'n1' }] },
    roles: { cursor: { name: 'cur', label: 'cur', node: 'n1' } },
  });
  assert.deepEqual(list.path, ['n0', 'n1']);
});

test('适配器：首帧不画"指针移动"（还没有上一步）', () => {
  const layer = {
    style: 3,
    id: 'list:head',
    data: { head: 'n0', nodes: [{ id: 'n0', value: 1 }, { id: 'n1', value: 2 }], links: [{ from: 'n0', to: 'n1' }] },
    roles: { moved: [{ name: 'cur', from: 'n0', to: 'n1' }] },
  };
  const frame = createLayerAdapter()({ layers: [layer] });
  assert.deepEqual(frame.moved, [], '第一帧没有"上一步"，不许画移动');
  assert.equal(frame.edges.filter((edge) => edge.kind === 'move').length, 0);
});

test('接线：新增的几条标记真的出现在图例里，结点/边也挂上了对应 class', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [
        { id: 'n0', label: 'A', left: 'n1', right: null },
        { id: 'n1', label: 'B', left: null, right: null },
      ],
    },
    roles: {
      cursor: { name: 'p', label: 'p', node: 'n1' },
      moved: [{ name: 'p', from: 'n0', to: 'n1' }],
      changed: ['n1'],
      allocated: ['n1'],
      freedCount: 1,
    },
  };
  const view = withDom(() => {
    const instance = createStructureView({ title: '结构', adapter: (step) => {
      const frame = frameFromLayer(layer);
      frame.call = { depth: 3, name: 'walk', stack: ['main', 'walk', 'walk'] };
      return frame;
    } });
    instance.showStep({ layers: [layer], call: { depth: 3, name: 'walk' } });
    return instance;
  });
  const texts = [];
  const collect = (node) => {
    if (node.textContent) texts.push(String(node.textContent));
    for (const child of node.children ?? []) collect(child);
  };
  collect(view.element);
  const legend = texts.join(' | ');
  for (const want of ['当前节点', '本步指针移动', '改了', '新申请', '释放 1 块', '调用深度 3']) {
    assert.ok(legend.includes(want), '图例缺少「' + want + '」：' + legend);
  }
  const nodeGroup = findTag(view.element, (node) => node.attributes?.['data-node-id'] === 'n1');
  assert.ok(nodeGroup.classes.has('is-changed'), '改值结点要挂 is-changed');
  assert.ok(nodeGroup.classes.has('is-alloc'), '新申请结点要挂 is-alloc');
  const moveLine = findTag(view.element, (node) => node.tagName === 'line' && String(node.attributes?.class ?? '').includes('is-move'));
  assert.ok(moveLine, '指针移动要画成一条 is-move 的线');
});

/* ---------------- 置空空槽：帧里透传 + 真画出 ∅ 槽 ---------------- */

test('帧：置空标记透传到帧，指不到本层结点的条目丢掉', () => {
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [{ id: 'n0', label: 'A', left: 'n1', right: null }, { id: 'n1', label: 'B', left: null, right: null }],
    },
    roles: { cursor: { name: 'p', label: 'p', node: 'n1' }, cleared: [
      { node: 'n1', side: 'left', field: 'lchild', name: 'p' },
      { node: 'zz', side: 'right', field: 'rchild', name: 'p' },
    ] },
  };
  const frame = frameFromLayer(layer);
  assert.deepEqual(frame.cleared, [{ node: 'n1', side: 'left', field: 'lchild', name: 'p' }], '指不到本层结点的条目要丢掉');
});

test('接线：置空那一步真的画出虚线空槽 ∅ + 字段名，并进图例', async () => {
  const { createStructureView } = await import('../frontend/src/features/visualization/tree-view.js');
  const layer = {
    style: 9,
    data: {
      roots: ['n0'],
      nodes: [{ id: 'n0', label: 'A', left: 'n1', right: null }, { id: 'n1', label: 'B', left: null, right: null }],
    },
    roles: { cursor: { name: 'p', label: 'p', node: 'n0' }, cleared: [{ node: 'n0', side: 'left', field: 'lchild', name: 'p' }] },
  };
  const view = withDom(() => {
    const instance = createStructureView({ title: '树形结构', adapter: () => frameFromLayer(layer) });
    instance.showStep({ layers: [layer] });
    return instance;
  });
  const texts = [];
  const collect = (node) => {
    if (node.textContent) texts.push(String(node.textContent));
    for (const child of node.children ?? []) collect(child);
  };
  collect(view.element);
  assert.ok(texts.join(' | ').includes('∅＝本步把这个孩子置空'), '图例要说明空槽的含义');
  const slot = findTag(view.element, (node) => String(node.attributes?.class ?? '') === 'treeviz-slot');
  assert.ok(slot, '要画出虚线空槽');
  assert.ok(texts.includes('∅'), '空槽里要有 ∅');
  assert.ok(texts.includes('lchild'), '空槽下面要写字段名');
  const link = findTag(view.element, (node) => String(node.attributes?.class ?? '') === 'treeviz-slot-link');
  assert.ok(link, '空槽要用短虚线连回结点');
});

/* ---------------- 自定义代码的图：和主菜单/示例库同一套高亮 ---------------- */

test('图的逐步高亮：当前顶点取指针指到的顶点名，当前边取"指针从上一步挪到这一步"，走过的顶点由调用方累积', () => {
  const layer = {
    style: 10,
    props: { directed: true },
    data: {
      nodes: [
        { id: 'v0', label: 'A' },
        { id: 'v1', label: 'B' },
        { id: 'v2', label: 'C' },
      ],
      edges: [
        { from: 'v0', to: 'v1', label: 3 },
        { from: 'v1', to: 'v2', label: 4 },
      ],
    },
    roles: {
      cursor: { name: 'cur', label: 'cur', node: 'v1' },
      moved: [{ name: 'cur', from: 'v0', to: 'v1' }],
    },
  };
  const highlight = graphStepVariables(layer, ['A']);
  assert.equal(highlight.variables.currentNode, 'B', '当前顶点要用顶点名（和主菜单一致），不是内部 id');
  assert.deepEqual(highlight.variables.currentEdge, ['A', 'B'], '指针挪动 = 沿这条边走过去了');
  assert.deepEqual(highlight.variables.visited, ['A'], '走过的顶点由调用方累积后透传');

  /* 这一行没有指针 → 不点亮任何顶点（不编） */
  const quiet = graphStepVariables({ ...layer, roles: {} }, []);
  assert.equal(quiet.variables.currentNode, undefined);
  assert.equal(quiet.variables.currentEdge, undefined);
  assert.deepEqual(quiet.variables.visited, []);

  /* 指针挪到的顶点不在本层（旧顶点已经没了）→ 不画这条边 */
  const stray = graphStepVariables({ ...layer, roles: { cursor: { node: 'zz' }, moved: [{ name: 'cur', from: 'zz', to: 'zz' }] } }, []);
  assert.equal(stray.variables.currentEdge, undefined);
});

test('图的颜色语义：改顶点值的 focusVertex 单独给；写边合成的游标不算"游标到过"（walk 留空）', () => {
  const layer = {
    style: 10,
    props: { directed: true },
    data: {
      nodes: [{ id: 'g0', label: '0', sub: '1' }, { id: 'g1', label: '1', sub: '2' }],
      edges: [{ from: 'g0', to: 'g1' }],
      vertexValues: { name: 'color', labels: ['1', '2'] },
    },
    roles: {
      /* 写边时合成的游标（后端打 fromEdge）：不代表"游标走到过这里" */
      cursor: { name: 'v', label: '0', node: 'g0', fromEdge: true },
      activeEdge: { from: 'g0', to: 'g1' },
      focusVertex: { node: 'g1', name: 'color', value: '2' },
    },
  };
  const { variables } = graphStepVariables(layer, []);
  assert.equal(variables.currentNode, '0', '游标停在起点，橙底');
  assert.deepEqual(variables.currentEdge, ['0', '1'], '这一步写出的边要亮');
  assert.equal(variables.focusVertex, '1', '本步改了 1 号顶点的值');
  assert.equal(variables.focusName, 'color', '要说清改的是哪个数组的值');
  assert.equal(variables.focusValue, '2', '要说出改成了什么值');
  assert.equal(variables.walk, undefined, '写边合成的游标不能算"游标到过"，否则整张图会一路绿');

  /* 真指针停在某个顶点上 → 那才是"游标到过" */
  const real = graphStepVariables({ ...layer, roles: { cursor: { name: 'p', label: 'A', node: 'g1' } } }, []);
  assert.equal(real.variables.walk, '1', '源码里的真指针停在哪儿就算走到哪儿');
  assert.equal(real.variables.focusVertex, undefined);

  /* 指针沿本层一条边挪动 → 到过的也是挪到的那个顶点 */
  const moved = graphStepVariables({ ...layer, roles: { cursor: { node: 'g1', fromEdge: true }, moved: [{ name: 'cur', from: 'g0', to: 'g1' }] } }, []);
  assert.equal(moved.variables.walk, '1');
});
