/**
 * 001 · 结构视图适配器 —— 把各算法的 step 翻译成"统一帧"
 *
 * 分工（标准见 docs/001-02-树视图统一标准.md）：
 *   · 内核 tree-view.js 只管"怎么画、怎么动"（布局、节点、边、状态、动效）；
 *   · 本文件只管"这一步该画成什么样"：节点、边、当前、路径、已访问、本步强调的边。
 *
 * 帧模型（内核唯一输入）：
 *   {
 *     layout: 'tree' | 'radial',       // 树/森林用 tree，图用 radial
 *     directed: boolean,               // 有向边画箭头
 *     roots: string[],                 // tree 布局的根（可多个：森林、并查集、哈夫曼在建）
 *     nodes: [{ id, label, sub?, badge? }],
 *     edges: [{ from, to, kind, label? }],  // kind: child | thread | extra | graph
 *     current, incoming, path: [], onStack: [],
 *     visited: Map<id, 序号>, treeEdges: [], activeEdges: [], returnEdges: [],
 *     candidates: [], empty: boolean,
 *   }
 *
 * 一个硬约束：适配器只读 variables/event，不重算算法结果，也不改布局参数。
 */

/** 统一下标/键名到节点 id */
const idOf = value => (value === null || value === undefined ? null : String(value));

function frameOf(partial) {
  return {
    layout: 'tree',
    directed: false,
    roots: [],
    nodes: [],
    edges: [],
    current: null,
    incoming: null,
    path: [],
    onStack: [],
    visited: new Map(),
    treeEdges: [],
    activeEdges: [],
    returnEdges: [],
    candidates: [],
    empty: false,
    ...partial,
  };
}

/**
 * 二叉树 left/right → 边。
 * 两端都必须是字符串 id：第五章用 'A'/'B' 这种字符串 id，而二叉排序树/平衡树用的是数字 id，
 * 若 from 保留数字、to 转成字符串，内核按 id 查不到就会把整条边当"指向不存在节点"丢掉（真实踩过）。
 */
function binaryEdges(nodes) {
  const edges = [];
  for (const node of nodes) {
    for (const side of ['left', 'right']) {
      const child = idOf(node[side]);
      if (child !== null) edges.push({ from: idOf(node.id), to: child, kind: 'child', side });
    }
  }
  return edges;
}

function childEdges(nodes) {
  const edges = [];
  for (const node of nodes) {
    for (const child of node.children ?? []) edges.push({ from: idOf(node.id), to: idOf(child), kind: 'child' });
  }
  return edges;
}

function visitedMap(order) {
  return new Map((order ?? []).map((id, index) => [idOf(id), index + 1]));
}

function stackIds(stack) {
  return (stack ?? []).map(frame => idOf(frame.id));
}

/* ------------------------------------------------------------------ 第五章 · 二叉树遍历 */

