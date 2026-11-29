/**
 * engine-layers.js -- 把引擎（base 插桩）的事件**折叠成 plus 的 layers[]**
 *
 * 为什么要这一层：引擎给的是"事件流"（S 行 / V 变量 / L 结点 / NM 语义 / LE 收尾 / N-NE 图），
 * 而 plus 渲染器只吃"每步一层的 layers[]"（`{id,title,style,props,data,roles}`）。
 * 这一步做完，自定义代码就和 54 个示例走**同一套渲染器与动画**，不用改 Step v1 schema。
 *
 * 支持的族（按事件判据，不猜）：
 *   L + LE(shape=list)                 → style 3（结点 + 后继链 + head）
 *   L + NM(left/right) + LE(shape=tree) → style 9（左/右孩子 + roots）
 *   N + NE                              → style 10（图：结点 + 边）
 *   V(name[i])                          → style 1（数组）
 *
 * 不做的事：不发明数据。L 里给的 key 是什么就画什么；没有子结点索引就不画树（宁可只画数组）。
 */

const MAX_NODES = 32;      // 与插桩运行时自己的上限一致（`i < 32`），再小就会出现"孩子被截断"的悬空边
const MAX_EDGES = 48;

/* 数组的"方向语义"：静态识别器（base 的 detect.js）认出这 26 项里的某一个之后，
   把"从哪头进、从哪头出"写进数组层的名字里 —— 只画成一根横轴的话，栈/队列和普通数组长得一模一样。
   只有"确实是一个数组"的结构才有方向语义；链表/树/图不在这张表里。 */
const ARRAY_SEMANTICS = {
  /* view：'stack' 用竖版栈视图（style 7，栈顶在上、top 指针）；
     'queue' 用横版数组 + front/rear 指针（队头出、队尾进）；
     'label' 只加一句方向说明，画法仍是普通数组。 */
  sqstack: { zh: '顺序栈', direction: '只在末尾进出（LIFO），栈顶在末格', view: 'stack' },
  sqqueue: { zh: '循环队列', direction: '队头出、队尾进（FIFO）', view: 'queue' },
  heap: { zh: '堆', direction: '层序存放：父 i ↔ 子 2i / 2i+1', view: 'label' },
  hashtab: { zh: '哈希表', direction: '按 h(k) 定位槽位', view: 'label' },
  mgraph: { zh: '邻接矩阵', direction: '第 i 行是顶点 i 的邻接关系', view: 'label' },
  ufset: { zh: '并查集', direction: 'parent[i] 指向上级', view: 'label' },
};

/** 竖版栈层（style 7）：cells[0] = 栈底，栈顶在最后；top 指针指向栈顶，capacity 记声明容量 */
const stackLayer = (name, values, { capacity, semantic, labelOf = null }) => ({
  id: 'stack:' + name,
  title: name,
  style: 7,
  props: { cellH: 30, cellW: 150, vertical: true },
  data: {
    name: semantic ? `${name} · ${semantic.zh}（${semantic.direction}）` : name,
    cells: values.map((v, i) => ({ value: v, label: labelOf ? labelOf(v) : '#' + i })),
    top: values.length ? values.length - 1 : -1,
    capacity: capacity || values.length || 1,
    bottomLabel: 'bottom（栈底）',
    topLabel: 'top（栈顶）',
    semantic: semantic || undefined,
  },
  roles: values.length ? { focus1: [values.length - 1] } : {},
});

/** 疑似未初始化：只在"没写过 + 没初始化"的格子上作为**展示**兜底（绝不用于裁剪长度） */
const looksGarbage = (v) => !Number.isFinite(v) || Math.abs(v) > 1000000;

/**
 * 数组裁剪：**只按"写入/初始化记录"和长度线索裁，绝不按数值大小裁**。
 *
 * 以前这里按 `|v| > 1e6` 判"未初始化垃圾"并把尾巴切掉，于是合法的大整数
 * （`int a[3] = {1, 2000000, 3000000}`）被当垃圾删成 `[1]`。数值大小不能当判据 ——
 * 现在靠插桩发出的写入标记（W）知道"哪些格子被写过"，以及长度标量（top/n/len…）。
 *
 * @param {number[]} values 采到的值
 * @param {number} shortestLen 同批里最短数组的长度（0/1 表示不用）
 * @param {number} hintLen 长度线索（名字标量 / 写过的最大下标 + 1）；-1 表示没有
 * @returns {{values:number[], trimmedFrom:number|null}}
 */
function trimValues(values, hintLen = -1) {
  let out = Array.isArray(values) ? values.slice() : [];
  let trimmedFrom = null;
  const limit = hintLen >= 0 ? hintLen : Infinity;
  if (Number.isFinite(limit) && out.length > limit) {
    trimmedFrom = out.length;
    out = out.slice(0, Math.max(0, limit));
  }
  return { values: out, trimmedFrom };
}

const arrayLayer = (name, values, focus = null, semantic = null, labels = null) => ({
  id: 'arr:' + name,
  title: name,
  style: 1,
  props: { shape: 0, showGrid: true, showLine: false, showValues: true },
  data: {
    name: semantic ? `${name} · ${semantic.zh}（${semantic.direction}）` : name,
    values: values.map((v) => (v == null ? 0 : v)),
    labels: values.map((v, i) => (labels && labels[i] != null ? labels[i] : String(v == null ? 0 : v))),
    indexBase: 0,
    axis: true,
    unit: '',
    semantic: semantic || undefined,
  },
  roles: focus == null || !values.length ? {} : { focus1: [Math.min(focus, values.length - 1)] },
});

/**
 * char 关键字字段的显示：可打印的按字符显示（65 → 'A'），不可打印的显示成 ?。
 * 类型信息来自插桩（`L` 事件的 'c' 标记，见 avctrace.h 的 __avc_lc）；没有标记就照旧显示数字 ——
 * 不能靠"值在 32..126 之间"猜类型，`int key` 里放 65 的二叉排序树会被错画成 'A'。
 * 不可打印（0、控制字符）通常是 malloc 出来还没赋值的格子，画成 '?' 比画成 0/224 诚实。
 */
function charLabelOf(raw) {
  const code = Number(raw);
  if (!Number.isFinite(code)) return { label: String(raw ?? ''), raw: undefined };
  if (code >= 32 && code <= 126) return { label: String.fromCharCode(code), raw: undefined };
  return { label: '?', raw: String(code) };
}

const listLayer = (name, nodes, head, chars = false) => ({
  id: 'list:' + name,
  title: name,
  style: 3,
  props: { roundShape: false, linkFirst: false, nodeW: 92, nodeH: 44, gap: 46 },
  data: {
    name: `${name}（链）`,
    nodes: nodes.map((node) => {
      const shown = chars ? charLabelOf(node.label) : { label: node.label, raw: undefined };
      return { id: node.id, value: shown.label, sub: shown.raw, addr: node.addr == null ? undefined : node.addr };
    }),
    links: nodes.slice(1).map((node, i) => ({ from: nodes[i].id, to: node.id })),
    head: head || (nodes[0] && nodes[0].id) || null,
    fields: null,
    order: null,
  },
  roles: {},
});

const treeLayer = (name, nodes, rootId, chars = false) => {
  /* 孩子引用必须落在本层结点集合里：截断（>MAX_NODES）留下的悬空引用会让渲染器找空结点，
     所以这里既裁剪也标注 —— 宁可少画，也不画到不存在的地方去。 */
  const ids = new Set(nodes.map((node) => node.id));
  let dropped = 0;
  const clean = (ref) => {
    if (!ref) return undefined;
    if (ids.has(ref)) return ref;
    dropped += 1;
    return undefined;
  };
  const dataNodes = nodes.map((node) => {
    const shown = chars ? charLabelOf(node.label) : { label: node.label, raw: undefined };
    return {
      id: node.id,
      label: shown.label,
      addr: node.addr == null ? undefined : node.addr,
      left: clean(node.left),
      right: clean(node.right),
      value: shown.raw ?? (node.value == null ? undefined : String(node.value)),
    };
  });
  return {
    id: 'tree:' + name,
    title: name,
    style: 9,
    props: { layout: 'canvas', levelGap: 84, siblingGap: 26 },
    data: {
      name: `${name}（树）`,
      nodes: dataNodes,
      roots: rootId && ids.has(rootId) ? [rootId] : [],
      edgeTags: {},
      threads: [],
      extraEdges: null,
      levels: null,
      truncatedChildren: dropped,
    },
    roles: {},
  };
};

/**
 * 树形结构的坐标（0..1）：多路树（Trie 的 children[26]、B 树的 ptr[]）没有 left/right，
 * 走不了 style 9，所以还是 style 10 —— 但**不能再画成圆环**：
 * 一条 `a→p→p→l→e` 的链画成圆环，看着就像"6 个结点随便摆一圈"，跟结构毫无关系。
 *
 * 判据（只看事件给的东西，不猜）：每个结点至多一个父亲、只有一个根、无环 → 是树。
 * 有向边 parent→child 由 walker 的 BFS 给出，方向是可信的。
 */
function treeLayout(nodes, edges) {
  const ids = new Set(nodes.map((n) => n.id));
  const parentOf = new Map();
  const kids = new Map();
  for (const node of nodes) kids.set(node.id, []);
  for (const edge of edges) {
    if (!ids.has(edge.from) || !ids.has(edge.to)) continue;
    if (parentOf.has(edge.to)) return null;            // 一个结点两个父亲 → 不是树
    parentOf.set(edge.to, edge.from);
    kids.get(edge.from).push(edge.to);
  }
  const roots = nodes.filter((n) => !parentOf.has(n.id)).map((n) => n.id);
  if (roots.length !== 1) return null;                  // 多根/全无根 → 不是树
  const depth = new Map();
  const order = [];
  const walk = (id, d, guard) => {
    if (guard > nodes.length + 2) return false;         // 环
    depth.set(id, d);
    order.push(id);
    for (const kid of kids.get(id)) if (!walk(kid, d + 1, guard + 1)) return false;
    return true;
  };
  if (!walk(roots[0], 0, 0)) return null;
  if (order.length !== nodes.length) return null;        // 有结点挂在环/孤岛上

  /* 叶子按 DFS 序排横坐标，父结点取孩子横坐标的中点（线性时间，够用） */
  const xOf = new Map();
  let leaf = 0;
  const place = (id) => {
    const list = kids.get(id);
    if (!list.length) { xOf.set(id, leaf++); return xOf.get(id); }
    const xs = list.map((kid) => place(kid));
    const x = xs.reduce((a, b) => a + b, 0) / xs.length;
    xOf.set(id, x);
    return x;
  };
  place(roots[0]);
  const maxDepth = Math.max(...[...depth.values()]);
  const spread = leaf - 1;                    // 叶子数 - 1：= 0 说明整棵树只是一条链
  const pos = new Map();
  for (const id of order) {
    pos.set(id, {
      /* 只有一条链时横坐标全一样 → 排在中线，别贴在左边缘 */
      x: spread > 0 ? xOf.get(id) / spread : 0.5,
      y: maxDepth ? depth.get(id) / maxDepth : 0,
    });
  }
  return pos;
}

/**
 * 源码里"字符 ↔ 槽位"的基准：`word[i] - 'a'`、`text[i] - 48`（= '0'）这类写法。
 *
 * 这是从用户代码里读出来的算术关系，不是名字表；只有**唯一一个**基准候选时才敢用，
 * 而且数字字面量必须落在可打印字符范围（32..126），避免把 `i - 1` 这种普通算术当成字符偏移。
 */
export function charBaseOf(sourceLines) {
  const text = String((sourceLines || []).join('\n'))
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const found = new Set();
  for (const m of text.matchAll(/-\s*'(.)'/g)) {
    const code = m[1].charCodeAt(0);
    if (code > 0) found.add(code);
  }
  for (const m of text.matchAll(/-\s*(\d{2,3})\b/g)) {
    const code = Number(m[1]);
    if (code >= 32 && code <= 126) found.add(code);
  }
  /* 只有一个基准候选才敢用（多个说明有多种映射，就别猜了） */
  return found.size === 1 ? [...found][0] : null;
}

const graphLayer = (name, nodes, edges, charBase = null) => ({
  id: 'graph:' + name,
  title: name,
  style: 10,
  props: { directed: true, weighted: false, layout: 'circle' },
  data: (() => {
    /* 结点标签优先级（全部来自事件/源码，没有结构名表）：
       ① 有槽位 + 源码能推出字符基准 → 字母（Trie 的 a/p/p/l/e），槽位放 sub；
       ② walker 给的值有信息量（不是全 0/1、不是全都一样）→ 用它当标签（B 树的 key），槽位放 sub；
       ③ 只有槽位 → #槽位；④ 什么都没有 → #下标。 */
    const raw = nodes.map((node) => String(node.label ?? ''));
    const known = raw.filter((l) => l !== '');            // 还没收到 N 的结点标签未知，不算进判据
    const allSame = known.length > 1 && known.every((l) => l === known[0]);
    /* 值全是 0/1 → 它是"是不是结束/是否访问"这类**标记**，当成标签只会让每个结点都长一样，
       所以标成 #下标 + 用 sub 写 END，语义不会丢 */
    const boolish = known.length > 0 && known.every((l) => l === '0' || l === '1');
    const valueLabel = !boolish && !allSame;
    const labelled = nodes.map((node, i) => {
      const slot = Number.isInteger(node.slot) && node.slot >= 0 ? node.slot : null;
      if (slot != null && charBase != null && charBase + slot <= 0x10ffff) {
        return { node, label: String.fromCharCode(charBase + slot), sub: '#' + slot };
      }
      if (valueLabel && raw[i]) return { node, label: raw[i], sub: slot != null ? '#' + slot : undefined };
      if (slot != null) return { node, label: '#' + slot, sub: 'child' };
      if (boolish) return { node, label: '#' + i, sub: raw[i] === '1' ? 'END' : undefined };
      return { node, label: '#' + i, sub: undefined };
    });
    const pos = treeLayout(nodes, edges);
    /* 整棵树只是一条链（叶子只有一个）→ 横着排更像"链"；竖着排圆圈会挨在一起、箭头都看不见 */
    const chain = pos ? new Set([...pos.values()].map((p) => p.x)).size === 1 : false;
    return {
      name,
      nodes: labelled.map(({ node, label, sub }) => ({
        id: node.id,
        label,
        sub,
        badge: null,
        /* 结点地址只给折叠层用（判断"两张卡是不是同一批结点"、"指针指到哪个结点"）；
           渲染器不读它，所以不会出现在画面上 */
        addr: node.addr == null ? undefined : node.addr,
        x: pos && !chain ? pos.get(node.id).x : undefined,
        y: pos && !chain ? pos.get(node.id).y : undefined,
      })),
      /* 树形（walker 的 BFS 父子关系）→ 画箭头；不是树（圆环）→ 保持原来的无向画法 */
      edges: edges.map((edge) => ({ from: edge.from, to: edge.to, state: 'idle', directed: Boolean(pos) })),
      layout: chain ? 'line' : (pos ? 'tree' : 'circle'),
    };
  })(),
  roles: {},
});

/** 事件流 → 结构化模型（可变，按步取快照） */
function emptyModel() {
  /* lineCursors：这一步在执行的那一行里"可以当游标画"的变量名。
     指针动画全靠它 —— "谁在动"必须是代码这一行写过的事实，不能靠名字猜。
     ptrVars：各指针变量这一轮 dump 的链头地址（NULL 记 null），用来把药丸钉到结点上。
     lineIdents / lineText：这一行源码用到的标识符（已剥注释与字符串）。
     结构卡片靠它把"当前节点"钉在**这一行真的在操作的指针**上（见 cursorPointerOf）。 */
  return {
    arrays: new Map(), matrices: new Map(), structures: new Map(), graphs: new Map(), ptrVars: new Map(),
    lineCursors: null, lineIdents: null, lineText: '',
    stepWrites: new Map(),   // 本步写了哪些数组的哪一格（W 事件），给 `@ds tree:` 点当前节点用
    callStack: [],          // E/X 事件维护的调用栈（递归深度就靠它）
    stepAlloc: [],          // 本步 malloc 出来的地址
    stepFree: [],           // 本步 free 掉的地址
  };
}

/** 这一步执行时所在的函数与调用深度（main = 1） */
function callInfoOf(model) {
  const stack = model.callStack || [];
  if (!stack.length) return null;
  const top = stack[stack.length - 1];
  return { depth: stack.length, name: String(top || '?'), stack: stack.slice() };
}

