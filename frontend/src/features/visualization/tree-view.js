/**
 * 001 · 结构视图内核（树可视化统一标准的实现）
 *
 * 这个模块就是"统一"本身：第五章的二叉树/树与森林/哈夫曼/二叉排序树、并查集的父指针森林、
 * 第七章的多路查找树与平衡树，全部由它画。不允许再另起一套结构渲染器。
 * 标准见 docs/001-02-树视图统一标准.md。
 *
 * 分工：
 *   · 内核（本文件）：布局、节点、边、状态、动效，只认"统一帧"（见 structure-adapters.js 顶部注释）；
 *   · 适配器（structure-adapters.js）：把各算法 step.variables 翻译成统一帧；
 *   · 注册表（本文件底部）：哪些算法已纳入标准 —— 唯一判定入口。
 *
 * 画法基准取自 D:\.FZU\03Software\04\06 的 src/engine/renderers/tree.js（canvas 后端）：
 *   · 叶子按出现顺序占 x 槽，父节点取孩子 x 的中点（tidy layout 的最小实现），层间距固定；
 *   · 圆节点 + 节点文字，父子之间画连线；空结构在画面中央给一句明确提示。
 * 与 06 的差异：SVG 而不是 canvas（视口本身是 DOM 场景，SVG 能跟着取景、可被 CSS/WAAPI 驱动，
 * 也无需处理 DPR）；动效除"同 id 节点位置补间"外，另加本项目主线动效。
 *
 * 硬纪律：
 *   · 只读帧，不重算算法；每步整帧重画，所以回看历史步骤就是真实快照；
 *   · 动效一律"该动才动"（P5）：入场只看首帧，角标只看本步新访问；
 *   · 动效是渐进增强：prefers-reduced-motion 或缺 animate() 时只是不动，画面不退化。
 */

import {
  binaryTraversalFrame, levelOrderFrame, reconstructionFrame, threadedFrame,
  conversionFrame, forestTraversalFrame, huffmanFrame, bstFrame,
  unionFindFrame, multiwayTreeFrame, avlFrame, redBlackFrame, mergeTreeFrame,
} from './structure-adapters.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 圆节点半径与画布留白（SVG 用户坐标，最终由视口取景统一缩放） */
const RADIUS = 19;
const PAD_X = 44;
const PAD_Y = 44;

/** 兄弟间距与层间距：小结构用上限，规模大了一路收到下限，保证还看得出形状 */
const GAP_X_MAX = 96;
const GAP_X_MIN = 54;
const LEVEL_GAP_MAX = 104;
const LEVEL_GAP_MIN = 64;
const MIN_WIDTH = 380;

/** 入场错峰的档位数量（8 档 × 45ms，与 index.js 一致） */
const ENTER_SLOTS = 8;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function svgNode(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  return node;
}

function htmlNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** 是否要求"减少动态效果"（无障碍）。缺少 matchMedia 时按 false 处理。 */
function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

/**
 * 节点的几何：默认圆节点；带 lines 的（B 树/B+ 树的多关键字节点）画成多行矩形。
 * 返回的 radius 用于连线端点收缩与光环半径。
 */
export function nodeGeometry(node) {
  if (Array.isArray(node.lines) && node.lines.length) {
    const lines = node.lines.map(line => String(line));
    const widest = lines.reduce((max, line) => Math.max(max, line.length), 1);
    const width = Math.max(52, widest * 9 + 26);
    const height = Math.max(34, lines.length * 15 + 14);
    return { shape: 'rect', width, height, radius: Math.max(width, height) / 2, lines };
  }
  const radius = node.radius ?? RADIUS;
  const label = node.label === undefined || node.label === null ? String(node.id) : String(node.label);
  return { shape: 'circle', width: radius * 2, height: radius * 2, radius, lines: [label] };
}

/* ---------------------------------------------------------------- 布局 */

