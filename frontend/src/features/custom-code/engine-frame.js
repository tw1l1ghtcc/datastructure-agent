/**
 * 自定义代码的结构族 → 项目自己的可视化（统一「基本元素」的指向）
 *
 * 背景：以前结构族（链表 style 3 / 树 style 9 / 图 style 10）一律交给 `vendor/plus` 的
 * svg-stage（`avc-*`）渲染，于是同一个"树形结构"在主菜单走 `treeviz`、在自定义代码走另一套，
 * 观感与动效语言都对不上。这里把基本元素按项目已有标准重新指向：
 *
 *   线性（数组 style 1/5/6、顺序栈 style 7）→ 项目数组视图（`.bsviz`，在 engine-program 里归类，不在这里）
 *   线性（链表 style 3）      → treeviz（竖向排布 + next 边）
 *   树形（style 9）           → treeviz
 *   图状（style 10，非树形）  → 项目图预览（bfs-preview）
 *   一步里有多个结构（多个数组 / 数组+栈）→ 仍走 plus 卡片（数组视图一次只画一个，见 engine-program）
 *
 * 适配只读 `step.layers`，不重算算法；"本步新增了什么"靠与上一帧比对得出（新增结点＝落点，
 * 新增边＝本步的边），因为引擎给出的是逐帧快照而不是"当前指针"。
 */

const LIST_STYLE = 3;
const TREE_STYLE = 9;
const GRAPH_STYLE = 10;
/** style 10 也可能是"多路树"（Trie / B 树）：engine-layers 用 props.layout='tree' 标出来 */
const isTreeLayout = layer => layer?.props?.layout === 'tree';

/** 结构层里"完整程度"：结点越多越能代表整棵树/整条链（碎片 dump 只有一两个结点） */
const weightOf = (layer) => (layer?.data?.nodes ?? []).length;

/**
 * 取该步的"主结构层"（树 > 链表 > 图），没有结构层返回 null。
 *
 * 一步里常有好几层：插桩对**每个指针变量各 dump 一遍**，于是 `root`（整棵树）和 `p`（当前子树、
 * 甚至只是个刚 malloc 的半成品）会同时出现。早先一律取第一层，选中哪个全看变量顺序 ——
 * 画面上就是"树忽然只剩一个结点，过两步又长回来"。这里改成：
 *   ① 同类里取**结点最多**的那层（信息最全）；
 *   ② 结点数打平时**优先上一次画的那层**（`preferred`），避免每步换一套结点编号导致"全是新结点"的假动效。
 * 仍然只在同一类里挑（树优先于链表优先于图），语义不变。
 */
export function layerOf(step, preferred = null) {
  const layers = Array.isArray(step?.layers) ? step.layers : [];
  /* 显式标成"这就是整张图"的层优先（邻接表合成的图）：否则它会被同一帧里的一条边链顶掉，
     画面上只剩某一条链 —— 那正是"永远只有一条链"的来源。 */
  const primary = layers.find(layer => layer.props?.primaryGraph);
  if (primary) return primary;
  const pick = (style) => {
    const group = layers.filter(layer => layer.style === style);
    if (!group.length) return null;
    return group
      .map((layer, index) => ({ layer, index, weight: weightOf(layer), sticky: preferred !== null && sameStructure(layer, preferred) }))
      .sort((a, b) => (b.weight - a.weight) || (Number(b.sticky) - Number(a.sticky)) || (a.index - b.index))[0].layer;
  };
  return pick(TREE_STYLE) || pick(LIST_STYLE) || pick(GRAPH_STYLE) || null;
}

/** 同一个结构的判定：层的 id（`tree:<变量名>`）一致 */
function sameStructure(layer, other) {
  const key = layer?.id ?? null;
  return key !== null && key === (other?.id ?? null);
}

/** 基本元素判定：'tree' | 'list' | 'graph' | null */
export function structureKindOf(layer) {
  if (!layer) return null;
  if (layer.style === TREE_STYLE) return 'tree';
  if (layer.style === LIST_STYLE) return 'list';
  if (layer.style === GRAPH_STYLE) return isTreeLayout(layer) ? 'tree' : 'graph';
  return null;
}

/**
 * 一次自定义运行的**主视图**：视口标题、无障碍标签、图例都按它来（PR #81 评审 §1）。
 *
 * 为什么不能看第 0 步：数组里放树/链的写法（`@ds tree:`）前面几步只有数组层，
 * 按第 0 步判会整段误分流到"数组视图"。这里挑**第一个真的画出结构层的步**，
 * 与 window.js 的分支用同一个判定，标题就不会和画面打架。
 * @returns {{kind: 'array'|'tree'|'list'|'graph'|'structure', name: string, layer: object|null}}
 */
