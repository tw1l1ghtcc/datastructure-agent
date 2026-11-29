/**
 * svg-stage.js -- **SVG/DOM 渲染机制 + 元素级动画挂载点**（替代 canvas-stage.js）
 *
 * 为什么要换：canvas 只能"整帧重绘 + 补间"，没有元素可以挂 CSS 动画；
 * 而 `raw/datastructure-agent` 的可视化是 **SVG 节点 + CSS keyframes**（8 组 bsviz-*）。
 * 要在不改它样式/动画的前提下把 plus01&02 的逻辑接进去，渲染机制必须先对齐。
 *
 * 接口与 canvas-stage.js **完全一致**（viz-window.js 只依赖这 5 个方法）：
 *   createStage(host) -> { render(layers,{prevLayers,t,bg}), clear(), resize(), metrics(), cardCount(), host }
 *
 * 每个 layer 一张卡：.canvas-card > header + .avc-svg-wrap > <svg viewBox="0 0 w h">
 * 图元 → <g class="avc-el" data-avc-key=…>（见 prim-dom.js）
 *
 * 动画挂载点（两处，都是 DOM）：
 *   ① 位置：<g> 的 style.transform → CSS `transition: transform` 自动补间（替代 canvas 的 drawTween）
 *   ② 状态：<g> 上的 avc-enter / avc-exit / avc-flash / avc-dim 类 → CSS @keyframes（见 anim.css）
 * 语义由"步进差分"推出，不需要每个渲染器提供动画信息：
 *   新出现 → enter｜消失 → exit（保留一帧再删）｜同 key 文本变了 → flash｜opacity<1 → dim
 */

import { dispatch } from '../vendor/engine/dispatch.js';
import { RENDERERS } from '../vendor/catalog/datastructures.js';
import { polishLayout } from './canvas-stage.js';
import { primBox, chipBox, profileOf } from './layout-policy.js';
import { upsertPrim, applyAnim, clearAnim } from './prim-dom.js';

export const CARD_CANVAS_HEIGHT = 300;   // 与 canvas-stage 同名同义（viz-window 直接 import 这个名字）
/* 数组卡的最小可读宽度（用户 2026-11-30：「数字缩略不显示、左右被裁剪」）。
 * 一维数组每格至少留 44px（4 位数字放得下），格数多的时候画布就按这个宽度画，
 * 由 .avc-svg-wrap 横向滚动 —— 而不是把格子压扁、把值截成「4…」、把两端裁掉。 */
export const ARRAY_MIN_CELL_W = 44;
const ARRAY_STYLES = new Set([1, 5, 6]);
export function arrayLayerCards(layer) {
  return Boolean(layer && ARRAY_STYLES.has(layer.style));
}
export const ARRAY_MAX_CANVAS_W = 3200;   // 画布别宽到荒唐：再长就压缩字距，宁可不放大
export function neededArrayWidth(layer, visibleW) {
  const w = Math.max(0, Math.round(Number(visibleW) || 0));
  if (!arrayLayerCards(layer)) return w;
  const d = (layer && layer.data) || {};
  const n = Array.isArray(d.values) ? d.values.length : (Array.isArray(d.cells) ? d.cells.length : 0);
  if (!n) return w;
  /* gap 取 fitRow 的同一个公式（max(4, min(14, 260/n))），算出来的每格宽才真的接近 ARRAY_MIN_CELL_W */
  const gap = Math.max(4, Math.min(14, Math.round(260 / n)));
  const need = Math.round(n * ARRAY_MIN_CELL_W + (n - 1) * gap + 32);
  return Math.min(Math.max(w, need), Math.max(w, ARRAY_MAX_CANVAS_W));
}
export const CARD_MIN_HEIGHT = 130;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** 卡片副标题：与 canvas-stage 一致（格数 / 结点数） */
export function layerHint(layer) {
  const d = (layer && layer.data) || {};
  if (Array.isArray(d.values)) {
    return Array.isArray(d.values[0]) ? ` · ${d.values.length}×${d.values[0].length}` : ` · ${d.values.length} 格`;
  }
  if (Array.isArray(d.cells)) return ` · ${d.cells.length} 格`;
  if (Array.isArray(d.nodes)) return ` · ${d.nodes.length} 结点`;
  return '';
}