/* 这一行源码用到了哪些标识符（先剥注释与字符串，避免把注释里的词当变量） */
export function identifiersOf(line) {
  const text = String(line || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/"(?:[^"\\]|\\.)*"/g, ' ')
    .replace(/'(?:[^'\\]|\\.)*'/g, ' ');
  const out = new Set();
  for (const m of text.matchAll(/[A-Za-z_]\w*/g)) out.add(m[0]);
  return out;
}

/**
 * 全文里"真的被当下标用过"的标识符：`a[i]`、`b[i+1]`、`q[(front+1)%cap]` 里的 i / i / front / cap…
 *
 * 这是从用户代码里抽出来的**事实**，不是名字表：`int t` 这种"暂存值"永远不会出现在下标里，
 * 于是也不会被误画成游标（否则 `t = a[j];` 会让 t 的药丸漂到"值等于 t 的那一格"上 —— 纯属误导）。
 */
export function indexNamesOf(sourceLines) {
  const names = new Set();
  const text = String((sourceLines || []).join('\n'))
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  for (const m of text.matchAll(/\[\s*([^\]\n]*)\]/g)) {
    for (const id of m[1].matchAll(/[A-Za-z_]\w*/g)) names.add(id[0]);
  }
  return names;
}

/**
 * 这一行里"可以当游标画"的变量名。两条判据都来自代码本身，不是名字表：
 *   ① 全文里被当下标用过（`a[i]` 的 i）→ 出现在本行就算；
 *   ② 本行是 `for` / `while` 头 → 头里的标量都是计数器/边界（`for (j = 0; j < n-1-i; j++)` 的 i、j）。
 * 这样 `sum += a[i]`、`t = a[j]` 里的 sum / t 不会被误画成"漂在第 sum 格上的指针"。
 */
export function cursorNamesOf(lineText, indexNames) {
  const out = new Set();
  if (lineText == null) return out;
  const names = identifiersOf(lineText);
  for (const name of names) if (indexNames && indexNames.has(name)) out.add(name);
  if (/^\s*(?:for|while)\s*\(/.test(String(lineText))) for (const name of names) out.add(name);
  return out;
}

const MAX_POINTERS = 4;

/**
 * 数组上的游标（i / j / k / p …）：**只认这一行出现过、且值落在实际格子里的标量**，
 * 而且必须是**这个数组自己的**下标（`a[i]` 的 i 只挂 a，不能挂到 b 上）。
 *
 * 为什么不定一张名字表：`i/j/k/lo/hi/cur/pos` 各有各的写法，硬编码必然漏，
 * 而且会和"识别任意数据结构与算法组合"的目标相冲突。用"本行用到 + 值在范围内"
 * 当判据，任何自定义代码都成立，也不会把没参与这一步的变量画上去。
 *
 * 为什么要归属（own）：早先不判归属，`top`（属于 ops）、`pn`（属于 post）、`i`（属于 infix）
 * 会一起画到 post 与 values 上 —— 看 values 的人会以为 pn 是操作数栈的深度。
 * 源码里压根没有 `arr[...]` 写法时（own 为空）没有归属信息，退回旧行为。
 */
function arrayPointers(varName, values, scalars, cursors, own = null) {
  const out = [];
  if (!values.length) return out;
  const active = cursors || new Set();
  const candidates = [];
  for (const [key, value] of scalars || []) {
    if (key === varName) continue;
    if (LEN_DIRECT.test(tailName(key))) continue;        // n / len / size 是长度，不是游标
    /* 归属判定：
       · 有源码级归属信息（`own`，来自 `a[i]` 这种写法）时，**只要它是这个数组的下标变量就一直显示** ——
         用户 2026-11-26：指示变量不许一步有一 step 没有地闪；
       · 没有归属信息时才退回旧行为（只在这一行把它当下标/计数器用时才画）。 */
    const owned = own && own.size ? (own.has(key) || own.has(tailName(key))) : null;
    if (owned === null) { if (!active.has(key)) continue; }
    else if (!owned) continue;
    const v = Number(value);
    /* 允许"一个格子之外"（v === 长度）：`s[top++]` / `q[tail++]` 这种写法里
       head / tail / top 表示**下一个空位**，等于长度时才是"队列已满/已耗尽"的合法位置。
       早先一律按越界丢掉，结果增/减到边界的那几帧指针整个消失（用户：指示变量要一直不消失）。 */
    if (!Number.isInteger(v) || v < 0 || v > values.length) continue;
    candidates.push({ id: key, label: key, index: v, activeNow: active.has(key) });
  }
  /* 这一步正在动的游标排前面：指针数量有上限时优先保住"当前那个" */
  candidates.sort((a, b) => Number(b.activeNow) - Number(a.activeNow));
  for (const { activeNow, ...pointer } of candidates) {
    out.push(pointer);
    if (out.length >= MAX_POINTERS) break;
  }
  return out;
}

/* 常见"长度标量"名字：栈/队列用 top/sp/rear，数组用 n/len/size/count。
   有它就能把 int s[16] 这种"声明长度"裁到"实际用了多少格"，否则栈/队列里全是未初始化格子。

   注意都是按**最后一段**匹配：类的成员数组会被插桩成 `s.data[i]` / `s.top` 这种带点的名字
   （`struct MinStack { int data[64]; int top; }`），只认裸名字的话成员栈一辈子都裁不出来。 */
const LEN_PLUS_ONE = /^(top|sp|rear|tail)$/i;      // 这些是"最后一个元素的下标"
const LEN_DIRECT = /^(n|len|length|size|count|num|front)$/i;

/** `s.data` → `data`；裸名字原样返回 */
const tailName = (name) => String(name == null ? '' : name).split('.').pop();

function hintLength(scalars) {
  let best = -1;                     // -1 = 没有长度线索；0 = 明确为空（例如 top = -1 的空栈）
  for (const [name, value] of scalars || []) {
    const v = Number(value);
    if (!Number.isFinite(v)) continue;
    const tail = tailName(name);
    /* top/sp/rear 这类是"最后一个元素下标"：-1 表示空（长度 0），所以允许 -1；
       n/len/size 这类是长度本身：只接受 >= 0。早先把 -1 一刀切掉了，
       结果空栈那一步回退成"声明长度"，屏幕上又是一堆未初始化格子。 */
    if (LEN_PLUS_ONE.test(tail)) { if (v >= -1) best = Math.max(best, Math.round(v) + 1); }
    else if (LEN_DIRECT.test(tail)) { if (v >= 0) best = Math.max(best, Math.round(v)); }
  }
  return best;
}


/**
 * 源码里"每个数组被哪些变量当下标用过"：`a[i]` → a:{i}，`s.data[top]` → s.data:{top}。
 *
 * 为什么需要按数组建关系：以前长度线索是**全局**的（任何一个 n/top/len 都套给所有数组），
 * 于是 `int a[2]={1,2}; int b[4]={10,20,30,40};` 里 b 被按 a 的长度裁成 `[10,20]`；
 * 只声明一个无关的 `int n=1` 也会把 `a[4]` 裁成一格。长度线索必须能关联到**这个数组本身**。
 */
export function arrayIndexVarsOf(sourceLines) {
  const map = new Map();
  const text = String((sourceLines || []).join('\n'))
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  for (const m of text.matchAll(/([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s*(\[[^\]]*\]\s*(?:\[[^\]]*\]\s*)?)/g)) {
    const base = m[1];
    const inner = [...m[2].matchAll(/\[([^\]]*)\]/g)].map((x) => x[1]).join(' ');
    const set = map.get(base) || new Set();
    for (const id of inner.matchAll(/[A-Za-z_]\w*/g)) set.add(id[0]);
    map.set(base, set);
  }
  return map;
}

/** 能关联到**这个数组**的长度线索：只有被当作该数组下标的标量才算（含成员数组的裸名写法） */
function hintLengthFor(name, scalars, indexVars) {
  if (!scalars || !scalars.size || !indexVars) return -1;
  const tail = tailName(name);
  const own = new Set([...(indexVars.get(name) || []), ...(indexVars.get(tail) || [])]);
  if (!own.size) return -1;
  let best = -1;
  for (const [key, value] of scalars) {
    const k = tailName(key);
    /* 两种写法都要认：裸 `top`（函数的）和 `s.top`（成员里的），按名字比或尾名比 */
    if (!own.has(key) && !own.has(k)) continue;
    const v = Number(value);
    if (!Number.isFinite(v)) continue;
    if (LEN_PLUS_ONE.test(k)) { if (v >= -1) best = Math.max(best, Math.round(v) + 1); }
    else if (LEN_DIRECT.test(k)) { if (v >= 0) best = Math.max(best, Math.round(v)); }
  }
  return best;
}

/**
 * 成员数组的**同伴长度字段**：`L.data` + `L.length`（顺序表 / 堆分配顺序表的经典写法）。
 *
 * 为什么单独一条：`hintLengthFor` 只认"被当作该数组下标的标量"（`s.data[top]` → top），
 * 而顺序表的写法是**按下标循环、长度另存 `length`**，`length` 从不出现在下标表达式里，
 * 于是长度线索拿不到，`ElemType data[100]` 就按声明长度铺满一屏未初始化格子。
 *
 * 判据只看代码自己写出来的事实：数组与标量属于**同一个对象**（前缀相同），
 * 且标量尾名是长度类（length/n/size…）或"最后一个下标"类（top/rear…）。
 * 跨对象不借长度，也不按数值大小猜。
 */
function memberLengthHint(name, scalars) {
  if (!scalars || !scalars.size) return -1;
  const dot = String(name).lastIndexOf('.');
  if (dot <= 0) return -1;
  const owner = String(name).slice(0, dot);
  let best = -1;
  for (const [key, value] of scalars) {
    const text = String(key);
    if (!text.startsWith(owner + '.')) continue;
    const tail = tailName(text);
    const v = Number(value);
    if (!Number.isFinite(v)) continue;
    if (LEN_DIRECT.test(tail)) { if (v >= 0) best = Math.max(best, Math.round(v)); }
    else if (LEN_PLUS_ONE.test(tail)) { if (v >= -1) best = Math.max(best, Math.round(v) + 1); }
  }
  return best;
}


/* 视图判定：**运行期游标**优先（且必须关联到该数组），静态识别兜底。
   为什么不能只看静态识别：`int q[8]` + `(rear + 1) % 8` 会被 base 的规则认成"哈希表"，
   但它其实是循环队列。而 `top` 存在 / `front`+`rear` 同时存在，是程序自己写出来的事实。
   为什么必须"关联"：`int n=1; int a[4]={1,2,3,4};` 里 n 与 a 无关，不能把 a 当栈/裁成一格。 */
function viewOf(semantic, scalars, indexVars) {
  const own = indexVars instanceof Set ? indexVars : null;
  const has = (k) => {
    if (!scalars || !own) return false;
    for (const [name, value] of scalars) {
      if (tailName(name) !== k) continue;
      if (!own.has(name) && !own.has(tailName(name))) continue;
      if (Number.isInteger(value)) return true;
    }
    return false;
  };
  if (has('top') || has('sp')) return 'stack';
  if ((has('front') && has('rear')) || (has('head') && has('tail'))) return 'queue';
  return semantic ? semantic.view : null;
}