/**
 * 树/森林的 tidy 布局：① 从各根先序遍历出顺序与深度；② 叶子按出现顺序占 x 槽、父取孩子中点；
 * ③ 按叶子数与层数定间距。
 * @param {Array<{id:string, children?:string[]}>} nodes
 * @param {string[]} roots
 */
/**
 * 纯链的蛇形布局：一行放 perRow 个结点，行内往右、下一行反向。
 * 返回 null 表示"这不是一条链"（有分叉/多根/有环），交给 tidy 树布局。
 */
function chainLayoutOf(nodes, roots, kidsOf) {
  const list = nodes ?? [];
  if (list.length <= 1) return null;
  if ((roots ?? []).length !== 1) return null;
  const parents = new Map();
  for (const node of list) {
    const kids = kidsOf(node.id).filter(id => id !== node.id);
    if (kids.length > 1) return null;                     // 分叉 → 不是链
    for (const kid of kids) {
      if (parents.has(kid)) return null;                  // 一个结点两个孩子 → 不是链
      parents.set(kid, node.id);
    }
  }
  const start = roots[0];
  if (!list.some(node => node.id === start) || parents.has(start)) return null;
  const path = [];
  const seen = new Set();
  let cursor = start;
  while (cursor !== undefined && !seen.has(cursor)) {
    seen.add(cursor);
    path.push(cursor);
    const kids = kidsOf(cursor).filter(id => id !== cursor);
    cursor = kids[0];
  }
  if (path.length !== list.length) return null;            // 有孤立结点/成环 → 不是链

  const widest = list.reduce((max, node) => Math.max(max, nodeGeometry(node).width), 0);
  const gapX = Math.max(GAP_X_MIN, Math.min(GAP_X_MAX, widest * 0.9 + 34));
  const gapY = LEVEL_GAP_MAX;
  const perRow = Math.max(1, Math.min(6, path.length));   // 一行最多 6 个，长的折行
  const rows = Math.ceil(path.length / perRow);
  const width = Math.max(MIN_WIDTH, PAD_X * 2 + (perRow - 1) * gapX);
  const height = PAD_Y * 2 + (rows - 1) * gapY;
  const positions = new Map();
  path.forEach((id, index) => {
    const row = Math.floor(index / perRow);
    const step = index % perRow;
    /* 偶数行往右、奇数行往左：换行处上一行的末格与下一行的首格同一列，连线是竖的 */
    const col = row % 2 === 0 ? step : perRow - 1 - step;
    positions.set(id, { x: PAD_X + col * gapX, y: PAD_Y + row * gapY, depth: row });
  });
  return { positions, width, height, depthMax: Math.max(0, rows - 1) };
}