/** 前序 / 中序 / 后序：同一份 {root,nodes,stack,currentNode,childNode,order} */
export function binaryTraversalFrame(variables, event) {
  const nodes = (variables.nodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  const parent = idOf(variables.currentNode);
  const child = idOf(variables.childNode);
  const active = event === 'descend' && parent && child ? [{ from: parent, to: child }] : [];
  const back = event === 'resume' && parent && child ? [{ from: parent, to: child }] : [];
  return frameOf({
    roots: variables.root === null ? [] : [idOf(variables.root)],
    nodes,
    edges: binaryEdges(variables.nodes ?? []),
    current: parent,
    incoming: event === 'descend' ? child : null,
    onStack: stackIds(variables.stack),
    visited: visitedMap(variables.order),
    activeEdges: active,
    returnEdges: back,
    empty: nodes.length === 0,
  });
}

/** 层序遍历：{root,nodes,queue,levels,order,currentNode}，没有 descend/resume 事件 */
export function levelOrderFrame(variables, event) {
  const nodes = (variables.nodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  const current = idOf(variables.currentNode);
  const queue = variables.queue ?? [];
  // 入队的那一步：currentNode 刚被访问，队列里它后面的节点是"下一步候选"
  const queued = queue.map(entry => idOf(entry.id));
  const active = [];
  if (event === 'enqueue' && current) {
    for (const node of variables.nodes ?? []) {
      for (const side of ['left', 'right']) {
        if (idOf(node[side]) && queued.includes(idOf(node[side])) && idOf(node.id) === current) {
          active.push({ from: current, to: idOf(node[side]) });
        }
      }
    }
  }
  return frameOf({
    roots: variables.root === null ? [] : [idOf(variables.root)],
    nodes,
    edges: binaryEdges(variables.nodes ?? []),
    current,
    onStack: queue.map(entry => idOf(entry.id)),
    visited: visitedMap(variables.order),
    activeEdges: active,
    empty: nodes.length === 0,
  });
}

/** 二叉树重建：{root,nodes,currentNode,stack,edge}，节点逐步创建，edge 是本步新增链接 */
export function reconstructionFrame(variables) {
  const nodes = (variables.nodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  const edge = variables.edge;
  const active = edge && idOf(edge.from) && idOf(edge.to) ? [{ from: idOf(edge.from), to: idOf(edge.to) }] : [];
  return {
    ...frameOf({
      roots: variables.root === null || variables.root === undefined ? [] : [idOf(variables.root)],
      nodes,
      edges: binaryEdges(variables.nodes ?? []),
      current: idOf(variables.currentNode),
      onStack: stackIds(variables.stack),
      activeEdges: active,
      empty: nodes.length === 0,
    }),
    edgeLabels: active,
  };
}

/** 二叉树线索化：孩子指针与线索指针分开画，线索用虚线 */
export function threadedFrame(variables, event) {
  const rawNodes = variables.nodes ?? [];
  const nodes = rawNodes.map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  const edges = [];
  for (const node of rawNodes) {
    if (idOf(node.left)) {
      edges.push({
        from: idOf(node.id),
        to: idOf(node.left),
        kind: node.leftThread ? 'thread' : 'child',
        side: 'left',
        label: node.leftThread ? '前驱' : undefined,
      });
    }
    if (idOf(node.right)) {
      edges.push({
        from: idOf(node.id),
        to: idOf(node.right),
        kind: node.rightThread ? 'thread' : 'child',
        side: 'right',
        label: node.rightThread ? '后继' : undefined,
      });
    }
  }
  const edge = variables.edge;
  const active = edge && idOf(edge.from) && idOf(edge.to) ? [{ from: idOf(edge.from), to: idOf(edge.to) }] : [];
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [idOf(variables.root)],
    nodes,
    edges,
    current: idOf(variables.currentNode),
    path: variables.previous ? [idOf(variables.previous), idOf(variables.currentNode)].filter(Boolean) : [],
    visited: visitedMap(variables.order),
    activeEdges: event === 'thread' || active.length ? active : [],
    empty: nodes.length === 0,
  });
}

/* --------------------------------------------- 第五章 · 树与森林（多叉） */

/** 树与森林遍历：{nodes(children),roots,currentNode,stack,childNode,order} */
export function forestTraversalFrame(variables, event) {
  const nodes = (variables.nodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  const parent = idOf(variables.currentNode);
  const child = idOf(variables.childNode);
  return frameOf({
    roots: (variables.roots ?? []).map(idOf),
    nodes,
    edges: childEdges(variables.nodes ?? []),
    current: parent,
    incoming: event === 'descend' ? child : null,
    onStack: stackIds(variables.stack),
    visited: visitedMap(variables.order),
    activeEdges: event === 'descend' && parent && child ? [{ from: parent, to: child }] : [],
    returnEdges: event === 'resume' && parent && child ? [{ from: parent, to: child }] : [],
    empty: nodes.length === 0,
  });
}

/**
 * 树与森林转换：同时有森林视图与左孩子右兄弟的二叉树视图。
 * 按 mode 决定画哪一侧（另一侧在状态文本里说明），避免一张画面里两棵树互相干扰。
 */
export function conversionFrame(variables) {
  const edge = variables.edge;
  const active = edge && idOf(edge.from) && idOf(edge.to) ? [{ from: idOf(edge.from), to: idOf(edge.to) }] : [];
  if (variables.mode === 'to-forest') {
    const nodes = (variables.forestNodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
    return frameOf({
      roots: (variables.roots ?? []).map(idOf),
      nodes,
      edges: childEdges(variables.forestNodes ?? []),
      current: idOf(variables.currentNode),
      activeEdges: active,
      empty: nodes.length === 0,
    });
  }
  const nodes = (variables.binaryNodes ?? []).map(node => ({ id: idOf(node.id), label: idOf(node.id) }));
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [idOf(variables.root)],
    nodes,
    edges: binaryEdges(variables.binaryNodes ?? []).map(line => ({ ...line, label: line.side === 'left' ? '长子' : '兄弟' })),
    current: idOf(variables.currentNode),
    activeEdges: active,
    empty: nodes.length === 0,
  });
}

/** 哈夫曼编码：nodes 以 #下标 标识，码字写进 badge，候选/选中高亮 */
export function huffmanFrame(variables) {
  const rawNodes = variables.nodes ?? [];
  const codes = new Map((variables.codes ?? []).map(code => [idOf(code.id), code.code]));
  const nodes = rawNodes.map(node => ({
    id: '#' + node.index,
    label: node.id ?? String(node.weight),
    sub: node.id === null || node.id === undefined ? String(node.weight) : 'w=' + node.weight,
    badge: codes.get(idOf(node.id)) ?? null,
  }));
  const edges = [];
  for (const node of rawNodes) {
    for (const side of ['left', 'right']) {
      const child = node[side];
      if (child === null || child === undefined) continue;
      edges.push({ from: '#' + node.index, to: '#' + child, kind: 'child', label: side === 'left' ? '0' : '1' });
    }
  }
  const roots = rawNodes.filter(node => {
    const parentOf = rawNodes.find(other => other.left === node.index || other.right === node.index);
    return !parentOf;
  });
  const candidates = (variables.candidates ?? []).map(index => '#' + index);
  const selected = (variables.selected ?? []).map(index => '#' + index);
  return frameOf({
    roots: roots.map(node => '#' + node.index),
    nodes,
    edges,
    current: variables.currentNode === null || variables.currentNode === undefined ? null : '#' + variables.currentNode,
    candidates: [...new Set([...candidates, ...selected])],
    activeEdges: selected.length === 2 ? [{ from: selected[0], to: selected[1], kind: 'extra' }] : [],
    empty: nodes.length === 0,
  });
}

/** 二叉排序树：{nodes,root,currentNode,path,operation,lastResult,inorder} */
export function bstFrame(variables) {
  const nodes = (variables.nodes ?? []).map(node => ({
    id: idOf(node.id),
    label: String(node.key),
  }));
  const path = (variables.path ?? []).map(idOf);
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [idOf(variables.root)],
    nodes,
    edges: binaryEdges(variables.nodes ?? []),
    current: idOf(variables.currentNode),
    path,
    visited: visitedMap(variables.inorder),
    empty: nodes.length === 0,
  });
}