/** 视图对应的语义说明：静态识别给的更具体，没有就给"按游标推断"的诚实说法 */
function semanticForView(view, semantic, info = null) {
  if (view === 'stack') {
    return semantic && semantic.zh && semantic.view === 'stack'
      ? semantic
      : { zh: '顺序栈（按 top 推断）', direction: '只在末尾进出（LIFO），栈顶在末格', view: 'stack', inferred: true };
  }
  if (view === 'queue') {
    if (semantic && semantic.zh && semantic.view === 'queue') return semantic;
    /* 别一律说成"循环队列"：只有代码里真的取模了才算循环。
       `head/tail` 一路加下去、没有 `%` 的写法是**顺序队列**（层次遍历那种），
       文案也要用它自己的变量名，不能硬写 front/rear。 */
    const headName = info?.head ?? 'front';
    const tailName = info?.tail ?? 'rear';
    const circular = Boolean(info?.circular);
    return {
      zh: (circular ? '循环队列' : '顺序队列') + '（按 ' + headName + '/' + tailName + ' 推断）',
      direction: '队头 ' + headName + ' 出、队尾 ' + tailName + ' 进（FIFO）',
      view: 'queue',
      inferred: true,
    };
  }
  return semantic || null;
}
/** 数组层：先按"这个数组自己的长度线索 / 写入与初始化记录"裁剪，再挂上静态识别给出的方向语义 */
function arrayLayersOf(model, statics, scalars) {
  /* 指针数组（`HNode* bucket[7]`）只存地址：地址不是数据，画成一排数字纯属噪音。
     它们的链已经由 list/graph 层画出来了，这里直接跳过。 */
  const entries = [...model.arrays.entries()].filter(([, entry]) => entry.values.length && !entry.addrOnly);
  if (!entries.length) return [];
  const indexVars = model.arrayIndexVars || new Map();
  const semanticOf = (name) => {
    /* 成员数组叫 `s.data`，静态识别给的是 `data` —— 按最后一段也认一下，
       否则"顺序栈/循环队列"这些方向说明对类的成员数组永远不生效 */
    const tail = tailName(name);
    const hit = (statics || []).find((item) => {
      const itemName = String(item.name);
      return itemName === name || itemName === name + '[]'
        || tailName(itemName) === tail || tailName(itemName.replace(/\[\]$/, '')) === tail;
    });
    const mapping = hit && hit.templateId ? ARRAY_SEMANTICS[hit.templateId] : null;
    return mapping ? { ...mapping, templateId: hit.templateId, conf: hit.conf ?? null, source: hit.source ?? null } : null;
  };
  return entries.map(([name, entry]) => {
    const rawLength = entry.values.length;
    /* 长度线索（**只认能关联到这个数组的**）：
       ① 被当作该数组下标的标量（`s[top]` → top，`q[rear]` → rear，`a[n-1]` → n）；
       ② 写入记录：写过的最大下标 + 1；
       ③ 声明时的初始化长度。
       三者都没有就保持采样长度 —— 不跨数组借长度，也不按数值大小猜。 */
    const own = (() => {
      const tail = tailName(name);
      const a = indexVars.get(name);
      const b = indexVars.get(tail);
      if (!a && !b) return null;
      const set = new Set([...(a || []), ...(b || [])]);
      return set.size ? set : null;
    })();
    /* 长度线索（**只认能关联到这个数组的游标**，且只有结构族才按它缩放）：
       · 顺序栈 / 队列 → 游标（top / front+rear）就是"当前有效长度"，必须跟它缩；
       · **普通数组** → 下标只是下标（`a[n] = 7` 里的 n 不是长度！按它裁会把写入的格子也裁掉）。
         普通数组按**声明范围内实际采样的长度**展示，未初始化/未写过的格子用 `?` 标出来，
         不裁剪（报告 §2/§3：写 1 格的四格数组要能看到 `[7,?,…]`，而不是只剩 1 格）。 */
    const hinted = hintLengthFor(name, scalars, indexVars);
    const view = viewOf(semanticOf(name), scalars, own);
    const structural = view === 'stack' || view === 'queue';
    let hint = structural && hinted >= 0 ? hinted : -1;
    /* 顺序表的写法（`L.data` + `L.length`）：长度不在下标里，走"同伴长度字段"这条线索。
       只对**成员数组**生效，普通局部数组仍然不裁（评审报告 §2/§3 那条要求不变）。 */
    if (hint < 0) hint = memberLengthHint(name, scalars);
    /* **1 基数组**（教材的 `ch[1..length]`，0 号格空置）：同伴长度字段是"字符个数"，
       有效格落在 1..length，窗口必须留出那格空置单元 —— 否则把 ch[0] 的残留值当成第一个字符，
       还把最后一个有效字符挤出窗口（实测 `SString` 的 A.ch 被裁成 `[168,97,98,99,100]`，
       正确的应是"空置, a, b, c, d, e"）。
       判据只看运行期事实：**写过 1 号格、从没写过 0 号格**。0 基数组（`data[0..length-1]`）写过 0 号格，
       不会被这条命中。 */
    /* 只认"字符字段"（`ch`）的成员数组：教材的 SString 才是"ch[0] 空置、字符在 1..length"。
       数值成员数组（顺序栈/顺序表）一律不受影响；堆分配串 `char *ch` 是 0 基（会写 0 号格），
       也就不会被 `!written.has(0)` 命中。 */
    const oneBased = /^ch$/i.test(tailName(name)) && hint > 0 && Boolean(entry.written && entry.written.size
      && !entry.written.has(0) && entry.written.has(1));
    if (oneBased) hint += 1;
    /* 「没写过的格子不可能是元素」这条上界：
       `s[top++] = x` 的 top 指向**下一个空位**，按 `top + 1` 裁会多画一格未写的 0
       （评审：顺序栈压栈阶段凭空多出一个 0，栈顶还指在它上面）。写过的最大下标 +1
       与声明初始化长度就是"真实存在的元素"的上界，和游标线索取小：
         · 压栈阶段：top+1 偏大 → 取写过的长度（不再画幽灵格）；
         · 弹栈阶段：top+1 更小 → 取 top+1（弹出的格子不再算元素）。
       **只有已经写出过至少一格时才收**：`top = -1` 起步、先 `top++` 再 `s[top] = x` 的写法里，
       "刚 ++ 完、还没写"的那一帧是合法占位（旧约定要求此刻就有 1 格），
       而 `top = 0` 起步当空位下标时那一帧本该是空栈 —— 单帧数据区分不了这两者，
       所以宁可保留游标给的格数，不在这里猜。 */
    /* 真正写出过的格数（含声明初始化长度）。栈视图会把它带在 data.filled 上：
       比较标记靠它判断"这一格到底有没有元素"，免得给空栈里那格占位格染色。 */
    const filled = entry.written
      ? Math.max(entry.initLen ?? 0, entry.written.size ? Math.max(...entry.written) + 1 : 0)
      : null;
    if (hint > 0 && filled != null && filled >= 1) hint = Math.min(hint, filled);
    let { values, trimmedFrom } = trimValues(entry.values, hint);
    if (entry.chars && entry.stringInit) {
      /* 只有**字符串字面量初始化**的字符数组才把尾部 '\0' 当"字符串结束"裁掉 ——
         二进制字符数据里的 0 是数据（评审报告 §4）。 */
      while (values.length > 1 && values[values.length - 1] === 0) values = values.slice(0, -1);
    }
    /* 中间还没初始化的格子：只看**声明/写入记录**（声明时没有初始化器、且这格还没写过 → 未知）。
       绝不因为"数值大"就当垃圾 —— `int a[3] = {1, 2000000, 3000000}` 必须原样显示。 */
    const inited = (i) => (entry.uninit ? (entry.written.has(i) || i < (entry.initLen ?? 0)) : true);
    const labels = entry.chars
      ? values.map((v, i) => (oneBased && i === 0 ? '空置' : charLabel(v)))
      : values.map((v, i) => (oneBased && i === 0 ? '空置' : (inited(i) ? String(v) : '?')));
    const shown = values.map((v, i) => (labels[i] === '?' || labels[i] === '空置' ? 0 : v));
    /* 队列的说明文字要用**代码里的真实变量名**，并且只有真的取模了才叫"循环队列" */
    const queueInfo = (() => {
      if (view !== 'queue') return null;
      const findName = (candidates) => {
        for (const [key] of scalars || []) {
          const tail = tailName(String(key));
          if (candidates.includes(tail) && (!own || own.has(key) || own.has(tail))) return tail;
        }
        return null;
      };
      const head = findName(['front', 'head']);
      const tail = findName(['rear', 'tail']);
      const source = String(model.sourceText || '');
      const circular = Boolean(head && tail && new RegExp('\\b' + tail + '\\b[^;]*%|%[^;]*\\b' + tail + '\\b').test(source));
      return { head, tail, circular };
    })();
    const semantic = semanticForView(view, semanticOf(name), queueInfo);

    /* 顺序栈 → 竖版栈视图（栈顶在上、带 top 指针）；画法一变，"从哪头进出"就不用解释了 */
    if (view === 'stack') {
      const layer = stackLayer(name, shown, { capacity: rawLength, semantic, labelOf: entry.chars ? charLabel : null });
      if (trimmedFrom != null) layer.data.trimmedFrom = trimmedFrom;
      if (filled != null) layer.data.filled = Math.max(0, Math.min(filled, shown.length));
      return layer;
    }

    /* 循环队列 → 仍是横版数组，但把队头/队尾指针画出来（front 出、rear 进）；
       没有指针值时退化成普通数组 + 一行方向说明。 */
    const layer = arrayLayer(name, shown, entry.focus, semantic, labels);
    /* 标出"这是一维字符数组"：邻接矩阵的自动识别只认字符顶点名数组，
       没有这个标记会把数值数组（dist/order）的标签也当成顶点名。 */
    if (entry.chars) layer.data.chars = true;
    /* 哪些格子算"有数据"：渲染端（包括自定义代码的伴生视图）据此把没写过的格子显示成 `?`，
       而不是把未初始化内存里的乱值当成真数据画出来。 */
    layer.data.known = values.map((_value, index) => inited(index));
    /* 卡片来源角标：静态识别命中模板 → 'static'（类型/方向是读源码判出来的）；
       否则只有运行期观测 → 'runtime'。渲染端在卡头画"静态分析 / 运行期观测"。 */
    layer.data.origin = semantic ? 'static' : 'runtime';
    if (trimmedFrom != null) layer.data.trimmedFrom = trimmedFrom;   // 声明长度被裁过，留痕
    const pointers = [];
    if (view === 'queue') {
      /* 也按最后一段找（成员队列的游标叫 `q.front`） */
      const scalarOf = (key) => {
        if (!scalars) return undefined;
        for (const [name, value] of scalars) if (tailName(name) === key) return value;
        return undefined;
      };
      const push = (key, label) => {
        const idx = scalarOf(key);
        if (Number.isInteger(idx) && idx >= 0 && idx < values.length) pointers.push({ id: key, label, index: idx });
      };
      push('front', 'front（队头）');
      push('rear', 'rear（队尾）');
    }
    /* 游标（i / j / k / p …）：这一步在动的下标，画面上的药丸会跟着格子滑（置位动画由渲染端做）。
       只挂**这个数组自己的**游标；队列的 front/rear 已在上面单独挂过。 */
    for (const p of arrayPointers(name, values, scalars, model.lineCursors, own)) {
      if (!pointers.some((q) => q.id === p.id)) pointers.push(p);
    }
    if (pointers.length) layer.roles = { ...layer.roles, pointers };
    return layer;
  });
}

/**
 * 链表/树上的指针：插桩对**每个指针变量各 dump 一条链**（`L|cur|…`），
 * 每条链的头结点就是这个变量当前指的位置，并且带着真实地址。
 * 所以不用另外采地址：把"各变量的链头地址"对到本层的结点地址上，就能在同一张图上
 * 画出 head / cur / prev / p 各自的药丸 —— 而不是每个变量各占一张卡片各画一遍。
 */
function structurePointers(entry, ptrVars) {
  const out = [];
  if (!ptrVars || !ptrVars.size) return out;
  const byAddr = new Map();
  for (const node of entry.nodes) {
    if (node.addr == null) continue;
    if (!byAddr.has(node.addr)) byAddr.set(node.addr, node.id);
  }
  for (const [name, addr] of ptrVars) {
    if (addr == null) continue;
    const id = byAddr.get(addr);
    if (!id) continue;
    out.push({ id: name, label: name.startsWith('this:') ? 'this' : name, node: id });
    if (out.length >= MAX_POINTERS) break;
  }
  return out;
}

/**
 * 「当前节点」：**正在执行的那一行**里出现的指针，此刻指向哪个结点。
 *
 * 只用两件已经发生的事实：① 这一行源码里写了哪个标识符（identifiersOf）；
 * ② 各指针变量这一轮 dump 出来的链头地址（ptrVars）。两者都对得上才给，不靠名字猜
 * （叫 p / cur / node 都无所谓，没写在这一行就不亮）。
 * 一行里出现多个指针时取源码里最早出现的那个 —— `p = p->next`、`p = Find(root, k)`
 * 这类写法里，赋值/被查的目标通常就写在前面。
 */
function cursorPointerOf(entry, ptrVars, lineIdents, lineText) {
  if (!ptrVars || !ptrVars.size || !lineIdents || !lineIdents.size || !entry || !entry.nodes) return null;
  const byAddr = new Map();
  for (const node of entry.nodes) {
    if (node.addr == null) continue;
    if (!byAddr.has(node.addr)) byAddr.set(node.addr, node.id);
  }
  if (!byAddr.size) return null;
  const text = String(lineText || '');
  let best = null;
  for (const [name, addr] of ptrVars) {
    if (addr == null || !lineIdents.has(name)) continue;
    const node = byAddr.get(addr);
    if (!node) continue;
    const at = text.indexOf(name);
    if (!best || (at >= 0 && (best.at < 0 || at < best.at))) best = { name, node, at };
  }
  if (!best) return null;
  return { name: best.name, label: best.name.startsWith('this:') ? 'this' : best.name, node: best.node };
}

/**
 * 本步 malloc 出来的结点（地址对得上才算）。
 * 依据是运行期的 H|A|地址 事件，不是"哪些结点是新的"——两者不是一回事：
 * 一个新结点可能只是刚被挂到树上（早就在堆里），也可能真的是这一步才 malloc 的。
 */
function allocatedNodesOf(entry, stepAlloc) {
  if (!stepAlloc || !stepAlloc.length || !entry || !entry.nodes) return [];
  const want = new Set(stepAlloc);
  const out = [];
  for (const node of entry.nodes) {
    if (node.addr != null && want.has(node.addr)) out.push(node.id);
  }
  return out;
}

/**
 * 邻接矩阵 → 图状层（style 10），交给**主界面同一个图视图**（`buildGraphPreview`）画。
 *
 * 为什么要这一步：邻接矩阵在事件层只是一个二维数组（matrix 族），而主界面的图视图只认图状层；
 * 于是"邻接矩阵"在自定义代码里既画不成图、又进不了数组链路（多数组），
 * 最后掉进 plus 的柱状卡片 —— 完全看不出是个图。
 *
 * 两条入口：
 *   ① 显式标注 `// @ds graph: <顶点名数组>, <矩阵名>[, directed]`；
 *   ② 高置信自动识别：**方阵 + 字符顶点名数组**（前 n 格都是可打印字符）。
 *      只看数据结构形状，不猜算法；不满足就老实当矩阵处理。
 *
 * 结点/边直接从 model 里的矩阵格子算（不依赖"这一帧有没有推送矩阵层"），
 * 于是图从程序一开始就在（那时只是还没有边），不会前几十步空着。
 */
function graphLayerFromModel(model, spec) {
  const matrixEntry = model.matrices.get(spec.matrix);
  if (!matrixEntry) return null;
  /* 顶点上的"每顶点一个值"数组（三色标记 color[]、距离 dist[] 这类）：
     判据是可证的 —— 它和矩阵用的是**同一个下标变量**（`edge[u][v]` 与 `color[u]`），
     于是"数组下标 == 顶点编号"这件事是代码自己写出来的，不是猜的。 */
  const matrixVars = model.indexVarsByArray?.get(spec.matrix) || new Set();
  const companion = [...(model.arrays || new Map()).entries()].find(([name]) => {
    if (name === spec.matrix) return false;
    const vars = model.indexVarsByArray?.get(name) || new Set();
    for (const item of vars) if (matrixVars.has(item)) return true;
    return false;
  }) || null;
  /* 行列数取"观测到的最大下标"与"声明时的尺寸"的较大者：
     只在 (0,1)/(1,0) 写过边的 3×3 矩阵，靠 V 事件只能看到 2 行 2 列。 */
  const rows = Math.max((matrixEntry.maxR ?? 0) + 1, matrixEntry.initR ?? 0);
  const cols = Math.max((matrixEntry.maxC ?? 0) + 1, matrixEntry.initC ?? 0);
  const matrixSize = Math.min(rows, cols);
  if (matrixSize < 2) return null;
  const labelSource = spec.vertices ? model.arrays.get(spec.vertices) : null;
  /* 顶点名的"可打印前缀"：`char vex[6] = {'A'..'E'}` 第 6 格是 0，不能算顶点；
     矩阵比名字多时按名字个数截（6×6 的矩阵配 5 个顶点名很常见）。 */
  const leadingLabels = (() => {
    if (!labelSource || !labelSource.chars) return [];
    const out = [];
    for (const value of labelSource.values) {
      const shown = charLabel(value);
      if (!shown || shown === '·' || shown === '?') break;
      out.push(shown);
    }
    return out;
  })();
  const size = leadingLabels.length >= 2 ? Math.min(matrixSize, leadingLabels.length) : matrixSize;
  const labels = leadingLabels;
  const cell = (r, c) => Number(matrixEntry.cells.get(r + ',' + c));
  /* 哪些格子算"有数据"：只看**写过的格子**（`W` 事件）或声明时就带初始化器覆盖的范围。
     未初始化内存里的乱值（1769060、-4 这种）不能变成边和边权 ——
     否则程序一开头就是满屏看不出意义的连线（用户 2026-11-29 反馈过）。 */
  const coveredByInit = (r, c) => !matrixEntry.uninit
    || (matrixEntry.initR != null && r < matrixEntry.initR && matrixEntry.initC != null && c < matrixEntry.initC);
  const cellKnown = (r, c) => Boolean(matrixEntry.written && matrixEntry.written.has(r + ',' + c)) || coveredByInit(r, c);
  const hasEdge = (r, c) => cellKnown(r, c) && Number.isFinite(cell(r, c)) && cell(r, c) !== 0;
  /* 对称矩阵 = 无向图（一条边写两个位置）；否则按有向图画 */
  let symmetric = true;
  for (let r = 0; r < size && symmetric; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (hasEdge(r, c) && cell(r, c) !== cell(c, r)) { symmetric = false; break; }
    }
  }
  const directed = spec.directed === true ? true : (spec.directed === false ? false : !symmetric);
  const vertexLabel = (index) => {
    const shown = labels[index];
    return shown && shown !== '·' && shown !== '?' ? String(shown) : String(index);
  };
  const nodes = [];
  /* 顶点下方的小字：同伴数组（color[] 这类）在这一格的值 */
  const companionLabels = companion ? arrayLabelsOf(companion[1]) : [];
  for (let index = 0; index < size; index += 1) {
    const sub = companionLabels[index];
    nodes.push({ id: 'g' + index, label: vertexLabel(index), ...(sub === undefined ? {} : { sub: String(sub) }) });
  }
  const edges = [];
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!hasEdge(r, c)) continue;
      if (!directed && (c < r || r === c)) continue;        // 无向图去重（自环省了，少画噪音）
      const weight = cell(r, c);
      edges.push({ from: 'g' + r, to: 'g' + c, ...(weight === 1 ? {} : { label: weight }) });
    }
  }
  return {
    id: 'graph-arr:' + spec.matrix,
    title: spec.matrix + '（邻接矩阵）',
    style: 10,
    props: { directed, weighted: true, layout: 'circle' },
    data: {
      name: spec.matrix + '（邻接矩阵）',
      nodes,
      edges,
      layout: 'circle',
      /* 顶点下方那串小字来自哪个数组（color[] / dist[] 这类），给解释与图例用 */
      vertexValues: companion ? { name: companion[0], labels: companionLabels } : null,
    },
    roles: {},
  };
}

/** 自动识别：方阵 + 字符顶点名数组 → 图（形状高度确定时才动手） */
function autoGraphSpecs(model) {
  const matrices = [...model.matrices.entries()]
    .filter(([, entry]) => Math.min(Math.max((entry.maxR ?? 0) + 1, entry.initR ?? 0), Math.max((entry.maxC ?? 0) + 1, entry.initC ?? 0)) >= 2);
  if (matrices.length !== 1) return [];
  const [matrixName] = matrices[0];
  const charArrays = [...model.arrays.entries()].filter(([, entry]) => {
    if (!entry.chars) return false;
    /* 只认"可打印前缀 ≥ 2"的字符数组：`char vex[] = {'A','B','C'}` ✓；
       数值数组（dist/order）没有 chars 标记，永远不会被当成顶点名 */
    let count = 0;
    for (const value of entry.values) {
      const shown = charLabel(value);
      if (!shown || shown === '·' || shown === '?') break;
      count += 1;
    }
    return count >= 2;
  });
  if (charArrays.length !== 1) return [];
  return [{ matrix: matrixName, vertices: charArrays[0][0], directed: undefined }];
}

