/**
 * 跨结构搬移的虚线箭头（`post[pn] = ops[top - 1]` 这类"不同线性数据之间赋值"）
 *
 * 用户 2026-11-26：这种赋值要用虚线箭头标出去向。
 *
 * 为什么单独一个覆盖层：plus 卡片是**一层一张卡（各一个 <svg>）**，
 * 箭头要跨卡片画，只能画在包着所有卡片的容器上（`.plus-viz`，它是 position:relative）。
 * 覆盖层跟着容器一起滚：尺寸取 scrollWidth/scrollHeight，坐标减掉容器的滚动量。
 *
 * 引擎侧已经在 `step.flows` / `layer.roles.flows` 里给出
 * `{from:{array,index}, to:{array,index}}`，这里只负责画。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const rectOf = (value) => {
  const r = value || {};
  const x = Number(r.x ?? r.left ?? 0) || 0;
  const y = Number(r.y ?? r.top ?? 0) || 0;
  const w = Number(r.width ?? (Number(r.right) - x) ?? 0) || 0;
  const h = Number(r.height ?? (Number(r.bottom) - y) ?? 0) || 0;
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, top: y, bottom: y + h, left: x, right: x + w };
};

/**
 * 两格之间的一条虚线弧（纯函数，喂两个矩形就出路径 —— 方便单测）。
 * **起点与终点都取格子中心**（用户 2026-11-26 指定）：这样不管卡片高低、格子大小怎么变，
 * 箭头永远从"来源那一格"正中出发、指到"去处那一格"正中，不会像按边线算那样飘到格子外面。
 */
export function flowCurve(fromRect, toRect) {
  const f = rectOf(fromRect);
  const t = rectOf(toRect);
  const downward = t.cy >= f.cy;
  const start = { x: f.cx, y: f.cy };
  const end = { x: t.cx, y: t.cy };
  const bend = Math.max(28, Math.abs(end.y - start.y) * 0.45);
  const c1 = { x: start.x, y: start.y + (downward ? bend : -bend) };
  const c2 = { x: end.x, y: end.y - (downward ? bend : -bend) };
  const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  const angle = Math.atan2(end.y - c2.y, end.x - c2.x);
  const size = 8;
  const arrow = [
    [end.x - size * Math.cos(angle - 0.45), end.y - size * Math.sin(angle - 0.45)],
    [end.x, end.y],
    [end.x - size * Math.cos(angle + 0.45), end.y - size * Math.sin(angle + 0.45)],
  ].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return { d, arrow, start, end, midX: (start.x + end.x) / 2, midY: (start.y + end.y) / 2, downward };
}

/** 一条流向的说明文字：`ops[1] → post[3]` */
export function flowLabel(flow) {
  const from = flow?.from;
  const to = flow?.to;
  const name = (side) => `${side?.array ?? '?'}[${side?.index ?? '?'}]`;
  return `${name(from)} → ${name(to)}`;
}

/**
 * 建立覆盖层。`update(flows, resolve)` 每帧重画；`resolve(flow)` 返回
 * `{ from: element, to: element }`（拿到元素才能量位置；量不到就跳过这一条）。
 * 两端元素同时会被打上颜色标记（`avc-flow-cell-from` / `avc-flow-cell-to`）——
 * 用户要求"赋值两侧的元素格子也要上色"，标记在覆盖层里统一加/撤，不污染渲染器。
 */