/* ------------------------------------------------- 第八章 · 最佳归并树 */

/**
 * 最佳归并树（Huffman 式，第八章）：把若干有序段两两合并成一棵树，带权路径长度即总代价。
 * variables: { nodes:[{id,weight,left,right,inputIndex}], candidates:[id], selected:[id,id], parent?, cost }
 *   · 候选队列（还没被合并的段）→ 虚线圆，表示"待选"
 *   · 本步取出的两段（selected）→ 也算"本步相关"，用同一种虚线标出来
 *   · 刚合并出的父节点（parent）→ 当前节点；它到两个孩子的边是本步新增的链接
 */
export function mergeTreeFrame(variables) {
  const rawNodes = variables.nodes ?? [];
  const nodes = rawNodes.map(node => ({
    id: String(node.id),
    label: String(node.weight),
    sub: node.inputIndex === null || node.inputIndex === undefined ? '合并' : '段 ' + (node.inputIndex + 1),
  }));
  const edges = [];
  for (const node of rawNodes) {
    for (const side of ['left', 'right']) {
      const child = node[side];
      if (child === null || child === undefined) continue;
      edges.push({ from: String(node.id), to: String(child), kind: 'child' });
    }
  }
  const hasParent = new Set(edges.map(edge => edge.to));
  const roots = rawNodes.filter(node => !hasParent.has(String(node.id))).map(node => String(node.id));
  const selected = (variables.selected ?? []).map(idOf);
  const parent = variables.parent === null || variables.parent === undefined ? null : idOf(variables.parent);
  return frameOf({
    roots,
    nodes,
    edges,
    current: parent,
    candidates: [...new Set([...(variables.candidates ?? []).map(idOf), ...selected])],
    activeEdges: parent ? selected.map(id => ({ from: parent, to: id })) : [],
    empty: nodes.length === 0,
  });
}
/* ---------------------------------------------------------------- 并查集 */

/**
 * 并查集：父指针就是一棵森林。
 * 根＝父节点指向自己的元素；边的方向是"元素 → 父节点"，所以布局要按 parent → child 建。
 */