export function primaryViewOfRun(run) {
  if (!run || run.structure !== 'structure') return { kind: 'array', name: '数组视图', layer: null };
  let layer = null;
  for (const step of run.steps ?? []) {
    layer = layerOf(step);
    if (layer) break;
  }
  const kind = structureKindOf(layer) ?? 'structure';
  return { kind, name: kind === 'graph' ? '图视图' : '结构视图', layer };
}

const text = value => (value === null || value === undefined ? undefined : String(value));

function emptyFrame() {
  return {
    layout: 'tree', roots: [], nodes: [], edges: [], current: null, incoming: null,
    path: [], onStack: [], visited: new Map(), treeEdges: [], activeEdges: [], returnEdges: [],
    candidates: [], moved: [], changed: [], allocated: [], freedCount: 0, call: null, cleared: [],
    empty: true, emptyText: '运行代码后，这里显示它的结构。',
  };
}

/**
 * 根 → 当前节点的路径（沿父子边；链表就是 head → 当前结点）。
 * 递归类代码里这就是"我现在在第几条链上"，比只点亮一个结点有用得多。
 * 找不到（cursor 不在本层 / 不连通）就返回空数组，不猜。
 */
function pathFromEdges(edges, roots, target) {
  if (!target || !roots.length) return [];
  const children = new Map();
  for (const edge of edges) {
    if (edge.kind !== 'child') continue;
    if (!children.has(edge.from)) children.set(edge.from, []);
    children.get(edge.from).push(edge.to);
  }
  const seen = new Set();
  const walk = (id) => {
    if (id === target) return [id];
    if (seen.has(id)) return null;
    seen.add(id);
    for (const child of children.get(id) ?? []) {
      const rest = walk(child);
      if (rest) return [id, ...rest];
    }
    return null;
  };
  for (const root of roots) {
    const found = walk(String(root));
    if (found) return found;
  }
  return [];
}

/**
 * 把一个结构层折成统一帧（treeviz 用）。
 * 树：left/right 变 child 边；链表：links 变 next 边（label 写 next，方向就是链的方向）。
 *
 * 状态标记（与主菜单的树视图同一套画法，见 visualization.css 的 treeviz-*）：
 *   current   这一行源码里出现的指针此刻指向的结点（引擎给的 roles.cursor）→ 紫底 + 呼吸光环
 *   path      根 → 当前节点的路径（本文件算，沿父子边）→ 蓝框 + 图例「本步路径」
 *   moved     指针从上一步的结点挪到这一步的结点（引擎跨步比对）→ 紫色虚线箭头
 *   changed   结点的值这一步变了（引擎跨步比对）→ 橙圈
 *   allocated 这一步 malloc 出来的结点（运行期 H|A 事件）→ 绿虚圈
 *   incoming / candidates  与上一帧比对得出的"本步新出现的结点"（适配器里补）
 * 没有 `current` 就不点亮任何结点，也不往图例里塞一条画面中不存在的标志。
 */