/**
 * 邻接表 → 图状层：`@ds graph: heads = hA, hB, hC, hD`
 *
 * 顶点 = 这几个链头（顺序即编号 0..n-1，顶点名取"去掉共同前缀"的部分：hA→A）；
 * 边 = 每条链上结点里存的目标下标（邻接表里那个 `adjvex`）。
 * 于是"一个顶点带多条出边"能画出来 —— 之前这些链被当成互不相干的多条链表，只画得出其中一条。
 */
function graphLayerFromHeadLists(model, spec) {
  const heads = spec.heads || [];
  if (heads.length < 2) return null;
  /* 顶点名：所有链头共有的前缀去掉（hA/hB/hC/hD → A/B/C/D）；去完为空就用原名 */
  const commonPrefix = (() => {
    let prefix = heads[0];
    for (const name of heads.slice(1)) {
      let index = 0;
      while (index < prefix.length && index < name.length && prefix[index] === name[index]) index += 1;
      prefix = prefix.slice(0, index);
    }
    return prefix;
  })();
  const labelOf = (name) => {
    const stripped = commonPrefix ? name.slice(commonPrefix.length) : name;
    return stripped || name;
  };
  const nodes = heads.map((name, index) => ({ id: 'g' + index, label: labelOf(name) }));
  const edges = [];
  heads.forEach((name, from) => {
    /* 用"最近一次说得通的链 dump"（`headChains`）：链头还没初始化时顺着垃圾指针 dump 出来的
       那一版会把整张图搞脏，所以 LE 那边只在"目标下标至少有一个落在顶点范围内"时才记。 */
    const entry = model.headChains?.get(name) || model.structures.get(name);
    if (!entry || entry.shape !== 'list') return;
    for (const node of entry.nodes) {
      const target = Number(node.label);
      if (!Number.isInteger(target) || target < 0 || target >= heads.length) continue;
      if (target === from) continue;
      if (edges.some((edge) => edge.from === 'g' + from && edge.to === 'g' + target)) continue;
      edges.push({ from: 'g' + from, to: 'g' + target });
    }
  });
  return {
    id: 'graph-list:' + heads[0],
    title: labelOf(heads[0]) + '…（邻接表）',
    style: 10,
    /* primaryGraph：这是"整张图"，选层时要压过同一帧里的单条边链 */
    props: { directed: spec.directed !== false, weighted: false, layout: 'circle', primaryGraph: true },
    data: {
      name: '邻接表',
      nodes,
      edges,
      layout: 'circle',
      heads,
      /* 每条边链现在的目标下标（排查/问答用；也说明边是从哪条链来的） */
      sources: heads.map((name) => [name, (model.headChains?.get(name)?.nodes || []).map((node) => node.label)]),
    },
    roles: {},
  };
}

function snapshotLayers(model, statics, scalars) {
  const layers = [];
  /* 「当前节点」＝**这一行源码里真的出现的那个指针**此刻指向的结点。
     主菜单的树视图靠 step.variables.currentNode 点亮当前节点；自定义代码没有算法语义，
     只能拿"这一行用到的指针 + 它的链头地址"当依据（同数组游标的那套道理，见 cursorNamesOf）。
     一行里出现多个指针时，取在源码里最早出现的那个（赋值语句的左边通常就在前面）。 */
  const cursorOf = (entry) => cursorPointerOf(entry, model.ptrVars, model.lineIdents, model.lineText);
  /* 结构层的状态标记（全部来自运行期事实）：
       pointers    各指针变量此刻指着哪个结点（画在结点上方）
       focus1      本层自己那个变量指到哪
       cursor      「当前节点」：这一行源码里出现的指针
     「本步新申请 / 释放 / 指针移动 / 改值」是**跨步**才有意义的，统一在 annotateStructureSteps 里补。 */
  const decorate = (layer, entry, name) => {
    const pointers = structurePointers(entry, model.ptrVars);
    const focus = structurePointers(entry, new Map([[name, model.ptrVars.get(name)]]));
    const roles = { ...(layer.roles || {}) };
    if (pointers.length) roles.pointers = pointers;
    if (focus.length) roles.focus1 = [focus[0].node];
    const cursor = cursorOf(entry);
    if (cursor) roles.cursor = cursor;
    layer.roles = roles;
    return layer;
  };
  for (const [name, entry] of model.structures) {
    if (entry.shape === 'tree' && entry.nodes.length) {
      layers.push(decorate(treeLayer(name, entry.nodes, entry.root, entry.chars), entry, name));
    } else if (entry.shape === 'list' && entry.nodes.length) {
      const head = entry.nodes[0].id;
      layers.push(decorate(listLayer(name, entry.nodes, head, entry.chars), entry, name));
    }
  }
  for (const [name, entry] of model.graphs) {
    if (!entry.nodes.length) continue;
    const layer = graphLayer(name, entry.nodes, entry.edges, model.charBase);
    /* 成员函数里的 `this` dump 带 `this:` 前缀（折叠层靠它决定重复时留谁）；
       卡片上不该出现这个前缀，直接显示类名 */
    if (name.startsWith('this:')) {
      const display = name.slice(5);
      layer.title = display;
      layer.data.name = display;
    }
    /* 多路结构（Trie / B 树）也有指针：`node` 走到哪个结点，靠结点地址对上（见 structurePointers） */
    layers.push(decorate(layer, entry, name));
  }
  for (const [name, entry] of model.matrices) {
    if (entry.cells.size) layers.push(matrixLayer(name, entry));
  }
  layers.push(...arrayLayersOf(model, statics, scalars));
  /* 图状层（两种来源，都交给**主界面同一个图视图**画）：
       ① 邻接矩阵（标注 `@ds graph: vex, edge` 或"方阵 + 字符顶点名数组"自动识别）；
       ② 邻接表（标注 `@ds graph: heads = hA, hB, hC, hD`：顶点 = 链头，边 = 链上存的目标下标）。 */
  const graphSpecs = [...(model.dsGraphs || [])];
  if (!graphSpecs.some((spec) => spec.heads)) {
    const hasMatrixSpec = graphSpecs.some((spec) => spec.matrix);
    if (!hasMatrixSpec) graphSpecs.push(...autoGraphSpecs(model));
  }
  for (const spec of graphSpecs) {
    const graphLayer = spec.heads ? graphLayerFromHeadLists(model, spec) : graphLayerFromModel(model, spec);
    if (graphLayer) { layers.push(graphLayer); model.sawGraphLayer = true; }
  }

  /* 源码里写了 `@ds tree:` 的数组，再按完全二叉树折一张树形层（treeviz 从这层画树） */
  for (const annotation of model.dsTrees || []) {
    const tree = treeLayerFromArray(layers, annotation, model.stepWrites, model.recentWrites);
    if (tree) {
      layers.push(tree);
      model.sawAnnotatedTree = true;
    }
  }
  return pruneSubsetStructures(dedupeStructures(layers));
}

/**
 * 子集卡片折叠：`head` 与 `cur` 同时 dump 时，`cur` 的链是 `head` 链的一段 ——
 * 小卡片重复画了同一批结点，屏幕上就是"3 张几乎一样的链表"。
 * 这里把"结点地址集合是别人真子集"的那张去掉，并把它的指针药丸**映射到**留下来的那张上
 * （按地址找结点 id），于是"一个结构 + 一堆游标"就画在一张图上。
 *
 * 只在能证明是子集时动手（两边地址都齐、且真子集）；地址缺失（早期步骤/没发 NM）就不合并。
 */
function pruneSubsetStructures(layers) {
  const byStyle = new Map();
  for (const layer of layers) {
    if (layer.style !== 3 && layer.style !== 9 && layer.style !== 10) continue;
    if (!byStyle.has(layer.style)) byStyle.set(layer.style, []);
    byStyle.get(layer.style).push(layer);
  }
  const dropped = new Set();
  for (const group of byStyle.values()) {
    if (group.length < 2) continue;
    const info = group.map((layer) => {
      const byAddr = new Map();
      for (const node of layer.data.nodes || []) if (node.addr != null) byAddr.set(node.addr, node.id);
      return { layer, byAddr, addrs: new Set(byAddr.keys()) };
    });
    for (const small of info) {
      if (!small.addrs.size) continue;
      const container = info
        .filter((big) => big !== small && big.addrs.size > small.addrs.size
          && [...small.addrs].every((addr) => big.addrs.has(addr)))
        .sort((a, b) => b.addrs.size - a.addrs.size)[0];
      if (!container) continue;
      dropped.add(small.layer);
      const mapNode = (id) => {
        const node = (small.layer.data.nodes || []).find((n) => n.id === id);
        return node && node.addr != null ? container.byAddr.get(node.addr) : null;
      };
      const pointers = [...(container.layer.roles.pointers || [])];
      for (const p of small.layer.roles.pointers || []) {
        const mapped = mapNode(p.node);
        if (!mapped || pointers.some((q) => q.id === p.id)) continue;
        pointers.push({ ...p, node: mapped });
      }
      if (pointers.length) container.layer.roles = { ...container.layer.roles, pointers };
      const focus = (small.layer.roles.focus1 || []).map(mapNode).filter(Boolean);
      if (focus.length && !container.layer.roles.focus1) {
        container.layer.roles = { ...container.layer.roles, focus1: focus };
      }
    }
  }
  return dropped.size ? layers.filter((layer) => !dropped.has(layer)) : layers;
}

/**
 * 同一张结构被多个变量 dump 出来时（`this` 与 `t`、`head` 与 `cur` 恰好同一个对象），
 * 屏幕上会出现两张一模一样的卡片 —— 只留一张。
 *
 * 优先留"用户自己写的变量"：插桩给成员函数里的 `this` 加的 dump 名字带 `this:` 前缀，
 * 所以 `t` 与 `this:Trie` 撞在一起时留 `t`（屏幕上的名字就是代码里的名字）。
 * 只合并**完全相同**的（结点地址序列 + 边都一致），不做"子集就删"：少画是信息损失。
 */
function dedupeStructures(layers) {
  const seen = new Map();            // 指纹 → 已保留的层
  const out = [];
  const order = layers.slice().sort((a, b) => {
    const aSelf = String(a.id).includes('this:') ? 1 : 0;
    const bSelf = String(b.id).includes('this:') ? 1 : 0;
    return aSelf - bSelf;            // 非 this 的排前面 → 先被保留
  });
  for (const layer of order) {
    if (layer.style !== 3 && layer.style !== 9 && layer.style !== 10) { out.push(layer); continue; }
    const nodes = layer.data.nodes || [];
    const addrs = nodes.map((n) => (n.addr == null ? n.id : n.addr)).join(',');
    const links = (layer.data.edges || layer.data.links || []).map((e) => e.from + '>' + e.to).join(',');
    const sig = layer.style + '|' + nodes.length + '|' + addrs + '|' + links;
    const kept = seen.get(sig);
    if (kept) {
      /* 被合并的那张卡如果带了指针药丸，把药丸并到留下的那张上（信息不丢） */
      const merged = [...(kept.roles.pointers || [])];
      for (const p of layer.roles.pointers || []) if (!merged.some((q) => q.id === p.id)) merged.push(p);
      if (merged.length) kept.roles = { ...kept.roles, pointers: merged };
      continue;
    }
    seen.set(sig, layer);
    out.push(layer);
  }
  /* 同一张卡上"用户变量"和"this"指到同一个结点时，只留用户变量那个药丸
     （`t` 与成员函数里的 `this` 是同一个对象，画两个标签只是噪音） */
  for (const layer of out) {
    const pointers = layer.roles && layer.roles.pointers;
    if (!pointers || pointers.length < 2) continue;
    const keep = pointers.filter((p) => !(String(p.id).startsWith('this:')
      && pointers.some((q) => q !== p && !String(q.id).startsWith('this:') && q.node === p.node)));
    if (keep.length !== pointers.length) layer.roles = { ...layer.roles, pointers: keep };
  }
  return out;
}

/* 数组元素事件的名字：`a[3]`，也认类成员数组 `s.data[3]`（插桩对成员字段发的是带点的名字） */
const ARRAY_ELEMENT_RE = /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\[(\d+)\]$/;
/* 二维数组（矩阵）：`a[1][2]` / `g[i][j]` 的字段版 `S.g[1][2]` —— 走 style 2 的矩阵渲染器 */
const MATRIX_ELEMENT_RE = /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\[(\d+)\]\[(\d+)\]$/;

/** 字符数组层：值是字符码，标签显示成字符（`\0` 显示成 ·，尾部连续的 \0 直接裁掉） */
/** 一维数组层的显示标签（字符数组就是字符，数值数组就是数值字符串） */
function arrayLabelsOf(entry) {
  if (!entry || !Array.isArray(entry.values)) return [];
  return entry.values.map((value) => (entry.chars ? charLabel(value) : String(value)));
}

/**
 * 源码里"每个数组被哪些变量当下标用过"：edge[u][v] → edge:{u,v}、color[u] → color:{u}。
 * 用来判断"这个数组和那个矩阵说的是同一批顶点" —— 判据是代码自己写出来的，不是猜的。
 */
export function indexVarsByArrayOf(sourceLines) {
  const map = new Map();
  const text = String((sourceLines || []).join('\n')).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  for (const match of text.matchAll(/([A-Za-z_]\w*)\s*\[\s*([^\]\n]*)\]/g)) {
    const base = match[1];
    const vars = map.get(base) || new Set();
    for (const id of match[2].matchAll(/[A-Za-z_]\w*/g)) vars.add(id[0]);
    map.set(base, vars);
  }
  return map;
}

const charLabel = (code) => {
  const n = Number(code);
  if (!Number.isFinite(n)) return '?';
  if (n === 0) return '·';
  if (n === 32) return '␣';
  return n >= 33 && n <= 126 ? String.fromCharCode(n) : '·';
};

function matrixLayer(name, entry) {
  const rows = Math.min(entry.maxR + 1, MAX_NODES);
  const cols = Math.min(entry.maxC + 1, MAX_NODES);
  const values = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const v = entry.cells.get(r + ',' + c);
      /* 未写过的格子写 '·'：判据是**声明/写入记录**（声明时没有初始化器且还没写过），
         不是数值大小。整张矩阵声明时就初始化过、或根本没记录 → 原样显示。
         字符矩阵（棋盘/迷宫）按字符显示 —— 值就是字符码，声明里写了 char。 */
      const key = r + ',' + c;
      const inited = entry.uninit
        ? (entry.written.has(key) || (entry.initR != null && r < entry.initR && entry.initC != null && c < entry.initC))
        : true;
      if (v === undefined || !inited) row.push('·');
      else row.push(entry.chars ? charLabel(v) : v);
    }
    values.push(row);
  }
  return {
    id: 'mat:' + name,
    title: name,
    style: 2,
    props: { drawMode: 1 },
    data: { name, values, rows, cols },
    roles: entry.focus ? { focus1: [entry.focus] } : {},
  };
}

/**
 * 引擎事件 → 每步一层 layers（顺序与 S 事件一致）
 * @param {{trace:object, sourceLines?:Array, preludeLines?:number, statics?:Array}} input
 *   statics：静态识别结果（detectStatic().items），用来给数组标"栈/队列/堆…"的方向语义
 * @returns {{ok:true, steps:Array, style:number|null, families:string[], stats:object}|{ok:false,error:string}}
 */
/**
 * 给每一步标上"谁在被比较 / 谁在被交换"，供渲染端效仿主菜单做**变色 + 动效**。
 * 用户 2026-11-26：比较要变色标识（多组比较标序号），交换要加动效标识。
 *
 * 判据尽量落在"代码本身写了什么"，不打名字表：
 *
 *   交换 —— **数据驱动**：把这一步的数组值往前找最近 1~4 步，若恰好两格的值互换了
 *            （cur[i]===old[j] && cur[j]===old[i]），就算这次是一次交换。
 *            为什么往前找：`t=a[i]; a[i]=a[j]; a[j]=t;` 要三步才换完，只看相邻一步抓不到。
 *
 *   比较 —— **源码行驱动**，两条路：
 *     ① 同一行里就有数组元素参与比较：`a[i] > a[j]` → 标这两格；一行里有多组比较
 *        （用 && / || 分开的子句）就给第 1、2、3… 组编号；
 *     ② 先把元素读进变量、后面某行再比较（括号匹配就是这种）：
 *        `left = stack[top - 1];` → 记住"left 拿着 stack 的 top-1 那格"，
 *        之后哪一行拿 left 去比较，就把那格标成"正在比较"。
 *
 * @param {Array} steps buildLayerRun 的步骤（就地加字段，并同步挂到层的 roles 上）
 * @param {string[]} sourceLines 用户的源码行
 */