export function unionFindFrame(variables, event) {
  const parent = variables.parent ?? {};
  const ids = Object.keys(parent);
  if (!ids.length) return frameOf({ empty: true });
  const children = new Map(ids.map(id => [id, []]));
  const roots = [];
  for (const id of ids) {
    const up = idOf(parent[id]);
    if (up === null || up === id || !children.has(up)) roots.push(id);
    else children.get(up).push(id);
  }
  const nodes = ids.map(id => ({
    id,
    label: id,
    sub: 'r' + (variables.rank?.[id] ?? 0),
  }));
  const edges = [];
  for (const [up, kids] of children) for (const kid of kids) edges.push({ from: up, to: kid, kind: 'child' });
  // currentOp 是元组 [type, x, y]（见 union-find.js 的 const [type, x, y] = op），不是对象
  const op = variables.currentOp ?? null;
  const opParts = Array.isArray(op) ? op : [op?.type, op?.x, op?.y];
  const findPath = (variables.findPath ?? []).map(idOf);
  const involved = [idOf(opParts[1]), idOf(opParts[2])].filter(Boolean);
  // 查找路径上的边逐步流动：并查集的方向是「元素 → 父节点」，所以按 findPath 相邻对给
  const activeEdges = [];
  for (let index = 0; index + 1 < findPath.length; index += 1) {
    activeEdges.push({ from: findPath[index], to: findPath[index + 1] });
  }
  return frameOf({
    roots,
    nodes,
    edges,
    current: involved[0] ?? findPath[0] ?? null,
    path: findPath,
    candidates: involved,
    visited: new Map(),
    activeEdges,
    empty: false,
  });
}

/* ------------------------------------------------- 第七章 · 多路查找树（B 树 / B+ 树） */

/**
 * B 树 / B+ 树：一个节点装多个关键字，所以画成"多行矩形"而不是圆圈
 * （把 "10 20 30" 塞进半径 19 的圆里既看不清也不像 B 树）。
 * 节点 id 与孩子都是数字 id；B+ 树的叶链用 next 画成虚线"叶链"边。
 */
export function multiwayTreeFrame(variables) {
  const rawNodes = variables.nodes ?? [];
  const nodes = rawNodes.map(node => ({
    id: String(node.id),
    lines: node.keys.length ? node.keys.map(String) : ['∅'],
    tag: node.leaf ? '叶' : null,
  }));
  const edges = [];
  for (const node of rawNodes) {
    for (const child of node.children ?? []) {
      if (child === null || child === undefined) continue;
      edges.push({ from: String(node.id), to: String(child), kind: 'child' });
    }
    if (node.next !== null && node.next !== undefined) {
      edges.push({ from: String(node.id), to: String(node.next), kind: 'extra', label: '叶链' });
    }
  }
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [String(variables.root)],
    nodes,
    edges,
    current: variables.currentNode === null || variables.currentNode === undefined ? null : String(variables.currentNode),
    path: (variables.path ?? []).map(String),
    empty: nodes.length === 0,
  });
}

/* ------------------------------------------------- 第七章 · 平衡树（AVL / 红黑树） */

/** AVL：节点用键标识，左/右孩子也是键；角标位置展示平衡因子 */
export function avlFrame(variables) {
  const rawNodes = variables.nodes ?? [];
  const nodes = rawNodes.map(node => ({
    id: String(node.key),
    label: String(node.key),
    sub: 'bf ' + (node.bf > 0 ? '+' : '') + node.bf,
  }));
  const edges = [];
  for (const node of rawNodes) {
    for (const side of ['left', 'right']) {
      if (node[side] === null || node[side] === undefined) continue;
      edges.push({ from: String(node.key), to: String(node[side]), kind: 'child', side });
    }
  }
  const current = variables.unbalancedAt ?? variables.path?.at(-1) ?? variables.key ?? null;
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [String(variables.root)],
    nodes,
    edges,
    current: current === null ? null : String(current),
    path: (variables.path ?? []).map(String),
    empty: nodes.length === 0,
  });
}

/** 红黑树：节点用键标识；红节点用红底，黑节点用深色描边 */
export function redBlackFrame(variables) {
  const rawNodes = variables.nodes ?? [];
  const nodes = rawNodes.map(node => ({
    id: String(node.key),
    label: String(node.key),
    tone: node.color === 'R' ? 'red' : 'black',
  }));
  const edges = [];
  for (const node of rawNodes) {
    for (const side of ['left', 'right']) {
      if (node[side] === null || node[side] === undefined) continue;
      edges.push({ from: String(node.key), to: String(node[side]), kind: 'child', side });
    }
  }
  const current = variables.z ?? variables.path?.at(-1) ?? variables.key ?? null;
  return frameOf({
    roots: variables.root === null || variables.root === undefined ? [] : [String(variables.root)],
    nodes,
    edges,
    current: current === null ? null : String(current),
    path: (variables.path ?? []).map(String),
    empty: nodes.length === 0,
  });
}