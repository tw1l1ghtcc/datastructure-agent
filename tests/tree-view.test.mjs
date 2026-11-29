import test from 'node:test';
import assert from 'node:assert/strict';
import { createStructureView, layoutTree, nodeGeometry, usesTreeView, structureAdapterFor, standardAlgorithms } from '../frontend/src/features/visualization/tree-view.js';
import {
  binaryTraversalFrame, levelOrderFrame, reconstructionFrame, threadedFrame,
  conversionFrame, forestTraversalFrame, huffmanFrame, bstFrame,
  unionFindFrame, multiwayTreeFrame, avlFrame, redBlackFrame, mergeTreeFrame,
} from '../frontend/src/features/visualization/structure-adapters.js';
import { gAlgorithm } from '../frontend/src/features/workbench/g-algorithms.js';
import { dataAlgorithm } from '../frontend/src/features/workbench/data-algorithms.js';
import { generateBinaryTreeInorderSteps, DEFAULT_INPUT } from '../shared/algorithms/final/g/binary-tree-inorder.js';

/**
 * 001 · 结构视图内核与适配器（frontend/src/features/visualization/tree-view.js + structure-adapters.js）
 *
 * 验收目标：
 *   1. 布局按 04/06 的 canvas 后端那套规矩（叶子顺序占位、父取孩子中点、深度即层号）；
 *   2. 每个族只靠"帧适配器"接入，帧里的状态语义（当前/路径/已访问/本步进入/本步的边）正确；
 *   3. 内核对帧的消费稳定：整帧重画、角标只在"本步新访问"时补动效、换 run 不残留。
 * 不验证动画时序（那是 CSS 的事），但验证动效挂点存在。
 */