export function createFlowOverlay(host, { doc = (host && host.ownerDocument) || globalThis.document } = {}) {
  if (!host) throw new Error('createFlowOverlay 需要宿主容器');
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'avc-flow-overlay');
  svg.setAttribute('aria-hidden', 'true');
  host.append(svg);

  const FROM_CLASS = 'avc-flow-cell-from';
  const TO_CLASS = 'avc-flow-cell-to';
  const marked = [];

  const el = (tag, attrs = {}) => {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    return node;
  };

  /* 元素在覆盖层**本地坐标系**里的矩形。
     关键：卡片和覆盖层都在视口的 transform 里（拖拽/缩放会改 scale+translate），
     `getBoundingClientRect()` 给的是**变换后**的屏幕坐标，直接相减再画会整体偏移/缩放
     （2026-11-26 用户反馈"箭头没有正确起点终点"就是这个）。
     所以优先用覆盖层自己的 `getScreenCTM().inverse()` 把屏幕点换回本地坐标；
     没有 CTM（测试/老浏览器）时退回"减掉覆盖层矩形"的近似法。 */
  const localMapper = () => {
    const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
    if (!ctm || typeof ctm.inverse !== 'function') return null;
    let inv;
    try { inv = ctm.inverse(); } catch { return null; }
    if (!inv) return null;
    const mapPoint = (x, y) => ({
      x: inv.a * x + inv.c * y + inv.e,
      y: inv.b * x + inv.d * y + inv.f,
    });
    return (rect) => {
      const p1 = mapPoint(rect.left, rect.top);
      const p2 = mapPoint(rect.left + rect.width, rect.top + rect.height);
      return { x: p1.x, y: p1.y, width: p2.x - p1.x, height: p2.y - p1.y };
    };
  };

  const relativeTo = (element, baseRect, mapper) => {
    if (!element || typeof element.getBoundingClientRect !== 'function') return null;
    const r = element.getBoundingClientRect();
    if (!r) return null;
    const width = Number(r.width ?? 0);
    const height = Number(r.height ?? 0);
    if (!width && !height) return null;                  // 没有布局（没画出来）→ 视为取不到
    const left = Number(r.left ?? r.x ?? 0);
    const top = Number(r.top ?? r.y ?? 0);
    const rect = { left, top, width, height };
    if (mapper) return mapper(rect);
    return { x: left - baseRect.left, y: top - baseRect.top, width, height };
  };

  const unmark = () => {
    while (marked.length) {
      const { element, cls } = marked.pop();
      element.classList?.remove?.(cls);
    }
  };

  const mark = (element, cls) => {
    if (!element || !element.classList?.add) return;
    element.classList.add(cls);
    marked.push({ element, cls });
  };

  let drawn = 0;

  function update(flows, resolve) {
    const list = Array.isArray(flows) ? flows.filter(Boolean) : [];
    svg.replaceChildren();
    unmark();
    drawn = 0;
    if (!list.length) return 0;
    /* 尺寸按内容铺满（跟着容器滚）；坐标以覆盖层自身矩形为原点 */
    const width = Number(host.scrollWidth ?? host.clientWidth ?? 0) || 0;
    const height = Number(host.scrollHeight ?? host.clientHeight ?? 0) || 0;
    if (width) svg.setAttribute('width', String(width));
    if (height) svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${width || 1} ${height || 1}`);
    const baseRect = (typeof svg.getBoundingClientRect === 'function' ? svg.getBoundingClientRect() : null)
      || { left: 0, top: 0, width, height };
    const mapper = localMapper();

    for (const flow of list) {
      const ends = typeof resolve === 'function' ? resolve(flow) : flow;
      const from = relativeTo(ends?.from, baseRect, mapper);
      const to = relativeTo(ends?.to, baseRect, mapper);
      if (!from || !to) continue;                      // 一端没画出来（比如目标格还没出现）→ 这帧先不画
      const curve = flowCurve(from, to);
      const path = el('path', { class: 'avc-flow', d: curve.d });
      const arrow = el('polygon', { class: 'avc-flow-arrow', points: curve.arrow });
      const label = el('text', { class: 'avc-flow-label', x: curve.midX, y: curve.midY, 'text-anchor': 'middle' });
      label.textContent = flowLabel(flow);
      svg.append(path, arrow, label);
      /* 赋值两侧的格子都上色：来源一种、去处另一种 */
      mark(ends?.from, FROM_CLASS);
      mark(ends?.to, TO_CLASS);
      drawn += 1;
    }
    return drawn;
  }

  function clear() {
    svg.replaceChildren();
    unmark();
    drawn = 0;
  }

  function destroy() {
    clear();
    svg.remove?.();
  }

  return { element: svg, update, clear, destroy, count: () => drawn };
}