export function layoutTree(nodes, roots) {
  const map = new Map((nodes ?? []).map(node => [node.id, node]));
  const kidsOf = id => (map.get(id)?.children ?? []);

  /* 纯链（每个结点至多一个孩子、只有一个根、一条路走完全部结点）走**横向蛇形**布局。
     以前链表也按"每层一个结点"竖着排：3 个结点就是 380×296 的一根长条，
     24 个结点直接把画布拉到两千多像素高 —— 这是用户 2026-11-29 明确点名的问题。
     蛇形：一行 perRow 个，往右排；下一行反向往左排，所以换行处正好上下对齐（连线是竖的，不乱穿）。 */
  const chain = chainLayoutOf(nodes, roots, kidsOf);
  if (chain) return chain;

  const order = [];
  const seen = new Set();

  const walk = (id, depth) => {
    if (!map.has(id) || seen.has(id)) return;
    seen.add(id);
    order.push({ id, depth });
    for (const child of kidsOf(id)) walk(child, depth + 1);
  };
  for (const root of roots ?? []) walk(root, 0);
  // 防御：孤立节点也画出来，不静默丢掉（输入校验正常时不会出现）
  for (const id of map.keys()) if (!seen.has(id)) walk(id, 0);

  const depthMax = order.reduce((max, item) => Math.max(max, item.depth), 0);
  const slots = new Map();
  let leafCursor = 0;
  const assigning = new Set();
  const assign = id => {
    if (slots.has(id)) return slots.get(id);
    const kids = kidsOf(id).filter(child => map.has(child) && !assigning.has(child));
    if (!kids.length) {
      slots.set(id, leafCursor);
      return leafCursor++;
    }
    assigning.add(id);
    const kidSlots = kids.map(child => assign(child));
    assigning.delete(id);
    const mid = (Math.min(...kidSlots) + Math.max(...kidSlots)) / 2;
    slots.set(id, mid);
    return mid;
  };
  for (const root of roots ?? []) if (map.has(root)) assign(root);
  for (const id of map.keys()) if (!slots.has(id)) assign(id);

  const leaves = Math.max(1, leafCursor);
  // 多关键字节点的矩形比圆更宽，兄弟间距要跟着放宽，否则 B 树会挤在一起
  const widest = (nodes ?? []).reduce((max, node) => Math.max(max, nodeGeometry(node).width), 0);
  const gapXMin = Math.max(GAP_X_MIN, Math.round(widest * 0.55));
  const gapX = clamp(980 / (leaves * 1.15), gapXMin, Math.max(GAP_X_MAX, gapXMin));
  const levelGap = clamp(620 / (depthMax + 1), LEVEL_GAP_MIN, LEVEL_GAP_MAX);
  const contentWidth = (leaves - 1) * gapX;
  const width = Math.max(MIN_WIDTH, contentWidth + PAD_X * 2);
  const height = depthMax * levelGap + PAD_Y * 2;
  const centerOffset = (width - PAD_X * 2 - contentWidth) / 2;

  const positions = new Map();
  for (const { id, depth } of order) {
    positions.set(id, { x: PAD_X + centerOffset + (slots.get(id) ?? 0) * gapX, y: PAD_Y + depth * levelGap, depth });
  }
  return { positions, width, height, depthMax };
}

/* ---------------------------------------------------------------- 视图 */

/**
 * 创建结构视图。返回与其它可视化一致的接口。
 * @param {{title?: string, adapter?: Function}} [options]
 *   title   仅用于无障碍标签；
 *   adapter (step, run) => 统一帧，由调用方按算法传入（内核不认识算法）。
 */