export function frameFromLayer(layer) {
  if (!layer) return emptyFrame();
  const kind = structureKindOf(layer);
  const rawNodes = layer.data?.nodes ?? [];
  const cursor = layer.roles?.cursor ?? null;
  const cursorNode = cursor && cursor.node !== undefined && cursor.node !== null ? String(cursor.node) : null;
  /* 指针变量 → 它此刻指向的结点（引擎按地址对上，不是猜名字）。结点上方标出"谁指着我"。 */
  const pointerNames = new Map();
  for (const pointer of layer.roles?.pointers ?? []) {
    if (pointer.node === undefined || pointer.node === null) continue;
    const id = String(pointer.node);
    const list = pointerNames.get(id) ?? [];
    const label = text(pointer.label) ?? text(pointer.id);
    if (label && !list.includes(label)) list.push(label);
    pointerNames.set(id, list);
  }
  const tagOf = (id) => {
    const names = pointerNames.get(id) ?? [];
    const lead = cursorNode === id && cursor ? [text(cursor.label)].filter(Boolean) : [];
    const merged = [...lead, ...names.filter(name => !lead.includes(name))];
    if (!merged.length) return undefined;
    /* 一行里指针很多时只列前两个，剩下的用 +n 交代，不把结点上方塞满 */
    if (merged.length <= 2) return merged.join(' ');
    return merged.slice(0, 2).join(' ') + ' +' + (merged.length - 2);
  };
  const nodes = rawNodes.map(node => ({
    id: String(node.id),
    label: text(node.label) ?? text(node.value) ?? String(node.id),
    /* 副标题（treeviz 不画，plus 卡片会用）：char 关键字不可打印时这里给原始码值，
       便于对照 C 代码里的 0 / 224 —— 画面上显示的是 ? */
    sub: text(node.sub) ?? (text(node.label) !== undefined && text(node.value) !== undefined && text(node.value) !== text(node.label) ? text(node.value) : undefined),
    tag: tagOf(String(node.id)),
  }));
  const hasCursor = cursorNode !== null && nodes.some(node => node.id === cursorNode);

  const edges = [];
  if (kind === 'list') {
    for (const link of layer.data?.links ?? []) {
      edges.push({ from: String(link.from), to: String(link.to), kind: 'child', label: 'next' });
    }
  } else {
    for (const node of rawNodes) {
      for (const side of ['left', 'right']) {
        const child = node[side];
        if (child === null || child === undefined) continue;
        edges.push({ from: String(node.id), to: String(child), kind: 'child', side });
      }
    }
  }

  const roots = kind === 'list'
    ? [layer.data?.head ? String(layer.data.head) : (nodes[0] ? nodes[0].id : null)].filter(Boolean)
    : (layer.data?.roots ?? []).map(String).filter(Boolean);

  /* 指针移动：上一步指旧结点、这一步指新结点 → 在两者之间画一条虚线箭头。
     只用引擎跨步比对出来的结果（roles.moved），端点必须都还在本层里。 */
  const ids = new Set(nodes.map(node => node.id));
  const moved = (layer.roles?.moved ?? [])
    .map(move => ({ name: String(move.name ?? ''), from: String(move.from), to: String(move.to) }))
    .filter(move => ids.has(move.from) && ids.has(move.to) && move.from !== move.to);
  for (const move of moved) {
    edges.push({ from: move.from, to: move.to, kind: 'move', label: move.name || undefined });
  }

  const shownCurrent = hasCursor ? cursorNode : null;
  const path = pathFromEdges(edges, roots, shownCurrent);
  const changed = (layer.roles?.changed ?? []).map(String).filter(id => ids.has(id));
  const allocated = (layer.roles?.allocated ?? []).map(String).filter(id => ids.has(id));
  /* 「这一步把 p->lchild / p->rchild 置成 NULL」：结点在哪一侧多了个确定的空槽。
     端点不在本层就不画（对不上就不编）。 */
  const cleared = (layer.roles?.cleared ?? [])
    .map(entry => ({ node: String(entry.node), side: String(entry.side ?? 'left'), field: String(entry.field ?? ''), name: String(entry.name ?? '') }))
    .filter(entry => ids.has(entry.node));

  return {
    ...emptyFrame(),
    roots,
    nodes,
    edges,
    current: shownCurrent,
    path,
    moved,
    changed,
    allocated,
    cleared,
    freedCount: Number(layer.roles?.freedCount) || 0,
    empty: nodes.length === 0,
    emptyText: '还没有画出结构：先让代码落一个结点（或按一次「编译并运行」）。',
  };
}

/** 图状结构：给项目的图预览（bfs-preview）用 */
export function graphFromLayer(layer) {
  const nodes = (layer?.data?.nodes ?? []).map(node => String(node.label ?? node.id));
  const index = new Map((layer?.data?.nodes ?? []).map((node, i) => [String(node.id), nodes[i]]));
  const edges = [];
  for (const edge of layer?.data?.edges ?? []) {
    const from = index.get(String(edge.from));
    const to = index.get(String(edge.to));
    if (from === undefined || to === undefined) continue;
    edges.push(edge.label === undefined || edge.label === null ? [from, to] : [from, to, edge.label]);
  }
  /* 顶点下方的小字：每顶点一个值的同伴数组（三色标记 color[]、距离 dist[] 这类） */
  const badges = {};
  for (const node of layer?.data?.nodes ?? []) {
    if (node.sub === undefined || node.sub === null || node.sub === '') continue;
    badges[String(node.label ?? node.id)] = String(node.sub);
  }
  return { nodes, edges, directed: Boolean(layer?.props?.directed), badges };
}

/**
 * 图预览（bfs-preview）认的那套 variables —— `currentNode` / `currentEdge` / `visited`。
 * 从自定义代码的**运行期事实**翻出来，于是自定义代码的图和主菜单/示例库的图是同一套画法：
 *   当前顶点   ← 这一行源码里出现的指针此刻指向的顶点（roles.cursor）
 *   当前边     ← 指针从上一步的顶点挪到这一步的顶点（roles.moved，就是"沿这条边走过去了"）
 *   走过的顶点 ← 由调用方累积每次的 current，表示"指针到过这里"
 * 对不上就留空，不编。
 *
 * 颜色的含义必须能一句话说清（用户 2026-11-30："为什么节点的颜色表示的意义，说明确"），于是这里
 * 把三种"本步正在动的顶点"分开给，谁都不许混：
 *   currentNode  游标停在这儿（源码这一行的指针指向）
 *   focusVertex  本步**改了这个顶点的值**（判据：顶点下面那串小字来自的数组被写了这一格，`color[u] = 1`）
 *   walk         "游标真的走过去的那一步"：只认源码里的真指针（`cursor.fromEdge` 的合成游标不算），
 *                或者指针沿本层的一条边挪动（moved）。调用方只用它累积"游标到过"，
 *                于是"建图时写了几条边"不会把整张图提前染绿。
 */