export function annotateCompareSwap(steps, sourceLines = []) {
  const list = Array.isArray(steps) ? steps : [];
  const COMPARE_RE = /(?:==|!=|<=|>=|<|>)/;
  /**
   * 把一行里的每个比较运算符拆出**它两侧的操作数文本**，并按出现顺序编号（1..k）。
   * 为什么要拆：整行匹配会把"比较结果被用到"的部分也算进来（`if (token == -1) a = b + c;`
   * 里的 a/b/c 并不是被比较的对象）。操作数边界 = 括号/逗号/分号/赋值/逻辑运算，
   * 遇到括号要成对跳过（`prec(ops[top - 1]) >= prec(token)` 的左边是整个函数调用）。
   */
  const comparisonOperands = (lineText) => {
    const text = String(lineText ?? '');
    const out = [];
    const delimiters = new Set(['(', ')', '{', '}', ';', ',', '=', '&', '|', '?', ':']);
    const isDelimiter = (ch) => delimiters.has(ch);
    let group = 0;
    for (const match of text.matchAll(/(==|!=|<=|>=|<|>)/g)) {
      const opStart = match.index;
      const opEnd = opStart + match[0].length;
      /* 往左找操作数起点：跳过成对括号 */
      let left = opStart;
      let depth = 0;
      while (left > 0) {
        const ch = text[left - 1];
        if (ch === ')') depth += 1;
        else if (ch === '(') {
          if (depth === 0) break;
          depth -= 1;
        } else if (depth === 0 && isDelimiter(ch)) break;
        left -= 1;
      }
      /* 往右找操作数终点 */
      let right = opEnd;
      depth = 0;
      while (right < text.length) {
        const ch = text[right];
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          if (depth === 0) break;
          depth -= 1;
        } else if (depth === 0 && isDelimiter(ch)) break;
        right += 1;
      }
      group += 1;
      out.push({ rawGroup: group, operands: [text.slice(left, opStart), text.slice(opEnd, right)] });
    }
    return out;
  };
  const lineOf = (step) => {
    const index = Number(step?.lineId);
    return Number.isInteger(index) && index >= 1 ? String((sourceLines || [])[index - 1] ?? '') : '';
  };
  /* 只给"格子就是元素"的层打标记：一维数组（style 1/5）与顺序栈（style 7） */
  const gridLayersOf = (step) => (step?.layers || []).filter((layer) =>
    layer.style === 1 || layer.style === 5 || layer.style === 7);
  const valuesOf = (layer) => (layer.style === 7
    ? (layer.data.cells || []).map((cell) => cell.value)
    : (layer.data.values || []));

  /* `a[expr]` 里的 expr → 下标：支持 `i` / `top - 1` / `j + 1` / 纯数字。
     `scalars` 是**这一步的标量快照**：有它就按真实值算（`ops[top - 1]` 能算出确切格子）；
     没有（或算不出来）再退回层的指针，最后退回栈自己的 data.top。 */
  const resolveIndex = (expr, layer, base, scalars = null) => {
    const text = String(expr ?? '').trim();
    const pointers = layer?.roles?.pointers || [];
    const simple = /^([A-Za-z_]\w*)\s*(?:([+-])\s*(\d+))?$/.exec(text);
    if (!simple) {
      const num = Number(text);
      return Number.isInteger(num) ? num - base : null;
    }
    const [, name, sign, offsetText] = simple;
    const offset = sign ? Number(offsetText) * (sign === '-' ? -1 : 1) : 0;
    if (scalars && scalars.size) {
      for (const [key, value] of scalars) {
        if (String(key) !== name && tailName(String(key)) !== name) continue;
        const num = Number(value);
        if (Number.isInteger(num)) return num + offset - base;
      }
    }
    const hit = pointers.find((p) => String(p.id) === name || tailName(String(p.id)) === name);
    if (hit && Number.isInteger(hit.index)) return hit.index + offset - base;
    /* 顺序栈（style 7）不挂下标指针：它的"栈顶"是层自己的 data.top（末元素下标）。
       读到栈元素（`left = stack[top - 1]`）时，被读的就是栈顶那一格 —— 括号匹配正是这种。
       这里刻意不按 offset 平移：栈的 top 变量是"末元素"还是"下一个空位"两种写法并存，
       单帧分不清（见 §栈长度那段的说明），而"读的是栈顶"这件事在两种写法下都成立。 */
    if (layer?.style === 7 && Number.isInteger(layer.data?.top) && layer.data.top >= 0) return layer.data.top;
    return null;
  };

  const history = [];                 // [{ Map<title, values> }]，最多留 4 步
  /* 这一格到底有没有元素：栈视图的 data.filled 是"真正写过的格数"；
     空栈里那格占位格（top=0 但一格都没写过）不该被染色。 */
  const writtenCell = (layer, index) => {
    if (layer?.style !== 7) return true;
    const filled = layer.data?.filled;
    return !Number.isInteger(filled) || index < filled;
  };
  /* 源码级的"变量 ← 数组元素"关系：`left = stack[top - 1]` 记成 left → { stack, 'top - 1' }。
     为什么不在步里记：读元素的那一行常常是**声明**（`int left = stack[top - 1];`），
     插桩不一定给它出步（括号匹配就是这样）；按源码建表就不依赖"读的那一行有步"。 */
  const readVars = new Map();
  for (const line of sourceLines || []) {
    for (const m of String(line ?? '').matchAll(/([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\s*\[\s*([^\]]*)\]/g)) {
      const [, varName, arrayName, expr] = m;
      const bucket = readVars.get(varName) || [];
      if (!bucket.some((item) => item.array === arrayName && item.expr === expr)) bucket.push({ array: arrayName, expr });
      readVars.set(varName, bucket);
    }
  }

  for (const step of list) {
    const layers = gridLayersOf(step);
    const lineText = lineOf(step);
    const snapshot = new Map(layers.map((layer) => [layer.title, valuesOf(layer)]));
    const compares = new Map();       // title → [{ index, group }]
    const pushCompare = (title, index, group) => {
      if (!Number.isInteger(index)) return;
      const bucket = compares.get(title) || [];
      if (!bucket.some((item) => item.index === index && item.group === group)) bucket.push({ index, group });
      compares.set(title, bucket);
    };

    for (const layer of layers) {
      const base = layer.data?.indexBase ?? 0;
      const size = valuesOf(layer).length;
      const hasCompare = Boolean(lineText) && COMPARE_RE.test(lineText);

      if (hasCompare) {
        /* 只认"比较运算符两侧的操作数"里出现的东西：
           `if (token == -1) values[vn] = a + b;` 里真正被比的是 token，
           赋值右边的 a/b 只是被用到 —— 早先按整行匹配会把 a/b 所在的两格也标成"比较中"（假阳性）。 */
        for (const { rawGroup, operands } of comparisonOperands(lineText)) {
          const scope = operands.join(' ');
          /* ① 数组元素直接参与比较：`ops[top - 1] != -5` */
          for (const ref of scope.matchAll(/([A-Za-z_]\w*)\s*\[\s*([^\]]*)\]/g)) {
            if (tailName(ref[1]) !== tailName(layer.title)) continue;
            const index = resolveIndex(ref[2], layer, base, step.scalars);
            if (index != null && index >= 0 && index < size && writtenCell(layer, index)) pushCompare(layer.title, index, rawGroup);
          }
          /* ② 比较的是"从本数组读出来的变量"：`left = stack[top - 1]` 之后 `left != 1` */
          for (const [varName, reads] of readVars) {
            if (!new RegExp('(^|[^A-Za-z0-9_])' + varName + '($|[^A-Za-z0-9_])').test(scope)) continue;
            for (const read of reads) {
              if (tailName(read.array) !== tailName(layer.title)) continue;
              const index = resolveIndex(read.expr, layer, base);
              if (index != null && index >= 0 && index < size && writtenCell(layer, index)) pushCompare(layer.title, index, rawGroup);
            }
          }
        }
      }
    }
    /* 组号只保留"真的有格子被标"的那些，并重排成 1..k ——
       免得画面出现"只有②、没有①"这种看着像丢了的编号 */
    for (const [title, items] of compares) {
      const used = [...new Set(items.map((item) => item.group))].sort((a, b) => a - b);
      const remap = new Map(used.map((group, index) => [group, index + 1]));
      compares.set(title, items.map((item) => ({ index: item.index, group: remap.get(item.group) })));
    }

    /* 交换：往前 1~4 步找"恰好两格值互换" */
    const swaps = new Map();         // title → [i, j]
    for (const layer of layers) {
      const cur = snapshot.get(layer.title) || [];
      if (!cur.length) continue;
      for (let back = 1; back <= 4 && back <= history.length; back += 1) {
        const past = history[history.length - back].get(layer.title);
        if (!past || past.length !== cur.length) continue;
        const changed = [];
        for (let i = 0; i < cur.length; i += 1) if (cur[i] !== past[i]) changed.push(i);
        if (changed.length !== 2) continue;
        const [i, j] = changed;
        if (cur[i] === past[j] && cur[j] === past[i] && past[i] !== past[j]) {
          swaps.set(layer.title, [i, j]);
          break;
        }
      }
    }

    /* 跨结构赋值：`post[pn] = ops[top - 1]` —— 把 A 的某格搬到 B 的某格。
       用户 2026-11-26：这种"不同线性数据之间赋值"要用虚线箭头标出去向。
       判据就写在源码里：左边 `T[exprT] =` 是去处，右边 `S[exprS]` 是来处，两个数组不同才算搬。 */
    const flows = [];
    if (lineText) {
      /* 跨结构搬移：**所有**"数组元素 → 数组元素"的赋值都要标出来向。
         以前是一条窄正则（两边各只认一个 `名字[下标]`），于是这些写法全被漏掉：
           `temp.ch[i] = A->ch[i]`（`.` / `->` 限定符）→ 两边都被切成 `ch`，被当成"同一数组内部挪动"
           `g[i][j] = h[a][b]`（多级下标）→ 第一个 `]` 后面不是 `=`，整条不匹配
           `a[k].key = b[m].key`（结构体数组元素里的字段）
         现在先把行里**所有**"名字 + 若干下标"的元素引用扫出来（带位置），再按等号配对：
         等号左边紧挨着的那个是去处，等号右边第一个是来处。 */
      const refRe = /((?:[A-Za-z_]\w*(?:\s*(?:\.|->)\s*)?)+?)\s*((?:\[[^\]]*\]\s*)+)/g;
      const norm = (name) => String(name).replace(/\s*(?:->|\.)\s*/g, '.');
      const refs = [];
      for (const m of lineText.matchAll(refRe)) {
        refs.push({
          name: norm(m[1]),
          indices: [...m[2].matchAll(/\[([^\]]*)\]/g)].map((x) => (x[1] || '').trim()),
          at: m.index,
          end: m.index + m[0].length,
        });
      }
      const eqRe = /(?<![=!<>+\-*/%&|^])=(?!=)/g;
      for (const eq of lineText.matchAll(eqRe)) {
        const lhs = refs.filter((r) => r.end <= eq.index && !lineText.slice(r.end, eq.index).trim()).pop();
        const rhs = refs.find((r) => r.at > eq.index);
        if (!lhs || !rhs) continue;
        if (lhs.name === rhs.name) continue;                       // 同一个数组内部挪动不算跨结构
        const pick = (name) => layers.find((layer) => layer.title === name)
          || layers.find((layer) => tailName(layer.title) === tailName(name));
        const toLayer = pick(lhs.name);
        const fromLayer = pick(rhs.name);
        if (!toLayer || !fromLayer) continue;
        /* **帧差反推**（用户 2026-11-26 定的方案 2）：不依赖下标变量。
           去处 = 这一步值变了的格子；来处 = 来处数组里值等于"新值"的那一格。
           为什么不用 `i`：循环头里声明的 `for (int i = …)` 没被采集，快照里的 `i` 是脏值，
           按下标求值会把所有箭头丢掉（实测 `temp.ch[i] = A->ch[i]` 全被扔）。 */
        const curTo = toLayer.data?.values || [];
        const curFrom = fromLayer.data?.values || [];
        const prev = history.length ? history[history.length - 1] : null;
        const prevTo = (prev && prev.get(toLayer.title)) || null;
        if (prevTo && prevTo.length && /^ch$/i.test(tailName(toLayer.title))) {
          let pushed = 0;
          for (let k = 0; k < curTo.length && pushed < 3; k += 1) {
            if (k < prevTo.length && prevTo[k] === curTo[k]) continue;
            let fromIndex = null;
            for (let m = 0; m < curFrom.length; m += 1) {
              if (curFrom[m] === curTo[k]) { fromIndex = m; break; }
            }
            if (fromIndex == null) continue;
            flows.push({ from: { array: fromLayer.title, index: fromIndex }, to: { array: toLayer.title, index: k } });
            pushed += 1;
          }
          if (pushed) continue;
        }
        /* 多维数组是矩阵层、不是数组层；这里只处理最内层下标（数组元素） */
        const toExpr = lhs.indices[lhs.indices.length - 1];
        const fromExpr = rhs.indices[rhs.indices.length - 1];
        const cellsOf = (layer) => (layer?.data?.values?.length ?? 0);
        /* ① 先走原来的"按源码下标直接求值"这条老路（`post[pn] = ops[top - 1]` 这类靠它精确到格），
           但下标必须落在格子范围内；越界（循环变量是脏值 4221928 这种）就交给 ② 帧差反推。 */
        const toOld = resolveIndex(toExpr, toLayer, toLayer.data?.indexBase ?? 0, step.scalars);
        const fromOld = resolveIndex(fromExpr, fromLayer, fromLayer.data?.indexBase ?? 0, step.scalars);
        /* 字符数组（`ch`）的下标必须落在格子里 —— 循环头变量常常是脏值，要交给帧差反推；
           其它数组（栈/队列等）保持原来的"按源码下标取值"精确行为。 */
        const isCharFlow = /^ch$/i.test(tailName(toLayer.title));
        const inRange = (value, layer) => Number.isInteger(value) && value >= 0
          && (isCharFlow ? value < cellsOf(layer) : true);
        if (inRange(toOld, toLayer) && inRange(fromOld, fromLayer)) {
          if (writtenCell(fromLayer, fromOld)) {
            flows.push({ from: { array: fromLayer.title, index: fromOld }, to: { array: toLayer.title, index: toOld } });
          }
          continue;
        }
        /* 下标求值：循环体那一行常常"这一帧的标量已经越过游标"（收尾帧 i == 格数），
           只看当前步就会把整条流向丢掉。这里回看同一行的前几步取第一个有效下标。 */
        const here = steps.indexOf(step);
        const resolveWithHistory = (expr, layer, base) => {
          for (let back = 0; back <= 4; back += 1) {
            const probe = steps[here - back];
            if (!probe) break;
            if (back > 0 && probe.lineId !== step.lineId) break;
            const value = resolveIndex(expr, layer, base, probe.scalars);
            if (Number.isInteger(value) && value >= 0 && value <= cellsOf(layer)) return value;
          }
          return null;
        };
        const toIndexRaw = resolveWithHistory(toExpr, toLayer, toLayer.data?.indexBase ?? 0);
        const fromIndexRaw = resolveWithHistory(fromExpr, fromLayer, fromLayer.data?.indexBase ?? 0);
        if (toIndexRaw == null || fromIndexRaw == null) continue;
        /* 下标允许"等于格数"（收尾帧的 top+1 这类），夹回最后一格而不是把整条流向丢掉。 */
        const clamp = (value, layer) => Math.max(0, Math.min(value, cellsOf(layer) - 1));
        const toIndex = clamp(toIndexRaw, toLayer);
        const fromIndex = clamp(fromIndexRaw, fromLayer);
        if (!writtenCell(fromLayer, fromIndex)) continue;            // 来源格还没写过 → 没东西可搬
        flows.push({ from: { array: fromLayer.title, index: fromIndex }, to: { array: toLayer.title, index: toIndex } });
      }
    }

    for (const layer of layers) {
      const layerCompares = compares.get(layer.title);
      const swap = swaps.get(layer.title);
      const layerFlows = flows.filter((flow) => flow.from.array === layer.title || flow.to.array === layer.title);
      if (!layerCompares && !swap && !layerFlows.length) continue;
      layer.roles = { ...(layer.roles || {}) };
      if (layerCompares) layer.roles.compares = layerCompares;
      if (swap) layer.roles.swaps = [swap];
      if (layerFlows.length) layer.roles.flows = layerFlows;
    }
    step.compares = [...compares.entries()].flatMap(([title, items]) => items.map((item) => ({ array: title, ...item })));
    step.swaps = [...swaps.entries()].map(([title, [i, j]]) => ({ array: title, i, j }));
    step.flows = flows;

    history.push(snapshot);
    if (history.length > 4) history.shift();
  }
  return list;
}