export function createStructureView({ title = '结构', adapter = null } = {}) {
  const root = htmlNode('div', 'treeviz');
  const legend = htmlNode('div', 'treeviz-legend');
  const stage = htmlNode('div', 'treeviz-stage');
  // 图例在结构下面：先看形状，再对图例。
  root.append(stage, legend);

  let previousFrame = null;
  let previousPositions = new Map();
  let hasRendered = false;
  let currentFrame = null;
  let currentStep = null;
  let currentRun = null;

  /**
   * 图例＝「本帧真的画出来的标志」的翻译表：画面里有哪个标志，图例才有哪一条。
   * 反过来也成立——没有当前节点就不列"当前节点"，没有角标就不列"已访问"，
   * 否则图例天天列着一堆画面里根本不存在的东西，反而让人怀疑自己看漏了什么。
   */
  function legendItems(frame) {
    const items = [];
    if (frame.current !== null && frame.current !== undefined) items.push(['is-current', '当前节点']);
    if (frame.onStack?.length) items.push(['is-onstack', '在栈/队列中']);
    const hasBadge = [...frame.visited.values()].some(index => index !== null && index !== undefined);
    if (hasBadge) items.push(['is-visited', '已访问（角标＝访问序号）']);
    if (frame.incoming !== null && frame.incoming !== undefined) items.push(['is-incoming', '本步进入的节点']);
    if (frame.candidates?.length) items.push(['is-candidate', '虚线圆＝本步候选/相关节点']);
    if (frame.path?.length) items.push(['is-onpath', '蓝框＝本步路径']);
    /* 自定义代码族新增的几条：全部来自运行期事实（跨步比对 / 堆事件 / 调用栈） */
    if ((frame.moved ?? []).length) items.push(['is-move', '紫色虚线箭头＝本步指针移动']);
    if ((frame.changed ?? []).length) items.push(['is-changed', '橙圈＝本步改了这个结点的值']);
    if ((frame.allocated ?? []).length) items.push(['is-alloc', '绿虚圈＝本步新申请']);
    if ((frame.cleared ?? []).length) items.push(['is-cleared', '∅＝本步把这个孩子置空（NULL）']);
    if (frame.freedCount > 0) items.push(['is-freed', '本步释放 ' + frame.freedCount + ' 块内存']);
    if (frame.call && frame.call.depth > 1) items.push(['is-call', '调用深度 ' + frame.call.depth + '（' + frame.call.name + '）']);
    if (frame.nodes.some(node => node.tone === 'red')) items.push(['is-red', '红节点']);
    if (frame.nodes.some(node => node.tone === 'black')) items.push(['is-black', '黑节点']);
    return items;
  }

  function renderLegend(frame) {
    const items = legendItems(frame);
    legend.hidden = items.length === 0;
    legend.replaceChildren(...items.map(([kind, text]) => htmlNode('span', 'treeviz-legend-item ' + kind, text)));
  }

  function render(frame, { enter = false } = {}) {
    currentFrame = frame;
    const reduced = prefersReducedMotion();
    renderLegend(frame);

    if (!frame.nodes.length) {
      stage.replaceChildren(htmlNode('p', 'treeviz-placeholder', frame.emptyText ?? '空结构（没有可画的节点）'));
      previousFrame = frame;
      previousPositions = new Map();
      hasRendered = true;
      return;
    }

    // 节点挂上 children（只认 kind==='child' 的边），交给布局函数
    const byId = new Map(frame.nodes.map(node => [node.id, { ...node, children: [] }]));
    const edgePairs = [];
    for (const edge of frame.edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) continue;                       // 指向不存在节点的边直接丢弃，不画假边
      if (edge.kind === 'child') from.children.push(to.id);
      edgePairs.push(edge);
    }
    const nodes = [...byId.values()];
    const roots = frame.roots.length
      ? frame.roots
      : nodes.filter(node => !edgePairs.some(edge => edge.kind === 'child' && edge.to === node.id)).map(node => node.id);
    const { positions, width, height, depthMax } = layoutTree(nodes, roots);
    const geometry = new Map(nodes.map(node => [node.id, nodeGeometry(node)]));

    const roundedWidth = Math.round(width);
    const roundedHeight = Math.round(height);
    const picture = svgNode('svg', {
      class: 'treeviz-svg',
      viewBox: `0 0 ${roundedWidth} ${roundedHeight}`,
      width: roundedWidth,
      height: roundedHeight,
      role: 'img',
      'aria-label': `${title}：${nodes.length} 个节点，${depthMax + 1} 层`,
    });

    const edgeLayer = svgNode('g', { class: 'treeviz-edges' });
    const nodeLayer = svgNode('g', { class: 'treeviz-nodes' });
    /* 「本步把这个孩子指针置空」的空槽画在结点旁边（见下面的 ∅ 槽位） */
    const slotLayer = svgNode('g', { class: 'treeviz-slots' });

    // 本步强调的边按「任意方向」匹配：进入/回退的差别由两个列表承担，方向不必再判一次
    const exact = (list, edge) => (list ?? []).some(item =>
      (item.from === edge.from && item.to === edge.to) || (item.from === edge.to && item.to === edge.from));

    let edgeIndex = 0;
    for (const edge of edgePairs) {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (!from || !to) continue;
      const fromRadius = geometry.get(edge.from)?.radius ?? RADIUS;
      const toRadius = geometry.get(edge.to)?.radius ?? RADIUS;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy) || 1;
      const ux = dx / length;
      const uy = dy / length;
      const line = svgNode('line', {
        class: 'treeviz-edge is-' + (edge.side ?? edge.kind),
        x1: from.x + ux * fromRadius,
        y1: from.y + uy * fromRadius,
        x2: to.x - ux * toRadius,
        y2: to.y - uy * toRadius,
      });
      if (edge.kind === 'thread') line.classList.add('is-thread');
      if (edge.kind === 'extra') line.classList.add('is-extra');
      if (edge.kind === 'move') line.classList.add('is-move');
      if (exact(frame.activeEdges, edge)) line.classList.add('is-active');
      else if (exact(frame.returnEdges, edge)) line.classList.add('is-return');
      else if (frame.visited.size && frame.visited.has(edge.to)) line.classList.add('is-done');
      if (enter && !reduced) {
        const span = Math.hypot(to.x - from.x, to.y - from.y) + 2;
        line.style.setProperty('--edge-len', span.toFixed(1));
        line.style.strokeDasharray = span.toFixed(1);
        line.style.strokeDashoffset = span.toFixed(1);
        line.style.animationDelay = (edgeIndex % ENTER_SLOTS) * 45 + 'ms';
        line.classList.add('is-drawing');
      }
      edgeIndex += 1;
      edgeLayer.append(line);
      if (edge.label !== undefined && edge.label !== null) {
        const label = svgNode('text', {
          class: 'treeviz-edge-label',
          x: (from.x + to.x) / 2,
          y: (from.y + to.y) / 2 - 4,
          'text-anchor': 'middle',
        });
        label.textContent = String(edge.label);
        edgeLayer.append(label);
      }
    }

    const visitedBefore = new Set(previousFrame?.visited?.keys?.() ?? []);
    const newVisited = hasRendered ? new Set([...frame.visited.keys()].filter(id => !visitedBefore.has(id))) : new Set();
    const onPath = new Set(frame.path ?? []);
    const candidates = new Set(frame.candidates ?? []);

    let nodeIndex = 0;
    for (const node of nodes) {
      const position = positions.get(node.id);
      if (!position) continue;
      const geom = geometry.get(node.id);
      const group = svgNode('g', {
        class: 'treeviz-node',
        transform: `translate(${position.x.toFixed(1)} ${position.y.toFixed(1)})`,
        'data-node-id': node.id,
      });
      const badge = frame.visited.get(node.id);
      if (frame.visited.has(node.id)) group.classList.add('is-visited');
      if (onPath.has(node.id)) group.classList.add('is-onpath');
      if (candidates.has(node.id)) group.classList.add('is-candidate');
      if (frame.current === node.id) group.classList.add('is-current');
      if (frame.incoming === node.id) group.classList.add('is-incoming');
      if ((frame.changed ?? []).includes(node.id)) group.classList.add('is-changed');
      if ((frame.allocated ?? []).includes(node.id)) group.classList.add('is-alloc');
      if (node.tone === 'red') group.classList.add('is-red');
      if (node.tone === 'black') group.classList.add('is-black');

      const body = svgNode('g', { class: 'treeviz-node-body' });
      if (enter && !reduced) {
        body.style.setProperty('--enter-delay', (nodeIndex % ENTER_SLOTS) * 45 + 'ms');
        body.classList.add('is-entering');
      }
      if (frame.current === node.id) body.append(svgNode('circle', { class: 'treeviz-halo', r: geom.radius + 8 }));
      if (geom.shape === 'rect') {
        body.append(svgNode('rect', {
          class: 'treeviz-disc is-rect',
          x: (-geom.width / 2).toFixed(1),
          y: (-geom.height / 2).toFixed(1),
          width: geom.width.toFixed(1),
          height: geom.height.toFixed(1),
          rx: 8,
        }));
      } else {
        body.append(svgNode('circle', { class: 'treeviz-disc', r: geom.radius }));
      }
      const lineGap = 15;
      const startY = geom.shape === 'rect' ? -((geom.lines.length - 1) * lineGap) / 2 : 0;
      geom.lines.forEach((text, index) => {
        const label = svgNode('text', {
          class: geom.shape === 'rect' ? 'treeviz-line' : 'treeviz-id',
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          y: (startY + index * lineGap).toFixed(1),
        });
        label.textContent = text;
        body.append(label);
      });
      if (node.tag) {
        const tag = svgNode('text', { class: 'treeviz-tag', 'text-anchor': 'middle', y: -(geom.height / 2 + 7) });
        tag.textContent = node.tag;
        body.append(tag);
      }
      if (badge !== null && badge !== undefined) {
        body.append(svgNode('circle', { class: 'treeviz-badge-disc', cx: 14, cy: -14, r: 8 }));
        const badgeText = svgNode('text', {
          class: 'treeviz-badge' + (newVisited.has(node.id) ? ' is-new' : ''),
          x: 14, y: -14, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        });
        badgeText.textContent = String(badge);
        body.append(badgeText);
      }
      group.append(body);
      nodeLayer.append(group);
      nodeIndex += 1;
    }

    /* 「这一步把 p->lchild / p->rchild 置成 NULL」的空槽：
       置空在画面上本来是"什么都没发生"（那个孩子本来就没画），所以这里在结点对应的一侧
       画一个虚线空槽 + ∅，把"这个位置现在确定是空的"标出来。
       位置是结点旁边（左/右各一侧，纵向稍低），用短虚线连回结点，避免被误读成另一个结点。 */
    for (const entry of frame.cleared ?? []) {
      const position = positions.get(String(entry.node));
      if (!position) continue;
      const radius = geometry.get(String(entry.node))?.radius ?? RADIUS;
      const sign = entry.side === 'right' || entry.side === 'next' ? 1 : -1;
      const slotX = position.x + sign * (radius + 20);
      const slotY = position.y + 14;
      slotLayer.append(svgNode('line', {
        class: 'treeviz-slot-link',
        x1: position.x + sign * (radius - 2),
        y1: position.y + 8,
        x2: slotX - sign * 9,
        y2: slotY,
      }));
      slotLayer.append(svgNode('circle', { class: 'treeviz-slot', cx: slotX, cy: slotY, r: 9 }));
      const mark = svgNode('text', {
        class: 'treeviz-slot-text', x: slotX, y: slotY, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      });
      mark.textContent = '∅';
      slotLayer.append(mark);
      if (entry.field) {
        const caption = svgNode('text', {
          class: 'treeviz-slot-field', x: slotX, y: slotY + 18, 'text-anchor': 'middle',
        });
        caption.textContent = String(entry.field);
        slotLayer.append(caption);
      }
    }

    picture.append(edgeLayer, nodeLayer, slotLayer);
    stage.replaceChildren(picture);

    // 同 id 节点位置补间：CSS transform 优先于 SVG 的 transform 属性，必须写绝对坐标，
    // 否则第一帧会把节点拽到 (dx, dy)，也就是突然跳到左上角。
    if (!reduced) {
      for (const group of nodeLayer.children) {
        const from = previousPositions.get(group.dataset.nodeId);
        const to = positions.get(group.dataset.nodeId);
        if (!from || !to || typeof group.animate !== 'function') continue;
        const dx = from.x - to.x;
        const dy = from.y - to.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        group.animate(
          [
            { transform: `translate(${(to.x + dx).toFixed(1)}px, ${(to.y + dy).toFixed(1)}px)` },
            { transform: `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px)` },
          ],
          { duration: 300, easing: 'cubic-bezier(.22,.68,.32,1)' },
        );
      }
    }
    previousPositions = new Map([...positions.entries()].map(([id, value]) => [id, { x: value.x, y: value.y }]));
    previousFrame = frame;
    hasRendered = true;
  }

  const EMPTY_FRAME = {
    layout: 'tree', roots: [], nodes: [], edges: [], current: null, incoming: null, path: [],
    onStack: [], visited: new Map(), treeEdges: [], activeEdges: [], returnEdges: [], candidates: [],
    moved: [], changed: [], allocated: [], freedCount: 0, call: null,
    empty: true, emptyText: '填写输入并运行后，这里显示结构执行过程。',
  };

  function showStep(step) {
    currentStep = step ?? null;
    if (!step || !adapter) {
      render(EMPTY_FRAME);
      return;
    }
    render(adapter(step, currentRun), { enter: !hasRendered });
  }

  return {
    element: root,
    setRun(run) { currentRun = run ?? null; },
    showStep,
    getStep: () => currentStep,
    playEnterAnimation() {
      if (!currentStep) return;
      render(adapter(currentStep, currentRun), { enter: true });
    },
    destroy() {
      root.remove();
      previousFrame = null;
      previousPositions = new Map();
      hasRendered = false;
      currentFrame = null;
      currentStep = null;
      currentRun = null;
    },
    // 只读快照，便于测试与外部检查
    getFrame: () => currentFrame,
  };
}