const reduceMotion = () => {
  try { return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
};

/* childNodes 在各家假 DOM 里不一定是真数组（可能只是 length + 下标），
   所以不要用 includes/slice，统一走这两个小工具。 */
function listChildren(el) {
  const out = [];
  const cs = (el && el.childNodes) || [];
  for (let i = 0; i < cs.length; i++) out.push(cs[i]);
  return out;
}
function hasChild(el, child) {
  const cs = (el && el.childNodes) || [];
  for (let i = 0; i < cs.length; i++) if (cs[i] === child) return true;
  return false;
}

export function createStage(host) {
  const doc = (host && host.ownerDocument) || globalThis.document;
  let cards = new Map();          // layerId -> { card, svg, group, byKey:Map, id, height }
  let lastMetrics = { cards: 0, prims: 0, styles: [], created: 0, updated: 0, removed: 0, anim: {} };

  function makeCard(layer, index) {
    const card = doc.createElement('div');
    card.className = 'canvas-card' + (index === 0 ? ' main' : '');
    card.dataset.layer = layer.id;

    const header = doc.createElement('header');
    const b = doc.createElement('b');
    b.textContent = layer.title || layer.id || ('layer' + index);
    /* 名字旁边的来源角标：静态分析（源码里就认出了结构类型）/ 运行期观测（只在跑起来后才看到）。
       用户 2026-11-29：要能一眼看出这张卡是"读代码推出来的"还是"跑出来才有的"。 */
    const origin = layer.data && layer.data.origin;
    if (origin) {
      const badge = doc.createElement('em');
      badge.className = 'avc-origin avc-origin-' + origin;
      badge.textContent = origin === 'static' ? '静态分析' : '运行期观测';
      badge.title = origin === 'static'
        ? '这个结构的类型是静态识别器从源码判定出来的'
        : '这个数组只在运行时被插桩观测到，源码里没有匹配的结构模板';
      b.appendChild(doc.createTextNode(' '));
      b.appendChild(badge);
    }
    const span = doc.createElement('span');
    span.textContent = (RENDERERS[layer.style]?.cls || '') + ' · style ' + layer.style + layerHint(layer);
    header.appendChild(b);
    header.appendChild(span);
    card.appendChild(header);

    const wrap = doc.createElement('div');
    wrap.className = 'avc-svg-wrap';
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'avc-svg');
    svg.setAttribute('data-avc-svg', layer.id);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.style.width = '100%';
    svg.style.height = CARD_CANVAS_HEIGHT + 'px';
    const group = doc.createElementNS(SVG_NS, 'g');
    group.setAttribute('class', 'avc-layer');
    svg.appendChild(group);
    wrap.appendChild(svg);
    card.appendChild(wrap);
    host.appendChild(card);

    return { card, svg, group, byKey: new Map(), id: layer.id, height: CARD_CANVAS_HEIGHT };
  }

  function syncCards(layers) {
    const ids = (layers || []).map((l, i) => l.id || ('layer' + i));
    for (const [id, rec] of [...cards.entries()]) {
      if (!ids.includes(id)) { rec.card.remove(); cards.delete(id); }
    }
    (layers || []).forEach((layer, i) => {
      const id = ids[i];
      if (!cards.has(id)) cards.set(id, makeCard(layer, i));
      const rec = cards.get(id);
      rec.layer = layer;
      const hd = rec.card.querySelector('header');
      if (hd) hd.setAttribute('data-size', measure(rec).w + 'x' + rec.height);
      const span = rec.card.querySelector('header span');
      if (span) span.textContent = (RENDERERS[layer.style]?.cls || '') + ' · style ' + layer.style + layerHint(layer);
    });
  }

  /**
   * 卡片尺寸：宽度取**容器宽度**（不是卡片自己的 rect，避免"卡片高度影响自身宽度"的回环），
   * 并且变化 < 24px 时沿用它——滚动条、舍入这类抖动不该重排布局。
   */
  function measure(rec) {
    /* 宽度用**卡片的布局宽度**（clientWidth/offsetWidth），不要用 getBoundingClientRect()：
       rect 会被祖先的 CSS transform（宿主视口的 fitView 缩放）一起缩放，
       于是一边排版一边被缩放 → 越走越偏。rect 只在拿不到布局宽度时兜底。 */
    const layoutW = rec.card && (rec.card.clientWidth || rec.card.offsetWidth);
    const r = layoutW ? null : (rec.card && rec.card.getBoundingClientRect ? rec.card.getBoundingClientRect() : null);
    const raw = Math.max(240, Math.round(layoutW || (r && r.width) || (host && host.clientWidth) || 800));
    if (rec.lastW == null || Math.abs(raw - rec.lastW) >= 24) rec.lastW = raw;
    /* 数组卡可能比可见区更宽（不压格、不截断）：可见宽度留一份，resize() 据此决定要不要横向滚动 */
    rec.visibleW = rec.lastW;
    const w = neededArrayWidth(rec.layer, rec.lastW);
    return { w, h: rec.height, visible: rec.lastW };
  }
  function resize() {
    for (const rec of cards.values()) {
      const { w, h, visible } = measure(rec);
      rec.svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      rec.svg.style.height = h + 'px';
      /* 比可见区宽 → 按像素宽画（外层横向滚动）；否则维持原来的 100% 自适应 */
      rec.svg.style.width = w > visible + 1 ? w + 'px' : '100%';
    }
  }

  function contentBottom(prims, P) {
    let bottom = 0;
    for (const p of prims || []) {
      const b = primBox(p, P);
      if (b) bottom = Math.max(bottom, b.y + b.h);
    }
    return bottom;
  }

  /** 一层的图元 → 该层 <g> 里的元素（按 key 复用；新增/消失判动画） */
  function paintLayer(rec, layer, rect, opt) {
    const P = profileOf(layer.style).policy;
    const res = dispatch(layer.style).instance.layout(layer, rect, { bg: opt.bg || '#ffffff' });
    const prims = polishLayout(res.prims, rect, layer.style, layer);
    const motion = !reduceMotion() && opt.animate !== false;
    const keepExit = Math.max(0, (P.exitRetain != null ? P.exitRetain : 0)) > 0;   // 默认 0：消失就删，绝不留残影

    // 按 z 排序（SVG 用文档顺序表达层级），同 z 保持原顺序
    const ordered = prims.map((p, i) => ({ p, i })).sort((a, b) => ((a.p.z || 0) - (b.p.z || 0)) || (a.i - b.i)).map((o) => o.p);

    const seen = new Set();
    const desired = [];
    let created = 0;
    let updated = 0;
    const animCount = { enter: 0, exit: 0, move: 0, flash: 0, dim: 0 };
    const prev = rec.byKey;

    for (const p of ordered) {
      const key = p.key || ('k' + seen.size);
      const dup = seen.has(key);
      seen.add(key);
      const box = p.kind === 'chip' ? chipBox(p, P) : (primBox(p, P) || { w: 0, h: 0 });
      const old = dup ? null : prev.get(key);   // 同帧重名的图元不复用元素（否则两个图元会抢同一个 <g>）
      const el = upsertPrim(doc, old && old.el, p, box);
      if (!old) { if (!dup && !hasChild(rec.group, el)) rec.group.appendChild(el); created += 1; }
      else updated += 1;
      desired.push(el);
      clearAnim(el);

      // 语义差分 → 动画类
      let kind = null;
      if (!old) kind = 'enter';
      else {
        const prevText = old.text != null ? String(old.text) : '';
        const nowText = p.text != null ? String(p.text) : '';
        const moved = Math.abs(old.x - (p.kind === 'circle' ? p.cx : p.x)) > 0.5 || Math.abs(old.y - (p.kind === 'circle' ? p.cy : p.y)) > 0.5;
        if (prevText !== nowText && nowText) kind = 'flash';
        else if (moved) kind = 'move';
        else if ((p.opacity != null && p.opacity < 1)) kind = 'dim';
      }
      if (!kind && p.opacity != null && p.opacity < 1) kind = 'dim';
      if (motion && kind) { applyAnim(el, kind); if (animCount[kind] != null) animCount[kind] += 1; }
      if (!dup) prev.set(key, { el, x: p.kind === 'circle' ? p.cx : p.x, y: p.kind === 'circle' ? p.cy : p.y, text: p.text });
    }

    /* Z 序 = DOM 文档顺序。复用元素时它还在上一帧的位置，层级会随"谁先创建"漂移，
       表现为遮挡错误 + 元素顺序与图元顺序不一致（也就没法按序号做数据↔DOM 比对）。
       顺序真的变了才重建；没变就一个字都不动（避免白白重启 CSS 动画）。 */
    const cur = listChildren(rec.group);
    const sameOrder = cur.length === desired.length && desired.every((el, i) => cur[i] === el);
    if (!sameOrder) {
      for (const el of cur) if (el.parentNode === rec.group) rec.group.removeChild(el);
      for (const el of desired) rec.group.appendChild(el);
    }

    // 消失的图元：留一帧（让 avc-exit 播完），下一帧开头统一删
    let removed = 0;
    for (const [key, old] of [...prev.entries()]) {
      if (seen.has(key)) { continue; }
      if (keepExit && motion && old.el && !old.el.__avcExiting) {
        old.el.__avcExiting = true;
        applyAnim(old.el, 'exit');
        // 即使 anim.css 没加载/被缓存挡住，也不许留下可见的残留元素（直接置 0 透明度）
        try { if (old.el.style) old.el.style.opacity = '0'; } catch (e) { void e; }
        animCount.exit += 1;
        /* 兜底清理：即使这一层之后不再重绘（或 prev 被重建），动画结束后也必须真正删掉。
           否则"上一帧的线"会留在画布上——看起来就是一根错位的线。 */
        const el = old.el;
        const timer = setTimeout(() => {
          if (el && el.parentNode) el.parentNode.removeChild(el);
          const cur = prev.get(key);
          if (cur && cur.el === el) prev.delete(key);
        }, 260);
        if (timer && typeof timer.unref === 'function') timer.unref();
        continue;
      }
      if (old.el && old.el.parentNode) old.el.parentNode.removeChild(old.el);
      prev.delete(key);
      removed += 1;
    }

    /* 双保险：DOM 里有、本帧却不存在、且已不在 exit 过程中的元素，直接扫掉。
       任何残留都会表现成"一根错位的线"，宁可每帧多扫一遍。 */
    for (const node of [...(rec.group.childNodes || [])]) {
      const k = node && node.getAttribute ? node.getAttribute('data-avc-key') : null;
      if (!k || seen.has(k)) continue;
      if (node.__avcExiting) continue;
      if (node.parentNode) node.parentNode.removeChild(node);
      prev.delete(k);
    }

    /* ?debug=1：把本帧每个 DOM 元素（键名/类型/几何）打到控制台，并给 SVG 元素描虚线框。
       截图/控制台输出就能直接指认"那根多余的线"到底是哪个 key —— 不用再猜。 */
    try {
      if (doc && doc.body && doc.body.classList && doc.body.classList.contains('is-debug')) {
        const rows = [...prev.entries()].map(([k, v]) => ({
          key: k,
          kind: v.el && v.el.getAttribute ? v.el.getAttribute('data-avc-kind') : '?',
          anim: v.el && v.el.getAttribute ? (v.el.getAttribute('data-avc-anim') || '-') : '-',
          transform: v.el && v.el.style ? v.el.style.transform : '?',
          opacity: v.el && v.el.style ? (v.el.style.opacity || '1') : '1',
          inFrame: seen.has(k),
        }));
        if (console && console.table) console.table(rows);
      }
    } catch (e) { void e; }
    // primsList 用 **已按 z 排序的 ordered**：它的顺序就是 DOM 里追加元素的顺序，
    // 测试可以用它逐个对齐 DOM 元素做"数据 ↔ DOM 等价"比对。
    return { prims: prims.length, primsList: ordered, created, updated, removed, animCount };
  }

  /**
   * 渲染一层或多层
   * @param {Array} layers
   * @param {{prevLayers?:Array,t?:number,bg?:string,animate?:boolean}} opt
   */
  function render(layers, opt = {}) {
    const list = (layers || []).filter(Boolean);
    syncCards(list);
    resize();
    let prims = 0;
    let created = 0;
    let updated = 0;
    let removed = 0;
    const styles = [];
    const allPrims = [];
    const anim = { enter: 0, exit: 0, move: 0, flash: 0, dim: 0 };

    for (const [id, rec] of cards.entries()) {
      const to = list.find((l) => (l.id || '') === id) || null;
      if (!to) continue;
      styles.push(to.style);
      try {
        const acc = { prims: 0, created: 0, updated: 0, removed: 0, animCount: { enter: 0, exit: 0, move: 0, flash: 0, dim: 0 } };
        const add = (r) => { acc.prims = r.prims; acc.created += r.created; acc.updated += r.updated; acc.removed += r.removed; for (const k of Object.keys(acc.animCount)) acc.animCount[k] += r.animCount[k] || 0; };
        const P = profileOf(to.style).policy;
        const w = measure(rec).w;

        /* 高度自适应：**只用"探针布局"决定终高，然后只画一次**。
           ① 不能"按当前高度量 → 想变高 → 再量"：栈/堆格高是 (rect.h-90)/cap，会每按一次 +14px（棘轮）
           ② 也不能"画完发现装不下再重画"：重画会把这一帧的 enter/flash 全冲成 move（动画错乱）
           所以：探针 300 → 得 want → 再探针 want 验证装得下 → 定稿 → 一次绘制。 */
        const probeBottom = contentBottom(probePrims(to, { x: 0, y: 0, w, h: CARD_CANVAS_HEIGHT }), P);
        let want = Math.min(CARD_CANVAS_HEIGHT, Math.max(CARD_MIN_HEIGHT, Math.ceil(probeBottom + 14)));
        if (Math.abs(want - CARD_CANVAS_HEIGHT) <= 12) want = CARD_CANVAS_HEIGHT;
        /* 收短的前提是"这个更矮的高度真的装得下"：装不下就退回满高。
           这样既不会裁内容，也不会因为反复试探而抖动。 */
        if (want !== CARD_CANVAS_HEIGHT) {
          const fitBottom = contentBottom(probePrims(to, { x: 0, y: 0, w, h: want }), P);
          if (fitBottom + 2 > want) want = CARD_CANVAS_HEIGHT;
        }
        if (Math.abs(want - rec.height) >= 20) { rec.height = want; resize(); }
        const rect = { x: 0, y: 0, w, h: rec.height };
        const r = paintLayer(rec, to, rect, opt); add(r);
        if (r.primsList) for (const p of r.primsList) allPrims.push(p);
        prims += acc.prims;
        created += acc.created;
        updated += acc.updated;
        removed += acc.removed;
        for (const k of Object.keys(anim)) anim[k] += acc.animCount[k] || 0;
      } catch (e) {
        if (globalThis.__AVC_DEBUG) console.error('[paint] 渲染失败 style=' + to.style + ' : ' + e.message + '\n' + String(e.stack || '').split('\n').slice(0, 6).join('\n'));
        const t = doc.createElementNS(SVG_NS, 'text');
        t.setAttribute('x', '16');
        t.setAttribute('y', '28');
        t.setAttribute('fill', '#a92e35');
        t.setAttribute('font-size', '13');
        t.textContent = '渲染失败：' + e.message;
        rec.group.appendChild(t);
      }
    }
    lastMetrics = { cards: cards.size, prims, styles, created, updated, removed, anim, primsList: allPrims };
    return lastMetrics;
  }

  /** 只取图元（用于量内容高度），不落 DOM */
  function probePrims(layer, rect) {
    try {
      const res = dispatch(layer.style).instance.layout(layer, rect, { bg: '#ffffff' });
      const prims = res.prims || [];
      polishLayout(prims, rect, layer.style, layer);
      return prims;
    } catch { return []; }
  }

  function clear() {
    for (const rec of cards.values()) rec.card.remove();
    cards = new Map();
    lastMetrics = { cards: 0, prims: 0, styles: [], created: 0, updated: 0, removed: 0, anim: {} };
  }

  /* 只读诊断：控制台执行 __avcReport() 就能拿到每张卡的真实尺寸
     （排查"高度棘轮"一举定案，不靠猜：看 height 是否在涨、lastW 是否在变、elements 是否在涨） */
  try {
    globalThis.__avcReport = () => ({
      mode: 'svg',
      cards: [...cards.entries()].map(([id, rec]) => {
        const hd = rec.card && rec.card.querySelector ? rec.card.querySelector('header') : null;
        return {
          id,
          stageW: host && host.clientWidth,
          lastW: rec.lastW,
          height: rec.height,
          svgCssH: rec.svg && rec.svg.style && rec.svg.style.height,
          viewBox: rec.svg && rec.svg.getAttribute && rec.svg.getAttribute('viewBox'),
          elements: rec.byKey.size,
          headerSize: hd && hd.getAttribute ? hd.getAttribute('data-size') : null,
        };
      }),
    });
  } catch (e) { void e; }

  /**
   * 舞台级箭头层（用户 2026-11-29）：跨卡片的"赋值去向"虚线**不能画在卡内 SVG** ——
   * 每张卡有自己的 viewBox，终点落在卡外就被裁掉，看着像"箭头撇出去就没了"。
   * 这里在舞台（.plus-viz 容器）上铺一层绝对定位的 <svg class="avc-flow-layer">，
   * 两张卡的格子都按**舞台坐标系**换算出中心点，再画贝塞尔虚线 + 两端箭头 + 标签；
   * 格子描边高亮仍留在各自卡内（不受裁剪影响）。每帧重建，节点数很少。
   */
  function renderStageFlows(layers) {
    const doc = host.ownerDocument;
    let flowSvg = host.querySelector('.avc-flow-layer');
    if (!flowSvg) {
      flowSvg = doc.createElementNS(SVG_NS, 'svg');
      flowSvg.setAttribute('class', 'avc-flow-layer');
      flowSvg.setAttribute('aria-hidden', 'true');
      host.appendChild(flowSvg);
    }
    while (flowSvg.firstChild) flowSvg.removeChild(flowSvg.firstChild);
    const w = host.clientWidth || 0;
    const h = host.clientHeight || 0;
    flowSvg.setAttribute('viewBox', '0 0 ' + Math.max(1, w) + ' ' + Math.max(1, h));
    flowSvg.setAttribute('width', String(Math.max(1, w)));
    flowSvg.setAttribute('height', String(Math.max(1, h)));
    if (!w || !h) return 0;

    const box = host.getBoundingClientRect();
    const idByTitle = new Map();
    for (const layer of layers || []) {
      if (!layer) continue;
      idByTitle.set(layer.title || layer.id, layer.id);
      idByTitle.set(layer.id, layer.id);
    }
    const cellCenter = (title, index) => {
      const id = idByTitle.get(title) || title;
      const el = primElement(id, 'cell-' + index) || primElement(id, 'cell:' + index);
      if (!el || typeof el.getBoundingClientRect !== 'function') return null;
      const r = el.getBoundingClientRect();
      if (!r || !r.width) return null;
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width, h: r.height };
    };

    let drawn = 0;
    for (const layer of layers || []) {
      const flows = (layer && layer.roles && layer.roles.flows) || [];
      for (const flow of flows) {
        const from = cellCenter(flow.from.array, flow.from.index);
        const to = cellCenter(flow.to.array, flow.to.index);
        if (!from || !to) continue;
        /* 两端各往上/下让出半径，箭头不插进格子里 */
        const dy = Math.sign(to.y - from.y) || 1;
        const y1 = from.y + dy * (from.h / 2);
        const y2 = to.y - dy * (to.h / 2);
        const midY = (y1 + y2) / 2;
        const path = doc.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', 'M' + from.x + ' ' + y1
          + ' C' + from.x + ' ' + midY + ' ' + to.x + ' ' + midY + ' ' + to.x + ' ' + y2);
        path.setAttribute('class', 'avc-flow-line');
        flowSvg.appendChild(path);

        const head = doc.createElementNS(SVG_NS, 'path');
        const s = 5;
        head.setAttribute('d', 'M' + (to.x - s) + ' ' + (y2 - dy * s * 1.4)
          + ' L' + to.x + ' ' + y2 + ' L' + (to.x + s) + ' ' + (y2 - dy * s * 1.4));
        head.setAttribute('class', 'avc-flow-head');
        flowSvg.appendChild(head);

        /* 标签贴在中点；落在舞台外就夹到内侧，保证永远可见 */
        const label = doc.createElementNS(SVG_NS, 'text');
        label.setAttribute('class', 'avc-flow-label');
        label.textContent = flow.from.array + '[' + flow.from.index + '] → ' + flow.to.array + '[' + flow.to.index + ']';
        label.setAttribute('x', String(Math.min(Math.max(8, (from.x + to.x) / 2), Math.max(8, w - 8))));
        label.setAttribute('y', String(Math.min(Math.max(12, midY), Math.max(12, h - 6))));
        label.setAttribute('text-anchor', 'middle');
        flowSvg.appendChild(label);
        drawn += 1;
      }
    }
    host.dataset.flowCount = String(drawn);
    return drawn;
  }

  return {
    render: (layers, opt) => {
      const result = render(layers, opt);
      try { renderStageFlows(layers || []); } catch (e) { void e; }
      return result;
    },
    renderStageFlows,
    clear,
    resize,
    metrics: () => lastMetrics,
    cardCount: () => cards.size,
    host,
    /** 跨卡片虚线箭头用：某层某个图元（例如 `cell:3`）对应的 DOM 元素 */
    primElement: (layerId, key) => cards.get(layerId)?.byKey?.get(key)?.el ?? null,
    /** 跨卡片虚线箭头用：某层的卡片元素（量位置用） */
    cardElement: (layerId) => cards.get(layerId)?.card ?? null,
    /** 测试/调试用：某层当前的元素数与动画类分布 */
    snapshot: (id) => {
      const rec = cards.get(id);
      if (!rec) return null;
      const els = [...rec.byKey.values()].map((v) => v.el);
      const counts = { enter: 0, exit: 0, move: 0, flash: 0, dim: 0 };
      for (const el of els) {
        const a = el.getAttribute && el.getAttribute('data-avc-anim');
        if (a && counts[a] != null) counts[a] += 1;
      }
      return { elements: els.length, anim: counts, height: rec.height, viewBox: rec.svg.getAttribute('viewBox') };
    },
  };
}