/**
 * 结构层的**跨步差分**：这一步比上一步多出来的东西。全部来自运行期事实。
 *
 *   moved      指针挪位置了。按**地址**比（`p` 这一步指 A、上一步指 B），
 *              不看层里的 n0/n1 —— 每层的结点编号是从"该指针自己"开始编的，
 *              `p` 在它自己那层里永远是 n0，只有地址能看出它动了。
 *              还要求两步在**同一个函数、同一层递归**里：递归里同名的 `p` 是不同实例，
 *              跨帧比会把"返回上一层"误报成"指针移动"。
 *   changed    结点的值这一步变了（按地址对齐，插入/删除导致序号移位不会误报）
 *   allocated  这一步（或上一步）malloc 出来、现在能在结构里看到的结点
 *   freedCount 这一步 free 掉的堆块数（结点已经不在层里，只能报数）
 */
export function annotateStructureSteps(steps) {
  const list = Array.isArray(steps) ? steps : [];
  let previous = null;
  /* 最近三步的数组写入（@ds tree: 找当前节点用；写入的新值会晚一两帧才采到） */
  const writeWindow = [];
  let writeStep = -1;
  for (const step of list) {
    const frames = step.call ? step.call.name + '#' + step.call.depth : '';
    const beforeFrames = previous?.call ? previous.call.name + '#' + previous.call.depth : '';
    /* 上一步/这一步 malloc 出来的地址：结点"刚申请出来"的那一两帧才算新申请 */
    const recentAlloc = new Set([...(previous?.alloc || []), ...(step.alloc || [])]);
    for (const layer of step.layers || []) {
      if (layer.style !== 3 && layer.style !== 9 && layer.style !== 10) continue;
      const nodes = layer.data?.nodes || [];
      const idByAddr = new Map(nodes.filter(node => node.addr != null).map(node => [node.addr, node.id]));
      const roles = { ...(layer.roles || {}) };

      /* ① 指针移动（跨步、同帧、两端都还在本层里） */
      if (previous && frames && frames === beforeFrames) {
        const moved = [];
        for (const [name, addr] of step.ptrTargets || new Map()) {
          if (!previous.ptrTargets?.has(name)) continue;
          const beforeAddr = previous.ptrTargets.get(name);
          if (beforeAddr === addr) continue;
          const from = idByAddr.get(beforeAddr);
          const to = idByAddr.get(addr);
          if (!from || !to || from === to) continue;
          const label = String(name).startsWith('this:') ? 'this' : String(name);
          moved.push({ name: label, from, to });
        }
        if (moved.length) roles.moved = moved;
      }

      /* ② 结点值变了（同一块地址上的 label 变了） */
      const before = previous?.layers?.find(item => item.id === layer.id);
      if (before) {
        const beforeLabel = new Map((before.data?.nodes || [])
          .filter(node => node.addr != null)
          .map(node => [node.addr, String(node.label ?? node.value ?? '')]));
        const changed = [];
        for (const node of nodes) {
          if (node.addr == null) continue;
          if (!beforeLabel.has(node.addr)) continue;
          if (beforeLabel.get(node.addr) !== String(node.label ?? node.value ?? '')) changed.push(node.id);
        }
        if (changed.length) roles.changed = changed;
      }

      /* ③ 本步新申请的结点：既要"刚 malloc"（本步或上一步的 H|A），
         又要**这一步才第一次画出来**（否则同一个结点会连着两帧都标"新申请"） */
      if (recentAlloc.size) {
        const visibleBefore = new Set((before?.data?.nodes || [])
          .filter(node => node.addr != null)
          .map(node => node.addr));
        const allocated = nodes
          .filter(node => node.addr != null && recentAlloc.has(node.addr) && !visibleBefore.has(node.addr))
          .map(node => node.id);
        if (allocated.length) roles.allocated = allocated;
      }

      /* ④ 这一步把哪个孩子指针置空了（`p->lchild = NULL`）：
            指针名要能对上一个地址、那个地址还要在本层里，才画空槽 —— 对不上就不画。 */
      if ((step.cleared || []).length) {
        const clearedList = [];
        for (const entry of step.cleared) {
          const addr = step.ptrTargets?.get(entry.name);
          if (addr == null) continue;
          const node = idByAddr.get(addr);
          if (!node) continue;
          clearedList.push({ node, side: entry.side, field: entry.field, name: entry.name });
        }
        if (clearedList.length) roles.cleared = clearedList;
      }

      /* ⑤ 数组里放树（`@ds tree:`）：当前节点 = 最近几笔写入里、**这一步已经画出来**的那一格。
            为什么要回看几步：`used[i] = 1` 写完，数组的新值要到后面某个快照才被采到，
            结点才会出现；只看本步会正好错过"结点刚落下"的那一帧。 */
      if (String(layer.id || '').startsWith('tree-arr:') && !roles.cursor) {
        const recent = [...writeWindow].reverse();
        for (const write of recent) {
          const node = idByAddr.get(-1 - write.index);
          if (!node) continue;
          const label = String(write.array) + '[' + write.index + ']';
          roles.cursor = { name: label, label, node };
          break;
        }
      }
      /* ⑥ 数组里放树：这一步"第 k 号位置没结点了" → 在**父亲**那一侧画 ∅ 空槽。
            依据只有前后两帧的结点集合差 + 完全二叉树的下标关系（父 = k/2 或 (k-1)/2）；
            父亲自己也没了就不画（端点对不上，不硬画）。 */
      if (String(layer.id || '').startsWith('tree-arr:') && before) {
        const nowIds = new Set(nodes.map((node) => node.id));
        const beforeIds = new Set((before.data?.nodes || []).map((node) => node.id));
        const gone = [...beforeIds].filter((id) => !nowIds.has(id));
        const clearedList = [...(roles.cleared || [])];
        const baseOfLayer = Number(layer.props?.indexBase) || 0;
        for (const id of gone) {
          const index = Number(String(id).replace(/^t/, ''));
          if (!Number.isInteger(index)) continue;
          const parent = baseOfLayer === 1 ? Math.floor(index / 2) : Math.floor((index - 1) / 2);
          if (!Number.isInteger(parent) || parent < 0 || !nowIds.has('t' + parent)) continue;
          const isLeft = baseOfLayer === 1 ? index % 2 === 0 : (index - 1) % 2 === 0;
          const side = isLeft ? 'left' : 'right';
          if (clearedList.some((item) => item.node === 't' + parent && item.side === side)) continue;
          clearedList.push({ node: 't' + parent, side, field: '位置 ' + index, name: '' });
        }
        if (clearedList.length) roles.cleared = clearedList;
      }

      /* ⑦ 邻接矩阵折出来的图：这一步**新连上的那条边** → 当前边（并把起点当当前顶点）。
            依据是前后两帧的边集合差：`AddEdge(i, j)` 那一步矩阵里就多出 (i, j) 这条边。
            删除边（写 0）不点亮"当前边"，只让图自己少一条线。 */
      if (String(layer.id || '').startsWith('graph-') && before) {
        const beforeEdges = new Set((before.data?.edges || []).map((edge) => edge.from + '>' + edge.to));
        const addedEdges = (layer.data?.edges || []).filter((edge) => !beforeEdges.has(edge.from + '>' + edge.to));
        if (addedEdges.length) {
          const fromNode = nodes.find((node) => node.id === addedEdges[0].from);
          roles.activeEdge = { from: addedEdges[0].from, to: addedEdges[0].to };
          /* `fromEdge: true` 是"这条 cursor 不是源码里的指针，而是从这条新边推出来的"。
             前端据此**不把它算进「游标到过」**：建图阶段写几条边不等于把顶点走了一遍，
             否则一张 4 顶点的图刚建完就已经全绿，颜色再没有信息（用户 2026-11-30 反馈）。 */
          roles.cursor = { name: 'v', label: String(fromNode?.label ?? addedEdges[0].from), node: addedEdges[0].from, fromEdge: true };
        }
      }

      /* ⑧ 顶点上那个"每顶点一个值"的数组（`color[u]` 三色标记、`dist[u]` 距离…）这一步被写了 →
             本步改动的顶点。依据只有一条：`W` 事件写了哪个下标（`color[u] = 1` 那一步）。
             顶点下方的小字因此会变，图视图据此把**这一步在动的那个顶点**点亮，
             免得整段深搜只有一片早就绿了的顶点、看不出本步在哪儿。 */
      if (String(layer.id || '').startsWith('graph-')) {
        const valueName = layer.data?.vertexValues?.name;
        if (valueName) {
          for (const write of step.writes || []) {
            if (write.array !== valueName) continue;
            const node = nodes.find((item) => item.id === 'g' + Number(write.index));
            if (!node) continue;
            roles.focusVertex = { node: node.id, name: String(valueName), value: String(node.sub ?? '') };
            break;
          }
        }
      }
      layer.roles = roles;
    }
    /* ④ 本步释放了几块内存（结点已不在层里，只能报数） */
    const freed = (step.free || []).length;
    if (freed) {
      for (const layer of step.layers || []) {
        if (layer.style !== 3 && layer.style !== 9 && layer.style !== 10) continue;
        layer.roles = { ...(layer.roles || {}), freedCount: freed };
      }
    }
    /* 更新写入窗口：只保留最近三步，老的滚掉 */
    writeStep += 1;
    for (const write of step.writes || []) writeWindow.push({ ...write, step: writeStep });
    while (writeWindow.length && writeStep - writeWindow[0].step >= 3) writeWindow.shift();
    previous = step;
  }
  return list;
}

/**
 * 这一步有没有"把某个孩子指针置空"：`p->lchild = NULL;`、`p.rchild = nullptr;`、`p->next = 0;`
 *
 * 为什么单独认这三种写法：置空在画面上是"**什么都没发生**"（那个孩子本来就没画），
 * 于是 `p->lchild = NULL; p->rchild = NULL;` 这两步看起来像卡住了。认出来之后，
 * 渲染端会在结点对应的一侧画一个虚线空槽 ∅，让"这里现在确定是空的"看得见。
 *
 * 字段名只认结构里那套指针字段（与插桩识别左右孩子/后继用的是同一组名字），
 * 数值只认 NULL / nullptr / 0 —— `= 0` 只在字段名确实是指针字段时才接受，
 * 免得把 `cnt = 0` 这种计数清零当成置空。
 */
const POINTER_FIELD_SIDE = [
  [/^(left|lchild|llink|lc)$/i, 'left'],
  [/^(right|rchild|rlink|rc)$/i, 'right'],
  [/^(next|link|succ)$/i, 'next'],
  [/^(prev|prior)$/i, 'prev'],
];

export function clearedPointersOf(lineText) {
  const text = String(lineText || '').replace(/\/\/[^\n]*/g, ' ');
  const out = [];
  for (const match of text.matchAll(/([A-Za-z_]\w*)\s*(?:->|\.)\s*([A-Za-z_]\w*)\s*=\s*(NULL|nullptr|0)\b/g)) {
    const [, name, field, value] = match;
    const hit = POINTER_FIELD_SIDE.find(([pattern]) => pattern.test(field));
    if (!hit) continue;
    /* `= 0` 会被普通计数命中，所以字段名必须是指针字段（上面已判）——这里再确认一次只收 0/NULL */
    if (!/^(NULL|nullptr|0)$/i.test(value)) continue;
    out.push({ name, field, side: hit[1] });
  }
  return out;
}

/**
 * 源码里的**结构标注**：`// @ds tree: data, used, base=1, n=16`
 *
 * 为什么需要它：顺序存储的树在内存里就是"一个装着值的普通数组 + 一个标记哪些位置有结点的数组"，
 * 和普通数组在事件层面**完全一样**（一点指针关系都没有）。引擎不猜结构，
 * 所以"数组里放着树"这种写法要用一行注释显式声明：
 *   `@ds tree: <值数组>[, <存在标记数组>][, base=0|1][, n=格子数]`
 *     base  根的编号：0 → 孩子是 2i+1 / 2i+2；1 → 孩子是 2i / 2i+1（教材里 1 号位当根）
 *     n     数组实际格子数（不写就用数组层的长度；插桩按 24 格采样，垃圾格可能被算成结点）
 * 声明之后，折叠层会多出一张树形层，treeviz 就按树画。
 */
export function dsAnnotationsOf(sourceLines) {
  const trees = [];
  for (const line of sourceLines || []) {
    const text = String(line ?? '');
    const match = /@ds\s+tree\s*:\s*([^\n*]+)/i.exec(text);
    if (!match) continue;
    const pieces = match[1].split(',').map((piece) => piece.trim());
    /* 只收形如 `名字` 的片段：注释后面常接着中文说明，不能当数组名 */
    const names = pieces.filter((piece) => /^[A-Za-z_]\w*(?:\.\w+)?$/.test(piece));
    if (!names.length) continue;
    const numberOf = (key) => {
      /* 允许片段后面还跟着说明文字（`n=16 ← 十六格`），只取等号后的整数 */
      for (const piece of pieces) {
        const hit = new RegExp('^' + key + '\\s*=\\s*(-?\\d+)', 'i').exec(piece);
        if (hit) {
          const value = Number(hit[1]);
          if (Number.isFinite(value)) return value;
        }
      }
      return null;
    };
    const base = numberOf('base');
    const size = numberOf('n');
    const entry = {
      value: names[0],
      presence: names[1] || null,
      base: Number.isInteger(base) && base >= 0 ? base : 0,
      size: Number.isInteger(size) && size > 0 ? size : null,
    };
    if (!trees.some((item) => item.value === entry.value && item.presence === entry.presence && item.base === entry.base)) trees.push(entry);
  }
  /* 两种写法：
       ① `@ds graph: <顶点名数组>, <矩阵名>[, directed|undirected]` —— 邻接矩阵认不成图时靠它；
       ② `@ds graph: heads = hA, hB, hC, hD` —— 邻接表：顶点就是这几个链头（顺序即编号 0..n-1） */
  const graphs = [];
  for (const line of sourceLines || []) {
    const text = String(line ?? '');
    const match = /@ds\s+graph\s*:\s*([^\n*]+)/i.exec(text);
    if (!match) continue;
    const tail = match[1];
    const directedFlag = /\b(directed|undirected)\b/i.exec(tail);
    const directed = directedFlag ? /^directed$/i.test(directedFlag[1]) : undefined;
    const headsMatch = /heads\s*=\s*([^\n*]+)/i.exec(tail);
    if (headsMatch) {
      const heads = headsMatch[1].split(/[,，\s]+/).map((piece) => piece.trim())
        .filter((piece) => /^[A-Za-z_]\w*$/.test(piece));
      if (heads.length >= 2 && !graphs.some((item) => item.heads && item.heads.join() === heads.join())) {
        graphs.push({ heads, matrix: null, vertices: null, directed });
      }
      continue;
    }
    const pieces = tail.split(',').map((piece) => piece.trim());
    const names = pieces.filter((piece) => /^[A-Za-z_]\w*(?:\.\w+)?$/.test(piece));
    if (!names.length) continue;
    const entry = {
      matrix: names[names.length - 1],
      vertices: names.length > 1 ? names[0] : null,
      directed,
    };
    if (!graphs.some((item) => item.matrix === entry.matrix && item.vertices === entry.vertices)) graphs.push(entry);
  }
  return { trees, graphs };
}

/** 取某一步里指定名字的数组层（style 1/5/6/7） */
function arrayLayerNamed(layers, name) {
  return (layers || []).find((layer) => [1, 5, 6, 7].includes(layer.style)
    && String(layer.title ?? '') === name) || null;
}


/**
 * 把一个数组层按**完全二叉树**折成树形层。
 *
 * 下标关系由标注决定（base=0 → 2i+1 / 2i+2；base=1 → 2i / 2i+1），不是引擎猜的。
 * 哪些位置有结点：有标记数组就听它的；没有就把 `?` / 空置当没有。
 * 范围用标注的 n（不写就用数组层长度）——插桩采样出来的越界垃圾格不会被算成结点。
 */