/* ---------------------------------------------------------------------------
 * 标准注册表：哪些算法已经按本标准渲染。这是"统一"的唯一入口 ——
 * 新批次只往这里加一行，不允许再在 window.js / app.js 里写 algorithm === '…' 的散点判断。
 * 加行之前必须让该算法满足标准 P1–P8（见 docs/001-02-树视图统一标准.md）。
 *
 * 本批（001）范围：第五章全部 + 并查集 + 第七章树相关（BST/B 树/B+ 树/AVL/红黑树）。
 * 第七章的四种哈希不是树结构；第六章图算法本批不动（仍用原图预览）。
 * ------------------------------------------------------------------------- */
const REGISTRY = new Map([
  ['binary-tree-preorder', step => binaryTraversalFrame(step.variables, step.event)],
  ['binary-tree-inorder', step => binaryTraversalFrame(step.variables, step.event)],
  ['binary-tree-postorder', step => binaryTraversalFrame(step.variables, step.event)],
  ['binary-tree-level-order', step => levelOrderFrame(step.variables, step.event)],
  ['binary-tree-reconstruction', step => reconstructionFrame(step.variables)],
  ['threaded-binary-tree', step => threadedFrame(step.variables, step.event)],
  ['tree-forest-conversion', step => conversionFrame(step.variables)],
  ['tree-forest-traversal', step => forestTraversalFrame(step.variables, step.event)],
  ['huffman-coding', step => huffmanFrame(step.variables)],
  ['binary-search-tree', step => bstFrame(step.variables)],
  ['union-find', step => unionFindFrame(step.variables, step.event)],
  ['b-tree', step => multiwayTreeFrame(step.variables)],
  ['b-plus-tree', step => multiwayTreeFrame(step.variables)],
  ['avl-tree', step => avlFrame(step.variables)],
  ['red-black-tree', step => redBlackFrame(step.variables)],
  ['optimal-merge-tree', step => mergeTreeFrame(step.variables)],
  ['two-three-tree', step => multiwayTreeFrame(step.variables)],
  ['loser-tree', step => multiwayTreeFrame(step.variables)],
  ['binary-heap', step => multiwayTreeFrame(step.variables)],
  ['binary-tree-mirror', step => binaryTraversalFrame(step.variables, step.event)],
]);

/** 该算法是否已按"结构视图统一标准"渲染。 */
export function usesTreeView(algorithm) {
  return REGISTRY.has(algorithm);
}

/** 取该算法的帧适配器；未纳入标准返回 null。 */
export function structureAdapterFor(algorithm) {
  return REGISTRY.get(algorithm) ?? null;
}

/** 已纳入标准的算法清单（文档/测试用）。 */
export function standardAlgorithms() {
  return [...REGISTRY.keys()];
}