export function graphStepVariables(layer, visited = []) {
  const nodes = layer?.data?.nodes ?? [];
  const labelOf = new Map(nodes.map((node) => [String(node.id), String(node.label ?? node.id)]));
  const cursorId = layer?.roles?.cursor?.node;
  const currentNode = cursorId !== undefined && cursorId !== null && labelOf.has(String(cursorId))
    ? labelOf.get(String(cursorId))
    : undefined;
  /* 当前边两种来源：指针挪动（链表/指针式图）或"这一步写的那条边"（邻接矩阵折出来的图） */
  const move = (layer?.roles?.moved ?? [])[0];
  const active = layer?.roles?.activeEdge ?? null;
  const edgeSource = move && labelOf.has(String(move.from)) && labelOf.has(String(move.to))
    ? { from: move.from, to: move.to }
    : active && labelOf.has(String(active.from)) && labelOf.has(String(active.to)) ? active : null;
  const currentEdge = edgeSource ? [labelOf.get(String(edgeSource.from)), labelOf.get(String(edgeSource.to))] : undefined;
  /* 本步改动了哪个顶点的值（顶点下方小字来自的那个数组被写了这一格） */
  const focusRole = layer?.roles?.focusVertex ?? null;
  const focusVertex = focusRole && labelOf.has(String(focusRole.node)) ? labelOf.get(String(focusRole.node)) : undefined;
  /* "游标真的走过去"：合成游标（fromEdge）不算，因为那只是"这一步写了这条边" */
  const walk = move && labelOf.has(String(move.to))
    ? labelOf.get(String(move.to))
    : currentNode !== undefined && !layer?.roles?.cursor?.fromEdge ? currentNode : undefined;
  return {
    variables: {
      ...(currentNode === undefined ? {} : { currentNode }),
      ...(currentEdge === undefined ? {} : { currentEdge }),
      ...(focusVertex === undefined ? {} : { focusVertex, focusName: String(focusRole.name ?? ''), focusValue: String(focusRole.value ?? '') }),
      ...(walk === undefined ? {} : { walk }),
      visited: visited.filter((node) => node !== undefined && node !== null),
    },
  };
}

/**
 * 有状态的适配器：与上一帧比对，给出"本步新增的结点/边"，让步骤切换有可见反馈。
 * 只读 step.layers，不缓存算法状态（唯一记住的是"上一次画的是哪一层"，只为选层稳定，见 layerOf）。
 */
export function createLayerAdapter() {
  let previousNodes = new Set();
  let previousEdges = new Set();
  let previousLayer = null;
  let first = true;

  return function adapt(step) {
    const layer = layerOf(step, previousLayer);
    if (!layer) {
      previousLayer = null;
      return emptyFrame();
    }
    const frame = frameFromLayer(layer);
    previousLayer = layer;
    /* 调用栈位置来自 step（E/X 事件），不是层里的东西：递归类代码"我在第几层" */
    frame.call = step?.call ?? null;
    const edgeKey = edge => edge.from + '->' + edge.to;

    if (first) {
      // 首帧整棵树/整条链一起入场，不额外标"新增"；也不画"指针移动"（还没有"上一步"）
      first = false;
      frame.moved = [];
      frame.edges = frame.edges.filter(edge => edge.kind !== 'move');
    } else {
      const added = frame.nodes.filter(node => !previousNodes.has(node.id)).map(node => node.id);
      frame.incoming = added.length === 1 ? added[0] : null;
      frame.candidates = added.length > 1 ? added : [];
      /* "本步新增的边"只算父子边：指针移动那种虚线箭头本来就是"这一步的事"，不该再被算一次 */
      frame.activeEdges = frame.edges.filter(edge => edge.kind !== 'move' && !previousEdges.has(edgeKey(edge)));
    }

    previousNodes = new Set(frame.nodes.map(node => node.id));
    previousEdges = new Set(frame.edges.filter(edge => edge.kind !== 'move').map(edgeKey));
    return frame;
  };
}

/** 基本元素的中文名（窗口副标题与图例用） */
export function structureKindLabel(kind) {
  return kind === 'tree' ? '树形结构' : kind === 'list' ? '线性结构（链表）' : kind === 'graph' ? '图状结构' : '结构';
}