function treeLayerFromArray(layers, annotation, stepWrites = null, recentWrites = null) {
  const valueLayer = arrayLayerNamed(layers, annotation.value);
  if (!valueLayer) return null;
  const presenceLayer = annotation.presence ? arrayLayerNamed(layers, annotation.presence) : null;
  const labels = valueLayer.data?.labels ?? [];
  const values = valueLayer.data?.values ?? [];
  const presence = presenceLayer?.data?.values ?? null;
  const base = annotation.base ?? 0;
  const total = annotation.size ?? Math.max(labels.length, values.length);
  if (!total) return null;
  const exists = (index) => {
    if (index < 0 || index >= total) return false;
    /* 标记数组就是"这个位置有没有结点"：只认 1。未初始化内存里的垃圾值（0x3F3F3F3F、
       1061109567 这种）不是 1，也就不会被当成结点画出来。 */
    if (presence && index < presence.length) return Number(presence[index]) === 1;
    const label = labels[index];
    return label !== undefined && label !== null && label !== '?' && label !== '空置' && String(label).trim() !== '';
  };
  /* base=1 的写法里 0 号位不用（教材从 1 开始编号），从 base 开始扫，别把 0 号位算成结点 */
  const kidsOf = (index) => (base === 1 ? [index * 2, index * 2 + 1] : [index * 2 + 1, index * 2 + 2]);
  if (process.env.DEBUG_DS) console.log('[tree-arr]', annotation.value, 'stepWrites=', stepWrites ? [...stepWrites.entries()].map(([k,v])=>k+':'+[...v].join('|')).join(' ') : 'null', 'recent=', recentWrites ? [...recentWrites.entries()].map(([k,v])=>k+':'+[...v].join('|')).join(' ') : 'null');
  const nodes = [];
  for (let index = base; index < total; index += 1) {
    if (!exists(index)) continue;
    const [left, right] = kidsOf(index);
    nodes.push({
      id: 't' + index,
      label: String(labels[index] ?? values[index] ?? index),
      /* 孩子必须比自己大（完全二叉树的下标关系），既挡住 0 号位自环，也挡住脏数据 */
      left: left > index && exists(left) ? 't' + left : undefined,
      right: right > index && exists(right) ? 't' + right : undefined,
      value: values[index] === null || values[index] === undefined ? undefined : String(values[index]),
      /* 合成"身份"：这些结点在堆上并不存在，但"这个结点的值这一步变了没"这类跨步比对
         需要一个稳定键。用负数，跟真实堆地址（正整数）绝不会撞。 */
      addr: -1 - index,
    });
  }
  if (!nodes.length) return null;
  const ids = new Set(nodes.map((node) => node.id));
  const children = new Set(nodes.flatMap((node) => [node.left, node.right]).filter(Boolean));
  const roots = nodes.filter((node) => !children.has(node.id)).map((node) => node.id).slice(0, 1);
  /* 「当前节点」从哪来（都不用猜，全是运行期事实）：
     ① 数组下标游标（`i` 这类）指到哪一格 → 就是哪个结点；
     ② 没有游标时用**这一步真正改动的那一格**（数组层的 focus1）——
        `SeqSet(data, used, 1, 'A')` 这类"直接用常量下标"的写法靠它点亮当前结点。 */
  const roles = {};
  const mapped = (valueLayer.roles?.pointers ?? [])
    .filter((pointer) => Number.isInteger(pointer.index))
    .map((pointer) => ({ id: pointer.id, label: pointer.label ?? pointer.id, node: 't' + pointer.index }))
    .filter((pointer) => ids.has(pointer.node));
  if (mapped.length) {
    roles.pointers = mapped;
    roles.cursor = { name: mapped[0].label, label: mapped[0].label, node: mapped[0].node };
  } else {
    /* 没有下标游标时，用「这一步真正写的那一格」当当前节点。
       优先级：标记数组的写入（`used[i] = 1` —— 结点正是在这一步出现的）→ 值数组的写入。
       W 事件比数组层的 focus1 可靠：focus 每次 S 都会被清掉，只有"同一步里还有别的快照"才留得住。 */
    const candidates = [];
    for (const writes of [stepWrites, recentWrites]) {
      if (!writes) continue;
      for (const name of [annotation.presence, annotation.value]) {
        if (!name) continue;
        for (const index of writes.get(name) || []) candidates.push(index);
      }
    }
    for (const item of [presenceLayer?.roles?.focus1?.[0], valueLayer.roles?.focus1?.[0]]) {
      if (Number.isInteger(item)) candidates.push(item);
    }
    const focus = candidates.find((index) => Number.isInteger(index) && ids.has('t' + index));
    if (Number.isInteger(focus)) {
      const label = annotation.value + '[' + focus + ']';
      roles.cursor = { name: label, label, node: 't' + focus };
    }
  }
  return {
    id: 'tree-arr:' + annotation.value,
    title: annotation.value + '（顺序存储）',
    style: 9,
    /* indexBase：这个数组从几号位开始编号（0 或 1）——跨步差分算"父结点 / 左右侧"要用 */
    props: { layout: 'canvas', levelGap: 84, siblingGap: 26, indexBase: base },
    data: {
      name: annotation.value + '（顺序存储）',
      nodes,
      roots,
      edgeTags: {},
      threads: [],
      extraEdges: null,
      levels: null,
      truncatedChildren: 0,
    },
    roles,
  };
}