// 与 tests/sorting-highlights.test.mjs 同款最小 DOM：够画一帧即可，不引依赖。
function withDom(run) {
  const previousDocument = globalThis.document;
  const makeNode = (tagName) => {
    const node = {
      tagName,
      attributes: {},
      dataset: {},
      classes: new Set(),
      children: [],
      textContent: '',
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
    // 适配器/内核的 DOM 面板用 className 设类名，SVG 用 class 属性；两者都落到同一个集合
    Object.defineProperty(node, 'className', {
      set(value) { for (const token of String(value).split(/\s+/)) if (token) node.classes.add(token); },
      get() { return [...node.classes].join(' '); },
    });
    return node;
  };
  globalThis.document = {
    createElement: tagName => makeNode(tagName),
    createElementNS: (_namespace, tagName) => makeNode(tagName),
  };
  try {
    return run();
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
  return node;
}

const nodesOf = (root) => {
  const found = new Map();
  walk(root, node => {
    if (node.attributes?.['data-node-id'] !== undefined) found.set(node.attributes['data-node-id'], node);
  });
  return found;
};
const edgesOf = (root) => {
  const lines = [];
  walk(root, node => { if (node.tagName === 'line') lines.push(node); });
  return lines;
};
const textsOf = (root) => {
  const texts = [];
  walk(root, node => { if (node.tagName === 'text') texts.push(node.textContent); });
  return texts;
};

/* ---------------------------------------------------------------- 布局 */

test('布局照 06 的 canvas 后端：叶子顺序占位、父取孩子中点、深度即层号', () => {
  const nodes = [
    { id: 'A', children: ['B', 'C'] },
    { id: 'B', children: ['D'] },
    { id: 'C', children: [] },
    { id: 'D', children: [] },
  ];
  const { positions, width, height, depthMax } = layoutTree(nodes, ['A']);
  const at = id => positions.get(id);

  assert.equal(depthMax, 2);
  assert.deepEqual([at('A').depth, at('B').depth, at('C').depth, at('D').depth], [0, 1, 1, 2]);
  assert.ok(at('A').y < at('B').y && at('B').y < at('D').y, '越深的节点越靠下');
  // 叶子是 D 和 C；B 只有一个孩子，所以 B 与 D 同列
  assert.equal(Math.round(at('B').x), Math.round(at('D').x));
  assert.ok(at('B').x < at('A').x && at('A').x < at('C').x, '父在左孩子与右孩子之间');
  assert.equal(Math.round(at('A').x), Math.round((at('B').x + at('C').x) / 2));
  for (const position of positions.values()) {
    assert.ok(position.x > 0 && position.x < width && position.y > 0 && position.y < height, '节点落在画布内');
  }
});

test('森林：多个根各自成树，互不重叠', () => {
  const nodes = [
    { id: 'A', children: ['B'] }, { id: 'B', children: [] },
    { id: 'D', children: [] },
  ];
  const { positions } = layoutTree(nodes, ['A', 'D']);
  assert.ok(positions.get('A').x !== positions.get('D').x, '两棵树的根不重叠');
  assert.equal(Math.round(positions.get('A').x), Math.round(positions.get('B').x), '单孩子与父同列');
});

test('空结构给得出空布局，而不是抛错或画出假节点', () => {
  const { positions, width, height, depthMax } = layoutTree([], []);
  assert.equal(positions.size, 0);
  assert.equal(depthMax, 0);
  assert.ok(width > 0 && height > 0);
});

test('多关键字节点用矩形（B 树/B+ 树），普通节点用圆', () => {
  const stacked = nodeGeometry({ id: '1', lines: ['10', '20', '30'] });
  const wide = nodeGeometry({ id: '2', lines: ['1234567890'] });
  const circle = nodeGeometry({ id: 'A', label: 'A' });
  assert.equal(stacked.shape, 'rect');
  assert.ok(stacked.height > stacked.width, '三个键竖排，高度大于宽度');
  assert.ok(wide.width > stacked.width, '长键把矩形撑宽');
  assert.equal(circle.shape, 'circle');
  assert.equal(circle.radius, 19);
});

/* ---------------------------------------------------------------- 注册表 */

test('标准注册表是唯一入口：在册项与范围一致，第六章图与哈希不得在册', () => {
  const inScope = [
    // 第五章
    'binary-tree-preorder', 'binary-tree-inorder', 'binary-tree-postorder', 'binary-tree-level-order',
    'binary-tree-reconstruction', 'threaded-binary-tree', 'tree-forest-conversion', 'tree-forest-traversal',
    'huffman-coding', 'binary-search-tree',
    // 并查集
    'union-find',
    // 第七章树相关
    'b-tree', 'b-plus-tree', 'avl-tree', 'red-black-tree',
    // 第八章与树相关（Huffman 式归并树）
    'optimal-merge-tree',
    // 002 示例库 C 包新案例（多路查找树 / 多路归并的选择树）
    'two-three-tree', 'loser-tree',
    // 002 示例库 G 包新案例（二叉树镜像 / 二叉堆）
    'binary-tree-mirror', 'binary-heap',
  ];
  for (const id of inScope) assert.equal(usesTreeView(id), true, id + ' 应在册');
  assert.equal(standardAlgorithms().length, inScope.length, '在册数量必须与批次范围一致');

  // 第六章图算法未纳入；第七章哈希不是树；第八章其余项的数据是数组/缓冲区，不是树
  for (const id of ['bfs', 'dfs', 'prim', 'kruskal', 'dijkstra', 'floyd', 'topological-sort',
    'hash-linear-probing', 'hash-quadratic-probing', 'hash-double-hashing', 'hash-chaining',
    'multiway-merge', 'replacement-selection', 'heap-sort', 'merge-sort', 'cocktail-sort', 'tournament-sort']) {
    assert.equal(usesTreeView(id), false, id + ' 不应在册');
  }
  // 在册条目必须是真实算法（拼错 id 会"看着统一了、其实没渲染"）
  for (const id of inScope) {
    if (id === 'union-find') continue;
    assert.ok(gAlgorithm(id) || dataAlgorithm(id), id + ' 必须是真实算法');
  }
});

/* ---------------------------------------------------------------- 各族的帧语义 */

test('前序/中序/后序：访问步的角标＝访问序号，下降/回退各自的边分得清', () => {
  const { steps, result } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
  const visitSteps = steps.filter(step => step.event === 'visit');
  assert.deepEqual(visitSteps.map(step => step.variables.order.at(-1)), result);

  const last = visitSteps.at(-1);
  const frame = binaryTraversalFrame(last.variables, last.event);
  assert.equal(frame.visited.get('C'), 4, '最后一个访问节点角标＝4');
  assert.equal(frame.current, 'C');

  const descend = steps.find(step => step.event === 'descend' && step.variables.currentNode === 'A');
  const down = binaryTraversalFrame(descend.variables, descend.event);
  assert.deepEqual(down.activeEdges, [{ from: 'A', to: 'B' }]);
  assert.equal(down.incoming, 'B', '落点标成"本步进入"');

  const resume = steps.find(step => step.event === 'resume' && step.variables.currentNode === 'A');
  const up = binaryTraversalFrame(resume.variables, resume.event);
  assert.deepEqual(up.returnEdges, [{ from: 'A', to: 'B' }]);
  assert.deepEqual(up.activeEdges, [], '回退步不该同时有"进入"边');
});

test('层序遍历：队列成员算"在队列中"，访问顺序照样给角标', () => {
  const { steps } = (globalThis.__levelOrderSteps ?? null) ? { steps: globalThis.__levelOrderSteps } : { steps: [] };
  void steps;
  // 直接用一条真实帧：入队 A 之后一层
  const variables = {
    root: 'A',
    nodes: [
      { id: 'A', left: 'B', right: 'C' }, { id: 'B', left: null, right: null }, { id: 'C', left: null, right: null },
    ],
    currentNode: 'A',
    queue: [{ id: 'B', level: 2 }, { id: 'C', level: 2 }],
    levels: [['A'], ['B', 'C']],
    order: ['A'],
  };
  const frame = levelOrderFrame(variables, 'dequeue');
  assert.deepEqual(frame.onStack, ['B', 'C'], '队列成员');
  assert.equal(frame.visited.get('A'), 1);
  assert.equal(frame.current, 'A');
});

test('线索化：线索边标成 thread（虚线），孩子边保持 child', () => {
  const nodes = [
    { id: 'A', left: 'B', right: 'C' },
    { id: 'B', left: null, right: 'A', rightThread: true },
    { id: 'C', left: 'A', leftThread: true, right: null },
  ];
  const frame = threadedFrame({ root: 'A', nodes, currentNode: 'B', previous: 'A', order: ['B'] }, 'thread');
  const threads = frame.edges.filter(edge => edge.kind === 'thread');
  const children = frame.edges.filter(edge => edge.kind === 'child');
  assert.equal(threads.length, 2, '两条线索');
  assert.equal(children.length, 2, '两条真实孩子指针');
  assert.deepEqual(frame.path, ['A', 'B'], '上一个访问节点 → 当前节点');
});

test('树与森林转换：按方向切换画哪一侧（forest ↔ 左孩子右兄弟）', () => {
  const variables = {
    mode: 'to-forest',
    roots: ['A', 'D'],
    forestNodes: [{ id: 'A', children: ['B'] }, { id: 'B', children: [] }, { id: 'D', children: [] }],
    binaryNodes: [{ id: 'A', left: 'B', right: 'D' }, { id: 'B', left: null, right: null }, { id: 'D', left: null, right: null }],
    root: 'A',
    currentNode: 'A',
  };
  const forest = conversionFrame(variables);
  assert.deepEqual(forest.roots, ['A', 'D']);
  assert.equal(forest.nodes.length, 3);

  const binary = conversionFrame({ ...variables, mode: 'to-binary' });
  assert.deepEqual(binary.roots, ['A']);
  assert.ok(binary.edges.every(edge => edge.label === '长子' || edge.label === '兄弟'), '二叉树视图标出左孩子/右兄弟语义');
});

test('哈夫曼：节点用 #下标 标识，权重做小字，码字做角标', () => {
  const variables = {
    nodes: [
      { index: 0, id: 'a', weight: 2, left: null, right: null },
      { index: 1, id: 'b', weight: 3, left: null, right: null },
      { index: 2, id: null, weight: 5, left: 0, right: 1 },
    ],
    root: 2, currentNode: 2,
    candidates: [0, 1], selected: [0, 1],
    codes: [{ id: 'a', weight: 2, code: '0' }, { id: 'b', weight: 3, code: '1' }],
  };
  const frame = huffmanFrame(variables);
  assert.deepEqual(frame.nodes.map(node => node.id), ['#0', '#1', '#2']);
  assert.deepEqual(frame.roots, ['#2'], '内部节点是根');
  assert.equal(frame.nodes.find(node => node.id === '#0').badge, '0', '码字写进角标');
  assert.equal(frame.current, '#2');
  assert.deepEqual(frame.edges.map(edge => edge.to), ['#0', '#1']);
});

test('二叉排序树：键做标签，比较路径进 path，数字 id 的边不能丢', () => {
  const variables = {
    root: 0,
    nodes: [
      { id: 0, key: 7, left: 1, right: 2 },
      { id: 1, key: 3, left: null, right: 3 },
      { id: 2, key: 9, left: null, right: null },
      { id: 3, key: 5, left: null, right: null },
    ],
    currentNode: 3,
    path: [0, 1, 3],
    operation: { type: 'search', key: 5 },
    lastResult: { status: 'found' },
    inorder: [3, 5, 7, 9],
  };
  const frame = bstFrame(variables);
  assert.deepEqual(frame.nodes.map(node => node.label), ['7', '3', '9', '5']);
  assert.deepEqual(frame.path, ['0', '1', '3']);
  assert.equal(frame.current, '3');
  // BST 用数字 id：边的两端必须都归一化成字符串，否则内核按 id 查不到、会把整条边当"指向不存在节点"丢掉
  assert.deepEqual(frame.edges.map(edge => `${edge.from}->${edge.to}`), ['0->1', '0->2', '1->3']);
});

test('内核：数字 id 的树也要把父子连线画出来（BST 曾经一条边都没有）', () => {
  withDom(() => {
    const view = createStructureView({ title: 'BST', adapter: step => bstFrame(step.variables) });
    view.showStep({
      event: 'compare',
      variables: {
        root: 0,
        nodes: [
          { id: 0, key: 5, left: 1, right: null },
          { id: 1, key: 3, left: null, right: null },
        ],
        currentNode: 0,
        path: [0, 1],
        operation: { type: 'search', key: 7 },
        lastResult: null,
        inorder: null,
      },
    });
    assert.equal(nodesOf(view.element).size, 2);
    assert.equal(edgesOf(view.element).length, 1, '父 5 与左孩子 3 之间必须有连线');
  });
});

test('并查集：父指针画成森林，根是"父指向自己"的元素', () => {
  const variables = {
    parent: { A: 'A', B: 'A', C: 'C', D: 'C' },
    rank: { A: 1, B: 0, C: 1, D: 0 },
    setCount: 2,
    currentOp: ['union', 'A', 'C'],
    findPath: ['B', 'A'],
  };
  const frame = unionFindFrame(variables, 'find-root');
  assert.deepEqual(frame.roots.sort(), ['A', 'C'], '两个根');
  assert.deepEqual(frame.edges.map(edge => `${edge.from}->${edge.to}`).sort(), ['A->B', 'C->D']);
  assert.deepEqual(frame.path, ['B', 'A'], '查找路径');
  assert.deepEqual(frame.candidates, ['A', 'C'], 'union 两端');
  assert.deepEqual(frame.activeEdges, [{ from: 'B', to: 'A' }], '路径上的边流动');
});

test('B 树 / B+ 树：多关键字进 lines，叶链走 extra 边', () => {
  const variables = {
    root: 0,
    nodes: [
      { id: 0, keys: [10], children: [1, 2], leaf: false, next: null },
      { id: 1, keys: [5, 6], children: [], leaf: true, next: 2 },
      { id: 2, keys: [20], children: [], leaf: true, next: null },
    ],
    currentNode: 0,
    path: [0],
  };
  const frame = multiwayTreeFrame(variables);
  assert.deepEqual(frame.nodes.find(node => node.id === '1').lines, ['5', '6']);
  assert.equal(frame.nodes.find(node => node.id === '1').tag, '叶');
  assert.deepEqual(frame.edges.filter(edge => edge.kind === 'extra').map(edge => `${edge.from}->${edge.to}`), ['1->2'], '叶链');
});

test('AVL 与红黑树：键做标识，平衡因子/颜色带出来', () => {
  const avl = avlFrame({
    root: 20,
    nodes: [
      { key: 20, left: 10, right: 30, height: 2, bf: 0 },
      { key: 10, left: null, right: null, height: 1, bf: 0 },
      { key: 30, left: null, right: null, height: 1, bf: 0 },
    ],
    path: [20, 10],
    unbalancedAt: 20,
  });
  assert.deepEqual(avl.nodes.map(node => node.id), ['20', '10', '30']);
  assert.equal(avl.nodes[0].sub, 'bf 0');
  assert.equal(avl.current, '20', '旋转时强调失衡节点');

  const rb = redBlackFrame({
    root: 20,
    nodes: [
      { key: 20, color: 'B', left: 10, right: 30, parent: null },
      { key: 10, color: 'R', left: null, right: null, parent: 20 },
      { key: 30, color: 'R', left: null, right: null, parent: 20 },
    ],
    z: 10,
    path: [20, 10],
  });
  assert.equal(rb.nodes.find(node => node.id === '10').tone, 'red');
  assert.equal(rb.nodes.find(node => node.id === '20').tone, 'black');
  assert.equal(rb.current, '10');
});

/* ---------------------------------------------------------------- 内核消费 */

test('内核：角标动效只给"这一步新访问"的节点，停留或回看时不再重弹', () => {
  const { steps, result } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
  const visitSteps = steps.filter(step => step.event === 'visit');

  withDom(() => {
    const view = createStructureView({ title: '中序', adapter: step => binaryTraversalFrame(step.variables, step.event) });
    const badgeOf = id => {
      let badge = null;
      walk(nodesOf(view.element).get(id), node => { if (node.classList?.has('treeviz-badge') && !badge) badge = node; });
      assert.ok(badge, id + ' 有访问角标');
      return badge;
    };

    view.showStep(visitSteps[0]);
    assert.equal(badgeOf(result[0]).classList.has('is-new'), false, '首帧不弹角标');

    view.showStep(visitSteps[1]);
    assert.equal(badgeOf(result[1]).classList.has('is-new'), true, '本步新访问要弹一次');
    assert.equal(badgeOf(result[0]).classList.has('is-new'), false, '上一步访问过的不重弹');

    view.showStep(visitSteps[1]);
    assert.equal(badgeOf(result[1]).classList.has('is-new'), false, '同一步重复渲染不重弹');
  });
});

test('内核：空结构只留提示，不画节点与边；换 run 不残留旧结构', () => {
  const { steps } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
  withDom(() => {
    const view = createStructureView({ title: '空树', adapter: step => binaryTraversalFrame(step.variables, step.event) });
    const empty = { variables: { root: null, nodes: [], stack: [], currentNode: null, childNode: null, order: [] }, event: 'init' };
    view.showStep(empty);
    assert.equal(nodesOf(view.element).size, 0);
    assert.equal(edgesOf(view.element).length, 0);
    const placeholders = [];
    walk(view.element, node => { if (typeof node.textContent === 'string' && node.textContent) placeholders.push(node.textContent); });
    assert.ok(placeholders.some(text => text.includes('空结构') || text.includes('空树')), '空结构要有明确文案：' + placeholders.join(' | '));

    view.showStep(steps.at(-1));
    assert.equal(nodesOf(view.element).size, 4, '换成真实 run 后画出四个节点');
  });
});

test('内核：并查集森林画出根与父边，且不画成单一棵树', () => {
  withDom(() => {
    const view = createStructureView({ title: '并查集', adapter: step => unionFindFrame(step.variables, step.event) });
    view.showStep({
      event: 'init',
      variables: { parent: { A: 'A', B: 'B', C: 'C' }, rank: { A: 0, B: 0, C: 0 }, setCount: 3, currentOp: null, findPath: null },
    });
    const groups = nodesOf(view.element);
    assert.deepEqual([...groups.keys()].sort(), ['A', 'B', 'C']);
    assert.equal(edgesOf(view.element).length, 0, '三个独立集合没有边');
  });
});

test('图例只在本步真的用到时才补说明：候选虚线、路径蓝框都要有出处', () => {
  const huffmanNode = (index, id, weight, left, right) => ({ index, id, weight, left, right });
  withDom(() => {
    const view = createStructureView({ title: '哈夫曼', adapter: step => huffmanFrame(step.variables, step.event) });
    const legendTexts = () => {
      const texts = [];
      walk(view.element, node => {
        if (node.classList?.has('treeviz-legend-item') && node.textContent) texts.push(node.textContent);
      });
      return texts;
    };

    // 合并步：候选 = 本轮选中的两个叶节点，节点上画虚线，图例必须解释这条虚线
    view.showStep({
      event: 'merge',
      variables: {
        nodes: [huffmanNode(0, 'a', 2, null, null), huffmanNode(1, 'b', 3, null, null), huffmanNode(2, null, 5, 0, 1)],
        root: 2, currentNode: 2, candidates: [0, 1], selected: [0, 1], codes: [],
      },
    });
    const groups = nodesOf(view.element);
    assert.ok(groups.get('#0').classList.has('is-candidate'), '候选节点画成虚线');
    assert.ok(legendTexts().some(text => text.includes('候选')), '图例要说明虚线含义：' + legendTexts().join(' | '));

    // 没有候选的帧（纯树结构）不该凭空多出这条图例
    const plain = createStructureView({ title: '树', adapter: step => binaryTraversalFrame(step.variables, step.event) });
    const { steps } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
    plain.showStep(steps[0]);
    const plainTexts = [];
    walk(plain.element, node => {
      if (node.classList?.has('treeviz-legend-item') && node.textContent) plainTexts.push(node.textContent);
    });
    assert.ok(!plainTexts.some(text => text.includes('候选')), '没有候选的帧不加这条图例');
  });
});

test('图例只列画面里真的出现的标志：没有的标志不许列出', () => {
  const legendOf = (view) => {
    const texts = [];
    walk(view.element, node => {
      if (node.classList?.has('treeviz-legend-item') && node.textContent) texts.push(node.textContent);
    });
    return texts;
  };

  withDom(() => {
    // 红黑树中段：只有当前节点 + 比较路径 + 红/黑配色，没有角标、没有栈、没有落点
    const view = createStructureView({ title: '红黑树', adapter: step => redBlackFrame(step.variables) });
    view.showStep({
      event: 'insert',
      variables: {
        root: 10,
        nodes: [
          { key: 10, color: 'B', left: null, right: 20, parent: null },
          { key: 20, color: 'R', left: null, right: 30, parent: 10 },
          { key: 30, color: 'R', left: null, right: null, parent: 20 },
        ],
        z: 30,
        path: [10, 20, 30],
        phase: 'insert',
        key: 30,
      },
    });
    const texts = legendOf(view);
    assert.ok(texts.some(text => text.includes('当前节点')), '有当前节点');
    assert.ok(texts.some(text => text.includes('本步路径')), '有比较路径');
    assert.ok(texts.some(text => text.includes('红节点')), '有红节点');
    assert.ok(texts.some(text => text.includes('黑节点')), '有黑节点');
    assert.ok(!texts.some(text => text.includes('在栈')), '帧里没有栈/队列，不许列这条');
    assert.ok(!texts.some(text => text.includes('已访问')), '帧里没有角标，不许列"已访问"');
    assert.ok(!texts.some(text => text.includes('本步进入')), '帧里没有落点，不许列这条');

    // 遍历步：有栈成员和角标，这两条才该出现
    const { steps } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
    const traversal = createStructureView({ title: '中序', adapter: step => binaryTraversalFrame(step.variables, step.event) });
    const visitStep = steps.find(step => step.event === 'visit');
    traversal.showStep(visitStep);
    const traversalTexts = legendOf(traversal);
    assert.ok(traversalTexts.some(text => text.includes('在栈')), '有栈成员就要列');
    assert.ok(traversalTexts.some(text => text.includes('已访问')), '有角标就要列');
    assert.ok(!traversalTexts.some(text => text.includes('红节点')), '没有红黑配色就不列');
  });
});

test('最佳归并树（第八章）：权重做标签，候选队列画虚线，合并出的父节点是当前节点', () => {
  const frame = mergeTreeFrame({
    nodes: [
      { id: 0, weight: 2, left: null, right: null, inputIndex: 0 },
      { id: 1, weight: 3, left: null, right: null, inputIndex: 1 },
      { id: 2, weight: 7, left: null, right: null, inputIndex: 2 },
      { id: 3, weight: 5, left: 0, right: 1, inputIndex: null },
    ],
    candidates: [2],
    selected: [0, 1],
    parent: 3,
    cost: 5,
  });
  assert.deepEqual(frame.nodes.map(node => node.label), ['2', '3', '7', '5']);
  assert.equal(frame.nodes.find(node => node.id === '0').sub, '段 1');
  assert.equal(frame.nodes.find(node => node.id === '3').sub, '合并');
  assert.deepEqual(frame.roots.sort(), ['2', '3'], '候选根与合并后的新根都是根');
  assert.equal(frame.current, '3', '刚合并出的父节点');
  assert.deepEqual(frame.activeEdges, [{ from: '3', to: '0' }, { from: '3', to: '1' }], '本步新增的两条链接');
  assert.deepEqual([...frame.candidates].sort(), ['0', '1', '2'], '候选队列 + 本步选中的两段');
});

test('内核：最佳归并树把父子连线画出来（数字 id 的树）', () => {
  withDom(() => {
    const view = createStructureView({ title: '最佳归并树', adapter: step => mergeTreeFrame(step.variables) });
    view.showStep({
      event: 'merge',
      variables: {
        nodes: [
          { id: 0, weight: 2, left: null, right: null, inputIndex: 0 },
          { id: 1, weight: 3, left: null, right: null, inputIndex: 1 },
          { id: 2, weight: 5, left: 0, right: 1, inputIndex: null },
        ],
        candidates: [2], selected: [0, 1], parent: 2, cost: 5,
      },
    });
    assert.equal(nodesOf(view.element).size, 3);
    assert.equal(edgesOf(view.element).length, 2, '父节点与两个孩子的两条连线');
    assert.ok(edgesOf(view.element).every(line => line.classList.has('is-active')), '本步新增的链接要高亮');
  });
});

test('适配器只读 variables：同一份 step 反复渲染结果稳定', () => {
  const { steps } = generateBinaryTreeInorderSteps(DEFAULT_INPUT);
  const step = steps[5];
  const first = binaryTraversalFrame(step.variables, step.event);
  const second = binaryTraversalFrame(step.variables, step.event);
  assert.deepEqual([...first.visited], [...second.visited]);
  assert.deepEqual(first.edges, second.edges);
  assert.equal(structureAdapterFor('binary-tree-inorder')(step, null).nodes.length, first.nodes.length);
});