export function buildLayerRun({ trace, sourceLines = [], preludeLines = 0, statics = [] } = {}) {
  const events = trace?.events || [];
  const model = emptyModel();
  model.indexNames = indexNamesOf(sourceLines);
  /* 原始源码文本：判定"循环队列（取模）/顺序队列"用，避免把层次遍历那种队列说成循环队列 */
  model.sourceText = (sourceLines || []).join('\n');
  model.arrayIndexVars = arrayIndexVarsOf(sourceLines);
  model.charBase = charBaseOf(sourceLines);
  /* 结构标注（`@ds tree:`）：顺序存储的树在事件层看不出来，只能靠源码声明 */
  const dsAnnotations = dsAnnotationsOf(sourceLines);
  model.dsTrees = dsAnnotations.trees;
  model.dsGraphs = dsAnnotations.graphs;
  /* 每个数组被哪些变量当下标用过：顶点上的同伴数组（color[]/dist[]）靠它判断`r
     是不是和矩阵同一批顶点（同一下标变量）。 */
  model.indexVarsByArray = indexVarsByArrayOf(sourceLines);
  const openDump = new Map();        // var → {nodes: Map(idx→node), shape, root}
  /* 运行期堆账本（H|A|地址|大小 / H|F|地址）：只用来判断"这个结点地址是不是真在堆上"，
     剔掉 malloc 之后还没赋值的孩子指针造成的幽灵结点，以及已经 free 掉却还被旧指针指着的结点
     （见 LE 分支）。 */
  const heap = new Map();
  const freed = new Set();
  const scalars = new Map();         // 标量快照（top / n / len …），用来裁数组的"实际长度"
  const steps = [];
  const families = new Set();
  let lastLine = null;

  const toUserLine = (engineLine) => {
    const line = Number(engineLine) - preludeLines;
    return Number.isInteger(line) && line >= 1 && line <= (sourceLines.length || Infinity) ? line : null;
  };
  /* 本步状态变了就重取快照：一次 dump 会分好几条事件到达（N 标签 / NM 槽位与地址 / NE 边），
     漏刷新会画出"结点有了但还没标签/槽位"的中间态。 */
  const touch = () => {
    const step = steps[steps.length - 1];
    if (step) {
      step.layers = snapshotLayers(model, statics, scalars);
      step.scalars = new Map(scalars);
      step.ptrTargets = new Map(model.ptrVars);
    }
  };
  /* 指针位置每 dump 完一轮就同步到当前这一步：S 事件只是"即将执行"，指针值要等 dump 才知道。
     跨步比"指针挪到哪了"必须用**本步 dump 之后**的位置，否则永远差一步。 */
  const syncPointers = () => {
    const step = steps[steps.length - 1];
    if (step) step.ptrTargets = new Map(model.ptrVars);
  };

  for (const event of events) {
    const kind = event[0];
    if (kind === 'S') {
      /* 每个 S 都是一步：把当前模型快照下来（S = "即将执行这一行"，快照就是执行前的状态）。
         顺带清掉上一步的"聚焦元素" —— 聚焦表示"这一步写了谁"，不该跨步残留。 */
      for (const entry of model.arrays.values()) entry.focus = null;
      lastLine = toUserLine(event[1]);
      /* 这一行要执行了：记住它 —— 指针/游标只从这一行的变量里取（见 cursorNamesOf） */
      const lineText = lastLine == null ? '' : sourceLines[lastLine - 1];
      model.lineCursors = cursorNamesOf(lineText, model.indexNames);
      /* 「当前节点」的判据：这一行写了哪些标识符（剥掉注释与字符串后再取） */
      model.lineText = lineText ?? '';
      model.lineIdents = identifiersOf(lineText);
      /* 本步的堆动作（谁被 malloc / free 了）与调用栈位置，都在 S 处清零重记 */
      model.stepAlloc = [];
      model.stepFree = [];
      /* 写入标记滚动一格：`used[i] = 1` 写完，结点要到下一步才出现，
         树得凭"上一步写了哪一格"把它点亮 */
      model.recentWrites = model.stepWrites || new Map();
      model.stepWrites = new Map();
      const layers = snapshotLayers(model, statics, scalars);
      /* 标量快照也留一份：跨结构赋值要靠它把 `post[pn] = ops[top - 1]` 里的
         `pn` / `top - 1` 算出**确切下标**（只看层的指针拿不到栈自己的 top） */
      steps.push({
        stepIndex: steps.length,
        lineId: lastLine == null ? null : String(lastLine),
        layers,
        scalars: new Map(scalars),
        note: '',
        engineLine: event[1],
        /* 这一步执行时所在的函数与调用深度（来自 E/X 事件）：递归类代码的"我在第几层" */
        call: callInfoOf(model),
        /* 这一步 malloc / free 掉的地址（HA/HF 事件直接追加到"当前这一步"上） */
        alloc: [],
        free: [],
        /* 各指针变量这一刻指向的地址：跨步比一下就知道"指针挪到哪去了"。
           注意不能拿层里的 n0/n1 比 —— 每层的结点编号是**从该指针自己开始**编的，
           所以 `p` 在它自己那层里永远是 n0，只有按地址比才看得见移动。 */
        ptrTargets: new Map(model.ptrVars),
        /* 这一步"把哪个孩子指针置空了"（`p->lchild = NULL`）：渲染端据此画空槽 ∅ */
        cleared: clearedPointersOf(lineText),
        /* 这一步写了哪些数组的哪一格（W 事件往这里追加）：@ds tree 折出来的树靠它点亮当前节点 */
        writes: [],
      });
      continue;
    }
    if (kind === 'V') {
      const [, line, name, typeTag, value] = event;
      const matrix = MATRIX_ELEMENT_RE.exec(String(name || ''));
      const element = matrix ? null : ARRAY_ELEMENT_RE.exec(String(name || ''));
      const refresh = () => {
        /* 值/标量都是本步的状态：谁来都得重取快照，否则"指针位置"会落后这一步 */
        const step = steps[steps.length - 1];
        if (step && line === step.engineLine) {
          step.layers = snapshotLayers(model, statics, scalars);
          step.scalars = new Map(scalars);
        }
      };
      if (matrix) {
        /* 二维数组：按 (行,列) 存格子，最后折成一个 style 2 矩阵层 */
        const [, base, rowText, colText] = matrix;
        const r = Number(rowText);
        const c = Number(colText);
        if (r >= MAX_NODES || c >= MAX_NODES) continue;
        const num = Number(value);
        const entry = model.matrices.get(base) || { cells: new Map(), maxR: 0, maxC: 0, focus: null };
        const key = r + ',' + c;
        if (entry.cells.get(key) !== num && Number.isFinite(num) && !entry.focus) entry.focus = key;
        entry.cells.set(key, Number.isFinite(num) ? num : 0);
        if (typeTag === 'c') entry.chars = true;
        entry.maxR = Math.max(entry.maxR, r);
        entry.maxC = Math.max(entry.maxC, c);
        model.matrices.set(base, entry);
        families.add('matrix');
        refresh();
        continue;
      }
      if (!element) {
        /* 标量：top / n / len / size 这些是"数组实际用了多少格"的线索（栈/队列全靠它定边界）；
           游标（i / j / cur 的下标位置）也是从这里来的 */
        const num = Number(value);
        if (Number.isFinite(num)) scalars.set(String(name), num);
        refresh();
        continue;
      }
      const [, base, idxText] = element;
      const index = Number(idxText);
      if (index >= MAX_NODES) continue;
      const entry = model.arrays.get(base) || { values: [], focus: null, written: new Set(), seen: new Set() };
      while (entry.values.length <= index) entry.values.push(null);
      const num = Number(value);
      if (entry.values[index] !== num && Number.isFinite(num) && entry.focus == null) entry.focus = index;   // 记本步第一个变化的元素
      /* 值变了 = 一定被写过（第一次观测不算：那只是"首次看到"）。
         真正的写入事实来自 W 事件；这里作为补充（`*p = …`、函数里改内存等抓不到目标的写入）。 */
      if (entry.seen.has(index) && entry.values[index] !== num && Number.isFinite(num)) {
        entry.written.add(index);
        entry.writtenMax = Math.max(entry.writtenMax ?? -1, index);
      }
      entry.seen.add(index);
      entry.values[index] = Number.isFinite(num) ? num : 0;
      /* 字符数组：类型标记 'c' 来自声明（char），据此把格子显示成字符而不是 104/101/108；
         指针数组 'p' 里是**地址**（`HNode* bucket[7]`），不是数据 —— 不能当数值数组画 */
      if (typeTag === 'c') entry.chars = true;
      if (typeTag === 'p') entry.addrOnly = true;
      model.arrays.set(base, entry);
      families.add('array');
      refresh();
      continue;
    }
    if (kind === 'I') {
      /* 声明记录：
         shape '0' = 声明时没有初始化器 → 写之前都是未知；
         shape '1'/'2' = 声明时就带初始化器 → 每格都已有值（合法的大整数必须原样显示）。 */
      const [, , name, shape, aText, bText] = event;
      const base = String(name || '');
      if (String(shape) === '0') {
        const entry = model.arrays.get(base) || { values: [], focus: null, written: new Set(), seen: new Set() };
        entry.uninit = true;
        model.arrays.set(base, entry);
        const mat = model.matrices.get(base) || { cells: new Map(), maxR: 0, maxC: 0, focus: null, written: new Set() };
        mat.uninit = true;
        model.matrices.set(base, mat);
      } else if (String(shape) === '1' || String(shape) === '3') {
        const n = Number(aText);
        if (Number.isFinite(n) && n >= 0) {
          const entry = model.arrays.get(base) || { values: [], focus: null, written: new Set(), seen: new Set() };
          entry.initLen = Math.max(entry.initLen ?? 0, Math.min(n, MAX_NODES));
          /* shape 3 = 字符串字面量初始化：只有这种才允许把尾部 '\0' 当"字符串结束"裁掉 */
          if (String(shape) === '3') entry.stringInit = true;
          model.arrays.set(base, entry);
        }
      } else if (String(shape) === '2') {
        const rows = Number(aText);
        const cols = Number(bText);
        if (Number.isFinite(rows) && Number.isFinite(cols)) {
          const entry = model.matrices.get(base) || { cells: new Map(), maxR: 0, maxC: 0, focus: null, written: new Set() };
          entry.initR = Math.max(entry.initR ?? 0, Math.min(rows, MAX_NODES));
          entry.initC = Math.max(entry.initC ?? 0, Math.min(cols, MAX_NODES));
          model.matrices.set(base, entry);
          families.add('matrix');
        }
      }
      touch();
      continue;
    }
    if (kind === 'W') {
      /* 写入标记：`a[i] = …` / `g[i][j] = …`（插桩在语句前面发的，下标是写入前的值）。
         这是"哪些格子真的有数据"的**事实**来源 —— 裁剪与"未初始化"判断都只认它和长度线索。 */
      const [, , name, aText, bText] = event;
      const base = String(name || '');
      const a = Number(aText);
      if (a >= MAX_NODES) continue;
      if (bText === undefined) {
        const entry = model.arrays.get(base) || { values: [], focus: null, written: new Set(), seen: new Set() };
        entry.written.add(a);
        entry.writtenMax = Math.max(entry.writtenMax ?? -1, a);
        model.arrays.set(base, entry);
        /* 本步写了这个数组的哪一格：`@ds tree:` 折出来的树靠它点亮"当前节点"
           （数组层的 focus1 只在某些快照里留得住，写入标记更可靠）。 */
        const writes = model.stepWrites || (model.stepWrites = new Map());
        const bucket = writes.get(base) || new Set();
        bucket.add(a);
        writes.set(base, bucket);
        /* 同时记到"这一步"上：跨步差分（annotateStructureSteps）算"当前节点"时要用 */
        const currentStep = steps[steps.length - 1];
        if (currentStep) (currentStep.writes || (currentStep.writes = [])).push({ array: base, index: a });
      } else {
        const b = Number(bText);
        if (b >= MAX_NODES) continue;
        const entry = model.matrices.get(base) || { cells: new Map(), maxR: 0, maxC: 0, focus: null, written: new Set() };
        entry.written.add(a + ',' + b);
        model.matrices.set(base, entry);
        families.add('matrix');
      }
      touch();
      continue;
    }
    if (kind === 'E') {
      /* 进入函数：E|depth|函数名。调用栈只用来回答"这一步在第几层递归、在哪个函数里"。 */
      const fn = String(event[2] || '?');
      model.callStack = [...(model.callStack || []).slice(0, Math.max(0, Number(event[1]) - 1)), fn];
      continue;
    }
    if (kind === 'X') {
      model.callStack = (model.callStack || []).slice(0, Math.max(0, (model.callStack || []).length - 1));
      continue;
    }
    if (kind === 'HA') {
      /* 堆分配：地址 + 大小。既用来判断"结点地址是否可信"（见 LE 分支），
         也用来标"这一步新申请了哪个结点"。 */
      const addr = Number(event[1]);
      const size = Number(event[2]);
      if (Number.isFinite(addr) && Number.isFinite(size) && size > 0) {
        heap.set(addr, size);
        freed.delete(addr);          // 同一块被重新分配：不再是"已释放"的地址
        (model.stepAlloc || (model.stepAlloc = [])).push(addr);
        const current = steps[steps.length - 1];
        if (current) (current.alloc || (current.alloc = [])).push(addr);
      }
      continue;
    }
    if (kind === 'HF') {
      const addr = Number(event[1]);
      if (Number.isFinite(addr)) {
        heap.delete(addr);
        freed.add(addr);
        (model.stepFree || (model.stepFree = [])).push(addr);
        const current = steps[steps.length - 1];
        if (current) (current.free || (current.free = [])).push(addr);
      }
      continue;
    }
    if (kind === 'L') {
      /* 第 7 个字段 = 关键字字段的类型标记：'c' 表示它是 char（插桩从字段声明读出来的，
         见 avctrace.h 的 __avc_lc）。没有它，二叉树里的 'A' 只能画成 65。 */
      const [, name, idxText, key, ptr, more, typeTag] = event;
      const idx = Number(idxText);
      const dump = openDump.get(name) || { nodes: new Map(), shape: null, root: null, lastIdx: -1, active: true, ptrs: new Set(), cycle: false, chars: false };
      if (idx === 0) { dump.nodes = new Map(); dump.shape = null; dump.root = null; dump.ptrs = new Set(); dump.cycle = false; }
      if (typeTag === 'c') dump.chars = true;
      /* 指针去重：walker 追到野指针/环时会一直走满上限，屏幕上就是"永远 24 个结点"。
         同一个地址出现两次 = 环（或重复访问），到此截断，绝不画重复结点。 */
      const addr = String(ptr);
      if (dump.ptrs.has(addr)) { dump.cycle = true; openDump.set(name, dump); continue; }
      dump.ptrs.add(addr);
      /* addr 存下来：同一个结构被多个指针变量 dump 时，用地址把"这个变量指向哪个结点"对上 */
      dump.nodes.set(idx, { id: 'n' + idx, label: String(key), left: null, right: null, value: more ? null : null, addr: Number(ptr) });
      dump.lastIdx = idx;
      openDump.set(name, dump);
      continue;
    }
    if (kind === 'NM') {
      const [, name, idxText, kv] = event;
      const idx = Number(idxText);
      const match = /^([A-Za-z]+)=(-?\d+)$/.exec(String(kv || ''));
      if (!match) continue;
      const dump = openDump.get(name);
      if (dump) {
        const node = dump.nodes.get(idx);
        if (!node) continue;
        const childIdx = Number(match[2]);
        if (childIdx < 0) continue;
        if (match[1] === 'left') node.left = 'n' + childIdx;
        else if (match[1] === 'right') node.right = 'n' + childIdx;
        continue;
      }
      /* 多路结构（图 walker）：slot = 该结点挂在父结点指针数组的第几格；addr = 结点真实地址。
         addr 还用来判断"这个变量现在指到哪个结点"，所以链头（idx 0）要记进 ptrVars。 */
      const entry = model.graphs.get(name);
      if (!entry) continue;
      if (!entry.nodes[idx]) entry.nodes[idx] = { id: 'v' + idx, label: null, sub: idx };
      if (match[1] === 'slot') entry.nodes[idx].slot = Number(match[2]);
      else if (match[1] === 'addr') {
        const addr = Number(match[2]);
        entry.nodes[idx].addr = addr;
        if (idx === 0) model.ptrVars.set(name, addr);
      }
      touch();
      continue;
    }
    if (kind === 'LE') {
      const [, name, countText, shape] = event;
      const count = Number(countText);
      const dump = openDump.get(name);
      /* 空链的 dump 一条 L 都没有，所以这里可能根本没有 openDump —— 那也是一次真实状态：
         这个指针现在是 NULL。记下来并重取本步快照，药丸才不会赖在旧结点上。 */
      if (!dump) {
        if (Number.isFinite(count) && count <= 0) {
          model.ptrVars.set(name, null);
          const staleStep = steps[steps.length - 1];
          if (staleStep) { staleStep.layers = snapshotLayers(model, statics, scalars); staleStep.scalars = new Map(scalars); staleStep.ptrTargets = new Map(model.ptrVars); }
        }
        continue;
      }
      /* 这一轮的链头地址 = 该指针变量现在指的位置；空链（count<=0）说明它是 NULL，
         必须记成"指空"，否则上一次的位置会一直挂在图上（那是假的）。 */
      const headNode = dump.nodes.get(0);
      model.ptrVars.set(name, count > 0 && headNode && headNode.addr != null ? headNode.addr : null);
      if (!Number.isFinite(count) || count <= 0 || !dump.nodes.size) {
        openDump.delete(name);
        /* 空链也是一次真实的状态变化（这个指针现在指空）：本步要重新取快照，
           否则药丸会一直挂在它上一次指的那个结点上（那是假的）。 */
        const stale = steps[steps.length - 1];
        if (stale) { stale.layers = snapshotLayers(model, statics, scalars); stale.ptrTargets = new Map(model.ptrVars); }
        continue;
      }
      const nodes = [...dump.nodes.entries()]
        .filter(([idx]) => idx < MAX_NODES)
        .sort((a, b) => a[0] - b[0])
        .map(([, node]) => node);
      /* 幽灵结点（`p->lchild` 还没赋值时 malloc 出来的垃圾指针）与悬垂结点（已经 free、旧指针还指着）
         剔掉：运行期给了 H|A|地址|大小 / H|F|地址 的堆事件，
           ① 地址已知被释放 → 一定不是活结点；
           ② 这一轮里有结点确实落在堆块里（说明堆账本对这个结构有效）→ 其余不落在任何活块里的也剔掉。
         ② 只在"至少一个结点对得上"时才启用：C++ `new`、静态/栈上结点拿不到堆事件，
         这时匹配数是 0，一个都不筛 —— 宁可多画，也不误删。 */
      const live = [...heap.entries()];
      const inLiveBlock = (addr) => Number.isFinite(addr) && live.some(([base, size]) => addr >= base && addr < base + size);
      const usable = nodes.some((node) => inLiveBlock(node.addr));
      const plottable = nodes.filter((node) => !freed.has(Number(node.addr)) && (!usable || inLiveBlock(node.addr)));
      if (shape === 'tree') {
        const children = new Set();
        for (const node of plottable) { if (node.left) children.add(node.left); if (node.right) children.add(node.right); }
        const root = plottable.find((node) => !children.has(node.id)) || nodes[0];
        model.structures.set(name, { shape: 'tree', nodes: plottable, root: root ? root.id : null, count, chars: Boolean(dump.chars) });
        families.add('tree');
      } else {
        model.structures.set(name, { shape: 'list', nodes: plottable, count, chars: Boolean(dump.chars) });
        families.add('list');
        /* 邻接表（`@ds graph: heads = …`）要用"最近一次说得通的链"：
           链头还没初始化时顺着垃圾指针 dump 出来的那一版不能进图，判据是
           "目标下标至少有一个落在顶点范围内"。 */
        const headsSpec = (model.dsGraphs || []).find((spec) => spec.heads);
        if (headsSpec && headsSpec.heads.includes(name)) {
          /* 要求**每一个**结点里的目标下标都落在顶点范围内：被 free 掉之后顺着旧指针读出来的那版
             会混进地址之类的大数，只要有一个不合法就整版丢掉。 */
          const inRange = plottable.length > 0 && plottable.every((node) => {
            const target = Number(node.label);
            return Number.isInteger(target) && target >= 0 && target < headsSpec.heads.length;
          });
          /* 还要"地址靠得住"：链被 free 掉之后旧指针还会被 dump 一次，那一版读出来的是垃圾，
             不能进图（拿不到堆事件的语言/写法就跳过这条要求，宁可画也不筛空）。 */
          const heapTrustworthy = usable || heap.size === 0;
          if (inRange && heapTrustworthy) {
            model.headChains = model.headChains || new Map();
            model.headChains.set(name, { shape: 'list', nodes: plottable, count });
          }
        }
      }
      openDump.delete(name);
      syncPointers();
      const step = steps[steps.length - 1];
      if (step) { step.layers = snapshotLayers(model, statics, scalars); step.scalars = new Map(scalars); }
      continue;
    }
    if (kind === 'M') {
      /* M|var|begin=1;len=0 表示"这一轮 dump 开始"。同一步里同一个变量可能被 dump 多次
         （每个插桩语句后都 dump），idx 会从 0 重来；不清空就会把几轮拼成一张图，
         表现为"2 个结点、3 条重复边"。所以每轮开始就重置该变量的图。 */
      const [, name, kv] = event;
      if (/begin=1/.test(String(kv || ''))) {
        model.graphs.set(name, { nodes: [], edges: [] });
        /* 新一轮 dump：这个变量的链头还不知道（等 idx 0 的 addr），先记成"指空"，
           免得上一轮的位置留在图上 */
        model.ptrVars.set(name, null);
      }
      continue;
    }
    if (kind === 'N') {
      const [, name, idxText, value] = event;
      const idx = Number(idxText);
      if (idx >= MAX_NODES) continue;
      const entry = model.graphs.get(name) || { nodes: [], edges: [] };
      /* N 的值（isEnd 之类）只作标签用；结点可能已经被 NE/NM 先建出来，
         所以这里要**补写**标签，不能因为"已存在"就丢掉 */
      const node = entry.nodes[idx] || (entry.nodes[idx] = { id: 'v' + idx, label: null, sub: idx });
      node.label = value == null ? null : String(value);
      model.graphs.set(name, entry);
      families.add('graph');
      touch();
      continue;
    }
    if (kind === 'NE') {
      const [, name, fromText, toText] = event;
      const entry = model.graphs.get(name) || { nodes: [], edges: [] };
      const from = Number(fromText);
      const to = Number(toText);
      /* 占位：标签留空，等 N / NM 来填 —— 早先这里用下标当标签，
         结果 NE 先建成结点时就把真正的标签挡掉了（屏幕上全是 0,1,2,3 编号）。 */
      if (!entry.nodes[from]) entry.nodes[from] = { id: 'v' + from, label: null, sub: from };
      if (!entry.nodes[to]) entry.nodes[to] = { id: 'v' + to, label: null, sub: to };
      if (entry.edges.length < MAX_EDGES) entry.edges.push({ from: 'v' + from, to: 'v' + to });
      model.graphs.set(name, entry);
      families.add('graph');
      touch();
      continue;
    }
  }

  if (!steps.length) return { ok: false, error: '引擎没有产生任何行事件（S），无法生成画面。' };
  // 只保留真正有层的那部分步骤：前面还没 dump 出结构的步骤会画成空白卡，看着像坏掉
  const firstWithLayers = steps.findIndex((step) => step.layers.length > 0);
  const kept = firstWithLayers < 0 ? steps : steps.slice(firstWithLayers);
  const style = (() => {
    for (const step of kept) {
      for (const layer of step.layers) if (layer.style === 9) return 9;
    }
    for (const step of kept) {
      for (const layer of step.layers) if (layer.style === 10) return 10;
    }
    for (const step of kept) {
      for (const layer of step.layers) if (layer.style === 3) return 3;
    }
    for (const step of kept) {
      for (const layer of step.layers) if (layer.style === 1) return 1;
    }
    return null;
  })();
  const renumbered = kept.map((step, index) => ({ ...step, stepIndex: index }));
  /* 比较 / 交换 / 跨结构流向都在**合并之前**算：合并会把同一行（循环体那一行）的中间帧吞掉，
     而"这一轮搬的是第几格"恰恰只有中间帧才算得出来。 */
  annotateCompareSwap(renumbered, sourceLines);
  /* 出步粒度：把"看起来没动"的连续步合掉。两种来源：
       ① **同一行挤了多条语句**（`for (int i = 1; i <= n; ++i) dest->ch[i] = src->ch[i];`
          的条件、循环体、自增全落在同一行号）——一行就一个行号，指示器只能停在同一行，
          连续几帧看着像卡住；合并成一步（保留最后一次的状态）。
       ② 行号不同但**画面与标量完全一样**的步（判断条件、函数进出等）——单独一帧毫无信息。
     合并只发生在"连续的、等价的"步之间；有变化的一律保留。 */
  /* 合并的等价判据要带上"本步的堆动作"：malloc/free 发生的那一步即使画面没变也不能被吞掉，
     否则"本步新申请/释放"这两个标记会连同那一步一起消失。 */
  const signatureOf = (step) => [step.lineId, JSON.stringify(step.layers), JSON.stringify([...step.scalars.entries()]),
    JSON.stringify(step.alloc || []), JSON.stringify(step.free || []), JSON.stringify(step.cleared || [])].join('|');
  const mergedSteps = [];
  for (const step of renumbered) {
    const prev = mergedSteps[mergedSteps.length - 1];
    if (prev && prev.lineId === step.lineId) {
      /* 同一行合并时，流向箭头要"继承"：循环第 1..n 轮的那几步常常是同一行，
         而下标只有在中途才有效（收尾那帧 i 已经越界）。合并后保留最后的状态，
         但把前面几步里有效的那条流向带过来，否则箭头会整条消失。 */
      const carried = (prev.flows || []).length ? prev.flows : (step.flows || []);
      mergedSteps[mergedSteps.length - 1] = { ...step, flows: carried };
      continue;
    }
    if (prev && signatureOf(prev) === signatureOf(step)) continue;
    mergedSteps.push(step);
  }
  const quietMerged = renumbered.length - mergedSteps.length;
  const final = mergedSteps.map((step, index) => ({ ...step, stepIndex: index }));
  /* 结构层的跨步差分（指针移动 / 结点改值）在**合并之后**算：
     合并会吞掉"同一行、同一状态"的中间帧，而用户看的就是合并后的那几步，
     差分必须按他看到的那两帧来比，否则箭头会指到看不见的中间态上。 */
  annotateStructureSteps(final);
  /* 标注出来的树形层（数组里放树）也要计入结构族：否则 UI 那边仍会把它当"纯数组"分流 */
  if (model.sawAnnotatedTree) families.add('tree');
  if (model.sawGraphLayer) families.add('graph');
  return {
    ok: true,
    steps: final,
    style,
    families: [...families],
    stats: {
      steps: final.length,
      droppedSteps: steps.length - kept.length,
      mergedSteps: quietMerged,
      layers: final.reduce((sum, step) => sum + step.layers.length, 0),
      maxLayers: final.reduce((max, step) => Math.max(max, step.layers.length), 0),
      nodeCounts: [...model.structures.entries()].map(([name, entry]) => ({ name, shape: entry.shape, nodes: entry.nodes.length })),
    },
  };
}
