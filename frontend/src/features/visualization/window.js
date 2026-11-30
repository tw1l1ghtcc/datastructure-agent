/**
 * 成员03可视化窗口，从PR #14的dev-viz-window.js恢复并接入正式工作台。
 */

import { dAlgorithm } from '../workbench/d-algorithms.js';
import { SORT_ALGORITHMS as SORT_ALGORITHM_IDS, SORT_TITLES } from '../workbench/sort-algorithms.js';
import { createDStateTable } from './d-state-table.js';
import { gAlgorithm } from '../workbench/g-algorithms.js';
import { createStructureView, usesTreeView, structureAdapterFor } from './tree-view.js';
import { buildGraphPreview } from './bfs-preview.js';
import { layerOf, structureKindLabel, primaryViewOfRun, frameFromLayer, graphFromLayer, graphStepVariables, createLayerAdapter } from '../custom-code/engine-frame.js';
import { dataAlgorithm as cAlgorithm } from '../workbench/data-algorithms.js';
import { createCStateTable } from './c-state-table.js';
import { createVisualization } from './index.js';
import { arraySearch } from '../workbench/array-search.js';
import { graphAlgorithm } from '../workbench/graph-algorithms.js';
import { createExplanationPanel } from './explanation-panel.js';
import { describeGraphStep } from './graph-explanation.js';
import { codeLineOf } from '../workbench/display-source.js';
import { createCompanionPanel } from '../custom-code/companion-views.js';
import { buildPrototypeArrayFrame } from './prototype-array.js';
import { createGraphLegend } from './graph-legend.js';
import { createCustomListView } from './custom-list-view.js';
import { swapSceneChild } from './scene-slot.js';
import { createPlusView, plusCase, isPlus } from './ext/plus-bridge.js';

// 排序清单的唯一来源：workbench/sort-algorithms.js
const SORT_ALGORITHMS = SORT_ALGORITHM_IDS;

const TEMPLATE = `
<div class="win-bar">
  <span class="win-dot" aria-hidden="true"></span>
  <span class="win-title">执行过程</span>
  <span class="win-sub">二分查找 · 闭区间 · 数组视图</span>
  <span class="win-actions">
    <button class="win-action" type="button" data-viz-full aria-pressed="false" title="铺满整个屏幕（Esc 退出）">全屏</button>
  </span>
</div>
<div class="win-body-viz">
  <section class="viewport" aria-label="可视化演示">
    <div class="viewport-head">
      <span class="vh-title">数组视图</span>
      <span class="vh-sub">二分查找 · 闭区间</span>
      <span class="vh-actions">
        <button class="bl-btn" type="button" data-viz-view-reset title="复位视图（Home）">复位视图</button>
        <button class="bl-btn" type="button" data-viz-replay>重播入场动效</button>
      </span>
    </div>
    <div class="viewport-body" data-viz-body tabindex="0" aria-label="数组视口，拖拽平移，按住 Ctrl 滚动缩放，Home自适应取景">
      <div class="viewport-scene" data-viz-scene></div>
    </div>
    <div data-explain-host aria-label="本步解释"></div>
    <div class="viewport-legend" aria-label="指针图例"><span><b class="legend-left">L</b> 左边界</span><span><b class="legend-right">R</b> 右边界</span><span><b class="legend-mid">M</b> 比较位置</span><span>淡色：已排除</span></div>
    <div class="viewport-warn" data-viz-warn hidden></div>
    <div class="viewport-hint">拖拽平移 · Ctrl + 滚轮缩放 · Home 复位</div>
  </section>

  <section class="timeline" aria-label="播放控制">
    <div class="tl-transport" data-tl-transport>
        <button class="tl-btn" type="button" id="resetBtn" data-t="reset" title="跳到开始并停止（重置）" aria-label="重置">
          <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="2.5" width="1.6" height="9"/><path d="M11 2.5 5.2 7 11 11.5z"/></svg>
        </button>
        <button class="tl-btn" type="button" id="prevBtn" data-t="prev" title="上一步（恢复上一个快照）" aria-label="上一步">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M9.5 2.5 4 7l5.5 4.5z"/></svg>
        </button>
        <button class="tl-btn" type="button" id="playBtn" data-t="play" title="播放" aria-label="播放"><span data-play-label class="viz-sr-only">播放</span>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2.5 10.5 7 3.5 11.5z"/></svg>
        </button>
        <button class="tl-btn" type="button" id="nextBtn" data-t="next" title="下一步" aria-label="下一步">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5 8.4 7 2.5 11.5z"/></svg>
        </button>
        <button class="tl-btn" type="button" data-t="last" title="跳到结束" aria-label="跳到结束">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 2.5 6.8 7 1 11.5z"/><rect x="8.4" y="2.5" width="1.6" height="9"/></svg>
        </button>
      </div>
    <div class="tl-ruler" data-tl-ruler tabindex="0" role="slider"
         aria-label="步骤时间轴：点击、拖动或按左右方向键跳到某一步"
         aria-valuemin="1" aria-valuemax="1" aria-valuenow="1">
      <div class="tl-ticks" data-tl-ticks></div>
      <div class="tl-playhead" data-tl-playhead aria-hidden="true"></div>
    </div>
  </section>
</div>
`;

export function createVizWindow(host, {
  run = null,
  algorithm = run?.algorithm ?? 'binary-search',
  onSeek = null,
  onTransport = null
} = {}) {
  if (!host) throw new Error('createVizWindow 需要一个容器');

  const root = document.createElement('section');
  root.className = 'win vizwin';
  root.dataset.win = 'viz';
  const c = cAlgorithm(algorithm);
  const g = gAlgorithm(algorithm);
  const unionFind = algorithm === 'union-find';
  const graph = graphAlgorithm(algorithm);
  /* 001 统一标准：哪些算法走结构视图由 tree-view.js 的标准注册表决定，
     这里不再散点判断算法 id。未注册的算法（第七章/第八章那些表视图）仍走状态表。 */
  const structured = usesTreeView(algorithm);
  const structureAdapter = structureAdapterFor(algorithm);
  const structureTitle = g?.title ?? c?.title ?? graph?.title ?? (unionFind ? '并查集' : null);
  const structureViewName = graph ? '图视图' : '树视图';
  /* 合并（PR #66 §1）：主分支把"排序"扩成 8 种，我们的 plus 示例也要用同一套窗口 */
  const sorting = SORT_ALGORITHMS.includes(algorithm);
  const plusId = isPlus(algorithm) ? algorithm : null;

  /** 自定义代码的标题与图例：按本次 run 的真实形态（数组 / 结构）说人话。
      主视图判定只有一处（engine-frame.js 的 primaryViewOfRun），标题与画面不会各说各话。 */
  function applyCustomChrome(current) {
    const { kind, name } = primaryViewOfRun(current);
    const structuredLike = kind !== 'array';
    root.querySelector('.win-sub').textContent = '自定义代码 · ' + name;
    root.querySelector('.vh-title').textContent = name;
    root.querySelector('.vh-sub').textContent = structuredLike ? '主视图 · 同步显示同一步的数组/矩阵' : '按实际执行记录播放';
    root.querySelector('[data-viz-body]').setAttribute('aria-label', structuredLike
      ? name + '：主视图，同一步的数组、矩阵等辅助结构在下方继续显示；可拖拽平移，按住 Ctrl 滚动缩放，Home 自适应取景'
      : '数组视口，拖拽平移，按住 Ctrl 滚动缩放，Home自适应取景');
    const legend = root.querySelector('.viewport-legend');
    /* 图（graph 预览）和树（treeviz）都把自己的图例画在结构下方，视口这条就别重复了；
       数组和链表没有各自的图例，用视口这条说清楚"颜色是什么意思"。 */
    legend.hidden = kind === 'graph' || kind === 'tree' || (structuredLike && kind !== 'list');
    if (kind === 'list') {
      legend.setAttribute('aria-label', '链表图例');
      legend.innerHTML = '<span><b class="legend-left">药</b>药丸＝指针变量现在指哪个结点</span>'
        + '<span><b class="legend-hot">红</b>本步正在改的结点</span>'
        + '<span><b class="legend-left">蓝</b>本步新插入的结点</span>'
        + '<span><b class="legend-mid">绿</b>已处理完的结点</span>';
    } else if (structuredLike) {
      legend.setAttribute('aria-label', '结构图例');
      legend.innerHTML = '<span><b class="legend-right">橙</b> 药丸＝指针变量现在指哪个结点</span>';
    } else {
      legend.setAttribute('aria-label', '数组写入图例');
      legend.innerHTML = '<span><b class="legend-mid">蓝</b> 药丸＝本行游标（i / j …）</span><span><b class="legend-right">橙</b> 本步写入的格子</span>';
    }
  }
  const custom = algorithm === 'custom-array';
  const search = arraySearch(algorithm);
  const useLegacy = !g && !c && !unionFind && !search && !graph && !sorting && !custom && new URLSearchParams(window.location.search).get('viz') === 'legacy';
  root.innerHTML = TEMPLATE;
  /* 自定义代码的标记：CSS 用它把多卡容器的尺寸交给内容（高度 auto），
     这样"每一步自动取景"量到的才是**全部结构**的真实高度，而不是视口高度。 */
  root.dataset.custom = custom ? 'true' : 'false';
  if (structured) {
    // 第五章树/森林、第六章图、并查集：统一结构视图（图例由视图自己画在结构下方）
    root.querySelector('.win-sub').textContent = structureTitle + ' · ' + structureViewName;
    root.querySelector('.vh-title').textContent = structureViewName;
    root.querySelector('.vh-sub').textContent = structureTitle;
    root.querySelector('.viewport-legend').hidden = true;
    root.querySelector('[data-viz-replay]').hidden = false;
    root.querySelector('[data-viz-body]').setAttribute('aria-label', structureViewName + '，可拖拽平移，按住 Ctrl 滚动缩放，Home 自适应取景');
    root.querySelector('.viewport-hint').textContent = graph
      ? '拖拽平移 · Ctrl + 滚轮缩放 · Home 复位 · 橙色＝本步的边'
      : '拖拽平移 · Ctrl + 滚轮缩放 · Home 复位 · 角标＝访问序号';
  }
  // 状态表外观只给"还没纳入结构标准"的 c/d 算法（多路平衡归并、置换选择、四种哈希…）
  if (c && !structured) {
    root.querySelector('.win-sub').textContent=c.title + ' · 执行状态';
    root.querySelector('.vh-title').textContent='状态表';
    root.querySelector('.vh-sub').textContent=c.title;
    root.querySelector('.viewport-legend').hidden=true;
    root.querySelector('[data-viz-replay]').hidden=true;
  }
  
  if (search) {
    root.querySelector('.win-sub').textContent = search.title + ' · 数组视图';
    root.querySelector('.vh-sub').textContent = search.title;
    const legend = root.querySelector('.viewport-legend');
    legend.setAttribute('aria-label', '查找图例');
    legend.innerHTML = '<span><b class="legend-right">橙</b> 当前比较</span><span><b class="legend-mid">绿</b> 命中</span>';
  }
  
  if (sorting) {
    const sortNames = SORT_TITLES;   // 唯一来源：workbench/sort-algorithms.js
    const sortName = sortNames[algorithm] || '排序';
    root.querySelector('.win-sub').textContent = `${sortName} · 数组视图`;
    root.querySelector('.vh-sub').textContent = `${sortName} · 升序`;
    const legend = root.querySelector('.viewport-legend');
    legend.setAttribute('aria-label', '排序图例');
    legend.innerHTML = '<span><b class="legend-mid">绿</b> 已就位/最终位置</span><span><b class="legend-right">橙</b> 比较/操作</span>';
  }
  
  if (custom) {
    /* 自定义代码可能是数组，也可能是链表/树/图/矩阵（run.structure 由后端折叠结果决定）。
       窗口是页面初始化时建的（那时还没有 run），所以先按"数组"占位，
       run 到了再由 bindRun 里的 applyCustomChrome 按真实形态重挂。 */
    applyCustomChrome(run);
  }
  // plus01&02 示例：标题别再显示"二分查找 · 数组视图"（B 树/图/栈那些根本不是数组）
  if (isPlus(algorithm)) {
    const plusItem = plusCase(algorithm);
    root.querySelector('.win-sub').textContent = (plusItem ? plusItem.pkgName : '示例库') + ' · ' + (plusItem ? plusItem.title : '示例');
    root.querySelector('.vh-title').textContent = '示例视图';
    root.querySelector('.vh-sub').textContent = plusItem ? plusItem.title : '';
  }
  host.append(root);

  if (!document.querySelector('.vizwin[data-full="true"]')) {
    document.body.classList.remove('is-viz-full');
  }

  const $ = (selector) => root.querySelector(selector);
  const vizHost = $('[data-viz-scene]');
  const explainHost = $('[data-explain-host]');
  const body = $('[data-viz-body]');
  const scene = $('[data-viz-scene]');
  const warn = $('[data-viz-warn]');
  const tickHost = $('[data-tl-ticks]');
  const playhead = $('[data-tl-playhead]');
  const ruler = $('[data-tl-ruler]');
  const transport = $('[data-tl-transport]');

  const view = { x: 0, y: 0, scale: 1, min: 0.01, maxFit: 3, max: 6 };
  let destroyed = false, fitFrame = null;
  const queueFit = () => {
    if (destroyed) return;
    if (fitFrame !== null) cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => { fitFrame = null; if (!destroyed) fitView(); });
  };
  let viz = null;
  let cStateTable = null;
  let structureView = null;
  /* 自定义代码里的链表：走 plus 的 link-2d（矩形结点 + 折线箭头 + 指针药丸），
     和 treeviz 的圆圈树视图分开 —— 用户 2026-11-30："这个本身是链表，可视化有问题（区分树，链表）" */
  let customList = null;
  let companion = null;              // 自定义代码：主视图之外的其它数据结构（数组/矩阵/其它链树图）
  let graphPreview = null;
  let graphLegend = null;            // 自定义代码的图：颜色说明（画面里有哪个标志就列哪一条）
  let customGraphSig = '';                // 自定义代码里图状结构的签名，变了才重建图预览
  /* 自定义代码的图：**游标真的到过**的顶点（累积；"这一步写了这条边"那种合成游标不算，
     否则建图阶段就把整张图染绿了，颜色再没有信息）。 */
  const customVisitedNodes = new Set();
  let graphExplanation = null;  let currentRun = run;
  let state = { stepIndex: 0, total: 0, playing: false, canPrev: false, canNext: false };

  function applyView() {
    scene.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  }

  function warnIfCanvasTiny() {
    const w = Math.round(body.clientWidth);
    const h = Math.round(body.clientHeight);
    const tiny = w < 240 || h < 170;
    warn.hidden = !tiny;
    if (tiny) warn.textContent = structured ? '可视区较小，可以点「全屏」放大查看结构。' : `可视区只有 ${w}×${h}px，数组会被压得很小：可以点「全屏」放大查看。`;
  }

  function fitView() {
    /* 合并（PR #66 §1）：主分支的可滚动树表不取景；plus 结构族卡片也不取景（各管各的 return） */
    /* plus01&02 的**结构族**示例是"文档流卡片"（每层一张卡），本来就按容器宽度排好版，
       不能被视口的自动取景缩放：否则上一轮的 scale 会被继承/反复相乘，
       卡越走越小、最后看不见。这里对结构族 plus 运行只把视图复位成 1:1。
       数组族 plus 仍然走本项目的数组链路，照旧自动取景。
       **自定义代码是例外**（用户 2026-11-30）：它的多卡结构视图每一步都要重新取景 ——
       结构会长大（数组变长、树长高、多出一张卡），不取景就会被挤出视口。 */
    if (!structureView && currentRun && currentRun.plus && currentRun.structure !== 'array'
      && currentRun.algorithm !== 'custom-engine') {
      view.scale = 1; view.x = 0; view.y = 0;
      applyView();
      warnIfCanvasTiny();
      return;
    }
    const cw = body.clientWidth || 1;
    const ch = body.clientHeight || 1;
    const sw = scene.offsetWidth || 1;
    const sh = scene.offsetHeight || 1;
    const fit = Math.min(cw / sw, ch / sh) * 0.92;
    view.scale = Math.min(view.maxFit, Math.max(view.min, fit));
    view.x = 0;
    view.y = 0;
    applyView();
    warnIfCanvasTiny();
  }

  let panning = false;
  let panStart = { x: 0, y: 0 };
  body.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest?.('button, select, input, .bsviz-explain')) return;
    body.focus({preventScroll:true});
    panning = true;
    panStart = { x: event.clientX - view.x, y: event.clientY - view.y };
    body.classList.add('is-panning');
    body.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  body.addEventListener('pointermove', (event) => {
    if (!panning) return;
    view.x = event.clientX - panStart.x;
    view.y = event.clientY - panStart.y;
    applyView();
  });
  const stopPan = () => { panning = false; body.classList.remove('is-panning'); };
  body.addEventListener('pointerup', stopPan);
  body.addEventListener('pointercancel', stopPan);
  body.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    const rect = body.getBoundingClientRect();
    const cx = event.clientX - rect.left - rect.width / 2;
    const cy = event.clientY - rect.top - rect.height / 2;
    const next = Math.min(view.max, Math.max(view.min, view.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12)));
    const k = next / view.scale;
    view.x = cx - (cx - view.x) * k;
    view.y = cy - (cy - view.y) * k;
    view.scale = next;
    applyView();
  }, { passive: false });

  const onHomeKey = (event) => {
    if (event.key !== 'Home') return;
    if (!host.contains(document.activeElement)) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) return;
    event.preventDefault();
    fitView();
  };
  window.addEventListener('keydown', onHomeKey);

  $('[data-viz-view-reset]').addEventListener('click', fitView);
  $('[data-viz-replay]').addEventListener('click', () => viz?.playEnterAnimation());

  const fullBtn = $('[data-viz-full]');
  let fitTimer = null;

  function setFull(on) {
    root.dataset.full = on ? 'true' : 'false';
    document.body.classList.toggle('is-viz-full', on);
    if (on) {
      root.style.left = '';
      root.style.top = '';
      root.style.width = '';
      root.style.height = '';
    }
    if (on) { root.setAttribute('role','dialog'); root.setAttribute('aria-modal','true'); root.setAttribute('aria-label', sorting ? '排序可视化' : '二分查找可视化'); }
    else { root.removeAttribute('role'); root.removeAttribute('aria-modal'); root.removeAttribute('aria-label'); }
    if (fullBtn) {
      fullBtn.textContent = on ? '退出全屏' : '全屏';
      fullBtn.title = on ? '退出全屏（Esc）' : '铺满整个屏幕（Esc 退出）';
      fullBtn.setAttribute('aria-pressed', String(on));
    }
    queueFit();
    if (fitTimer) clearTimeout(fitTimer);
    fitTimer = setTimeout(() => { fitTimer = null; fitView(); }, 260);
  }
  fullBtn.addEventListener('click', () => setFull(root.dataset.full !== 'true'));
  const onEsc = (event) => {
    if (event.key === 'Tab' && root.dataset.full === 'true') {
      const controls = [...root.querySelectorAll('button:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(node=>node.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    if (event.key === 'Escape' && root.dataset.full === 'true') {
      event.preventDefault();
      setFull(false);
    }
  };
  window.addEventListener('keydown', onEsc);

  function renderRuler(total) {
    ruler.setAttribute('aria-valuemin', '1');
    const count = Math.max(1, total);
    const tickCount = Math.min(count, 100);
    const sampled = tickCount < count;
    tickHost.classList.toggle('is-sampled', sampled);
    tickHost.replaceChildren(...Array.from({ length: tickCount }, (_, tickIndex) => {
      const index = sampled ? Math.round(tickIndex * (count - 1) / (tickCount - 1)) : tickIndex;
      const tick = document.createElement('div');
      tick.className = 'tl-tick';
      tick.dataset.index = String(index);
      if (sampled) tick.style.left = ((index + 0.5) / count * 100) + '%';
      const dot = document.createElement('span');
      dot.className = 'tl-dot';
      const label = document.createElement('span'); label.className = 'tl-label'; label.textContent = String(index + 1);
      tick.title = `第 ${index + 1} 步`; tick.append(dot, label);
      return tick;
    }));
    ruler.setAttribute('aria-valuemax', String(count));
    updateLabelDensity();
  }

  function renderPlayhead() {
    const total = Math.max(1, state.total);
    const pos = ((state.stepIndex + 0.5) / total) * 100;
    const pct = `${Math.min(100, Math.max(0, pos))}%`;
    playhead.style.left = pct;
    ruler.setAttribute('aria-valuenow', String(state.stepIndex + 1));
    tickHost.querySelectorAll('.tl-tick').forEach(tick => {
      const index = Number(tick.dataset.index);
      tick.classList.toggle('is-done', index < state.stepIndex);
      tick.classList.toggle('is-current', index === state.stepIndex);
      tick.classList.toggle('is-end', index === state.total - 1);
    });
    ruler.setAttribute('aria-valuetext', `第 ${state.stepIndex + 1} 步，共 ${state.total} 步`);
    updateLabelDensity();
  }

  function updateLabelDensity() {
    const count = Math.max(1, tickHost.children.length);
    const width = ruler.clientWidth;
    const cellWidth = width / count;
    const stepWidth = width / Math.max(1, state.total);
    const stride = Math.max(1, Math.ceil(26 / Math.max(1, cellWidth)));
    [...tickHost.children].forEach((tick, tickIndex) => {
      const index = Number(tick.dataset.index);
      const current = index === state.stepIndex;
      const nearCurrent = state.stepIndex >= 0 && Math.abs(index - state.stepIndex) * stepWidth < 24;
      tick.querySelector('.tl-label').style.visibility = current || (!nearCurrent && (tickIndex % stride === 0 || tickIndex === count - 1)) ? 'visible' : 'hidden';
    });
  }

  let rulerPointer = null;
  function seekFromEvent(event) {
    if (!currentRun || !state.total) return;
    const rect = ruler.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
    const total = Math.max(1, state.total);
    const index = Math.min(total - 1, Math.max(0, Math.floor(ratio * total)));
    if (index !== state.stepIndex || state.playing) onSeek?.(index);
  }
  ruler.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || rulerPointer !== null || !currentRun || !state.total) return;
    ruler.focus({ preventScroll: true });
    ruler.setPointerCapture(event.pointerId);
    rulerPointer = event.pointerId;
    seekFromEvent(event);
  });
  ruler.addEventListener('pointermove', (event) => {
    if (event.pointerId === rulerPointer) seekFromEvent(event);
  });
  function stopRulerDrag(event) {
    if (event.pointerId === rulerPointer) rulerPointer = null;
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    ruler.addEventListener(type, stopRulerDrag);
  }
  ruler.addEventListener('keydown', (event) => {
    if (!currentRun || !state.total) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); event.stopPropagation(); onSeek?.(Math.max(0, state.stepIndex - 1)); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); onSeek?.(Math.min(state.total - 1, state.stepIndex + 1)); return; }
    if (event.key === 'Home') { event.preventDefault(); event.stopPropagation(); onSeek?.(0); return; }
    if (event.key === 'End') { event.preventDefault(); event.stopPropagation(); onSeek?.(state.total - 1); }
  });

  transport.addEventListener('click', (event) => {
    const button = event.target.closest('[data-t]');
    if (!button || button.disabled) return;
    const action = button.dataset.t;
    if (action === 'reset') { onTransport?.('reset'); viz?.playEnterAnimation(); }
    else if (action === 'last') onSeek?.(Math.max(0, state.total - 1), { stop: true });
    else onTransport?.(action);
  });

  function bindRun(nextRun) {
    currentRun = nextRun;
    if (!nextRun) return;
    /* 换了一次运行：图结构签名与"指针到过的顶点"都要清零，否则上一次的绿色顶点会留在新图上 */
    customGraphSig = '';
    customVisitedNodes.clear();
    /* 场景马上整块清空重建，旧的面板引用一并丢掉（否则下一步还会往已经摘下来的节点里画） */
    companion = null;
    graphLegend = null;
    customList = null;
    /* 自定义代码的标题/图例要等 run 到了才知道是"数组"还是"结构"（窗口是页面初始化时建的，
       那时还没有 run）。按 run.structure 重挂一次，避免"跑 Trie 却写着数组视图"。 */
    if (custom) applyCustomChrome(nextRun);
    if (viz) viz.destroy();
    scene.replaceChildren();
    if (structured) {
      /* 001 统一标准：树/森林、图、并查集共用一个结构视图内核，
         差异只在"帧适配器"。整幅结构画在 .viewport-scene 里，跟着视口一起取景。
         本步解释不用绝对定位浮层（会压住结构），而是排进结构视图自己的流里。 */
      graphExplanation = createExplanationPanel();
      structureView = createStructureView({ title: structureTitle, adapter: structureAdapter });
      structureView.setRun(nextRun);
      structureView.element.prepend(graphExplanation.explain);
      scene.append(structureView.element);
    } else if (c) {
      cStateTable=dAlgorithm(algorithm) ? createDStateTable(c) : createCStateTable(c);
      scene.append(cStateTable.element);
      graphExplanation=createExplanationPanel();
      explainHost.replaceChildren(graphExplanation.explain);
    } else if (graph) {
      // 第六章图算法本批不动：仍用原图预览 + 逐步高亮
      graphPreview = buildGraphPreview(nextRun.graph, graph.name);
      scene.append(graphPreview.element);
      graphExplanation = createExplanationPanel();
      explainHost.replaceChildren(graphExplanation.explain);
    } else if (custom && primaryViewOfRun(nextRun).layer) {
      /* 基本元素统一指向（与主菜单同源）：
         线性（链表）/ 树形 → treeviz；图状 → 项目图预览。都不再走 vendor/plus 的 svg-stage。
         注意：不能只看第 0 步 —— 数组里放树的写法（`@ds tree:`）前面几步还没有树层，
         只看第 0 步会把整段误分流到 plus 卡片上。判定只有一处：primaryViewOfRun。 */
      const { kind, layer: customFirstLayer } = primaryViewOfRun(nextRun);
      graphExplanation = createExplanationPanel();
      explainHost.replaceChildren(graphExplanation.explain);
      if (kind === 'list') {
        /* 链表：用 plus 的矩形链画法（和主界面/示例库同一个渲染器），不再套 treeviz 的圆圈 */
        customList = createCustomListView(scene);
      } else if (kind === 'graph') {
        const model = graphFromLayer(customFirstLayer);
        customGraphSig = model.nodes.join(',') + '|' + model.edges.map(edge => edge.join('-')).join(',');
        graphPreview = buildGraphPreview(model, '自定义代码 · 图状结构');
        /* 颜色说明紧跟图下面（进 .viewport-scene，导出动画里也有）：
           橙/绿/白/橙粗箭头各是什么意思，逐条写明，免得"整张图一路绿"却没人知道绿代表什么。 */
        graphLegend = createGraphLegend();
        scene.append(graphPreview.element, graphLegend.element);
      } else {
        structureView = createStructureView({ title: '自定义代码 · ' + structureKindLabel(kind), adapter: createLayerAdapter() });
        structureView.setRun(nextRun);
        scene.append(structureView.element);
      }
      /* 主视图一次只画一个结构，其余的数据结构（数组 / 矩阵 / 其它链树图）挂在下面一起显示。
         只按层的类型分派，不认识任何算法 —— 任何自定义代码都适用。 */
      companion = createCompanionPanel();
      scene.append(companion.element);
      companion.showStep(nextRun.steps[0], customFirstLayer?.id ?? null);
    } else if (nextRun.plus) {
      // plus01&02 demo library: arrays keep this project's array visualization (only frameBuilder swapped);
      // other families use the new prototype (vendor/plus + plus-viz.css). Existing styles/animations untouched.
      viz = createPlusView(vizHost, nextRun, { explainContainer: explainHost });
    } else viz = createVisualization(vizHost, {
      run: nextRun,
      explainContainer: explainHost,
      frameBuilder: useLegacy ? undefined : buildPrototypeArrayFrame,
    });
    renderRuler(nextRun.steps.length);
    queueFit();
  }

  function setStep(step, nextState = {}) {
    state = { ...state, ...nextState };
    /* 播放推进时也要把时间轴上的滑块/刻度跟着推到当前步（用户 2026-11-29：
       "滑块没有随着进行的步数移动"）。以前只有 syncControls 里调 renderPlayhead，
       单步/播放的这条路没有走到它，于是滑块一直停在原处。 */
    renderPlayhead();
    /* 「本步解释」里先把这一步执行的那行代码显示出来（用户 2026-11-29）。
       所有分支都走这里：图、并查集、结构视图、状态表，只要 run 里有源码行就写。 */
    if (step && graphExplanation?.setCode) graphExplanation.setCode(codeLineOf(currentRun, step));
    /* 伴生视图：不管主视图是树、图还是链，这一步观测到的数组/矩阵/其它结构都在下面同步刷新。
       主视图那一层（layerOf 选中的）要排除，否则同一个结构会画两遍。 */
    if (companion && step) {
      const primaryLayer = currentRun?.algorithm === 'custom-engine' ? layerOf(step) : null;
      /* 链表视图已经把**所有** style 3 的链都画成卡片了，伴生面板就不要再重复列一遍；
         其余层（数组 / 矩阵 / 树 / 图）照常挂在下面。 */
      companion.showStep(
        customList ? { ...step, layers: (step.layers || []).filter((layer) => !layer || layer.style !== 3) } : step,
        customList ? null : (primaryLayer?.id ?? null),
      );
    }
    if (customList && step) {
      const drawn = customList.showStep(step);
      if (graphExplanation) {
        const lists = (step.layers || []).filter((layer) => layer && layer.style === 3);
        graphExplanation.caption.textContent = step.description ?? ('第 ' + (step.stepIndex + 1) + ' 步');
        graphExplanation.status.textContent = lists.length
          ? lists.map((layer) => (layer.data?.name || layer.title || '链') + '：' + ((layer.data?.nodes || []).length) + ' 个结点').join(' ｜ ')
          : '这一步没有可画的链表（指针为空）。';
        void drawn;
      }
    }
    if (structureView && step) {
      const beforeWidth = scene.offsetWidth;
      const beforeHeight = scene.offsetHeight;
      structureView.showStep(step);
      if (graph) {
        const { action, detail } = describeGraphStep(currentRun, step);
        graphExplanation.caption.textContent = action;
        graphExplanation.status.textContent = detail;
      } else if (unionFind) {
        graphExplanation.caption.textContent = step.description;
        graphExplanation.status.textContent = '集合数量：' + step.variables.setCount
          + (step.variables.findPath ? ' ｜ 查找路径：' + step.variables.findPath.join(' → ') : '');
      } else {
        graphExplanation.caption.textContent = step.description ?? '第 ' + (step.stepIndex + 1) + ' 步';
        graphExplanation.status.textContent = step.done ? '运行结束' : '';
      }
      /* 结构会随步骤长大/变小（哈夫曼每合并一次多一层、B/B+ 树会分裂、BST 会插入）。
         画布尺寸一变就重新取景，保证"每一步都能框住全部要素"；尺寸没变时不动，
         以免把用户手动拖拽/缩放后的视角每步都重置掉。 */
      if (scene.offsetWidth !== beforeWidth || scene.offsetHeight !== beforeHeight) queueFit();
    }
    if (graphPreview && step) {
      if (currentRun?.algorithm === 'custom-engine') {
        /* 自定义代码的图：**和主菜单/示例库同一套画法**（同一个 bfs-preview 组件 + 同样的逐步高亮）。
           两件事要自己做：
             ① 图是"逐步长出来"的：节点/边集合一变就按新结构重建（预览只做高亮，不增删元素）；
             ② 主菜单的高亮数据来自算法自己输出的 variables，自定义代码没有，就从运行期事实翻：
                当前顶点 = 这一行的指针指向谁，当前边 = 指针这一步从哪挪到哪，
                走过的顶点 = 以往各步的当前顶点累积。 */
        const layer = layerOf(step);
        const model = layer ? graphFromLayer(layer) : null;
        if (model) {
          const signature = model.nodes.join(',') + '|' + model.edges.map(edge => edge.join('-')).join(',');
          if (signature !== customGraphSig) {
            customGraphSig = signature;
            /* 只换图自己那一个节点（用户 2026-11-30：导出动画里非图结构跑到一半就没了、回拖也找不到）。
               以前这里写 `scene.replaceChildren(新图)`，会把同一场景里的伴生视图一起摘掉；节点被摘掉后
               后面每步再怎么往里画都上不了屏幕，只能重跑一次才恢复。 */
            const nextPreview = buildGraphPreview(model, '自定义代码 · 图状结构');
            swapSceneChild(scene, graphPreview?.element ?? null, nextPreview.element);
            graphPreview = nextPreview;
            queueFit();
          }
          const highlight = graphStepVariables(layer, [...customVisitedNodes]);
          const variables = highlight.variables;
          const current = variables.currentNode;
          const changedVertex = variables.focusVertex;
          const walk = variables.walk;
          graphPreview.showStep({ variables });
          /* "到过"只认**游标真的走过去**：源码里的真指针停在哪，或指针沿一条边挪动。
             建图阶段写边合成的那个 cursor（`fromEdge`）不算 —— 一张 4 顶点的图刚建完就全绿，
             颜色就废了（用户 2026-11-30）。本步的顶点靠橙底表达，绿只表示"以前到过"。 */
          if (walk !== undefined) customVisitedNodes.add(walk);
          const pointers = (layer.roles?.pointers ?? []).map(pointer => pointer.label ?? pointer.id);
          /* 说明文字也照主菜单的写法：主菜单的第一行是**这一步在图上干了什么**
             （"从队首取出 B…"），这里换成运行期事实版，按"最本步"到"最闲"排：
               写了边 → 改了某个顶点的值 → 指针沿边走 → 停在顶点 → 什么都没动。 */
          const labelOfNode = id => (layer.data?.nodes ?? []).find(node => String(node.id) === String(id))?.label ?? id;
          const move = (layer.roles?.moved ?? [])[0];
          const active = layer.roles?.activeEdge ?? null;
          graphExplanation.caption.textContent = active
            ? '这一步写了边 ' + labelOfNode(active.from) + ' → ' + labelOfNode(active.to)
            : changedVertex !== undefined
              ? '这一步改了顶点 ' + changedVertex + ' 的 ' + (variables.focusName || '状态')
                + (variables.focusValue ? ' → ' + variables.focusValue : '（新值还没采到）')
              : move
                ? '指针 ' + (move.name || 'cur') + ' 沿 ' + labelOfNode(move.from) + ' → ' + labelOfNode(move.to) + ' 前进'
                : current !== undefined
                  ? '停在顶点 ' + current + '，还没有离开'
                  : (step.description ?? '第 ' + (step.stepIndex + 1) + ' 步');
          const vertexValues = layer.data?.vertexValues;
          graphExplanation.status.textContent = [
            pointers.length ? '指针：' + pointers.join('、') : '',
            vertexValues ? '顶点下方数字＝' + vertexValues.name + '：[' + (vertexValues.labels || []).join(' ') + ']' : '',
            customVisitedNodes.size ? '游标到过：' + [...customVisitedNodes].join(' → ') : '',
          ].filter(Boolean).join(' ｜ ');
          /* 图例按这一步画面里真有的标志重列（橙/绿/白/橙粗箭头/顶点下方小字） */
          if (graphLegend) {
            graphLegend.showStep({
              vertexCount: (layer.data?.nodes ?? []).length,
              visited: [...customVisitedNodes],
              current,
              changed: changedVertex,
              edge: variables.currentEdge,
              badgeName: vertexValues?.name ?? '',
            });
          }
        } else {
          graphExplanation.caption.textContent = step.description ?? '第 ' + (step.stepIndex + 1) + ' 步';
          graphExplanation.status.textContent = '';
          /* 这一步没有图可画 → 颜色说明也一起收起来，不留上一次的说明 */
          if (graphLegend) graphLegend.showStep({});
        }
      } else {
        graphPreview.showStep(step);
        const { action, detail } = describeGraphStep(currentRun, step);
        graphExplanation.caption.textContent = action;
        graphExplanation.status.textContent = detail;
      }
    }
    if (cStateTable && step) {
      cStateTable.showStep(step);
      graphExplanation.caption.textContent=step.description;
      graphExplanation.status.textContent='第 ' + (step.stepIndex+1) + ' 步 · ' + (step.done ? '运行结束' : '状态表显示本步快照');
    }
    if (viz && step && (useLegacy || viz.getStep() !== step)) viz.showStep(step);
    /* 自定义代码：**每一步之后都重新取景**（用户 2026-11-30：要让视口缩放到能完整盖住所有数据结构）。
       结构会随步骤长大/变小（数组变长、树长高、多出一张卡），只按"尺寸变了"取景会漏掉
       "卡片数量变了但总尺寸没变"的情况；每步取景一次最稳，代价只是一帧后读一次布局。
       queueFit 是 rAF 延后的，DOM 已经更新完才量，所以量到的是这一步的真实内容。 */
    if (currentRun?.algorithm === 'custom-engine') queueFit();
    const active = Boolean(currentRun && state.total > 0);
    const play = $('#playBtn');
    const label = state.playing ? '暂停' : '播放';
    play.dataset.t = state.playing ? 'pause' : 'play';
    play.setAttribute('aria-label', label); play.title = label;
    $('[data-play-label]').textContent = label;
    play.querySelector('svg').innerHTML = state.playing ? '<path d="M3 2h2v9H3z M7 2h2v9H7z"/>' : '<path d="M3.5 2.5 10.5 7 3.5 11.5z"/>';
    play.disabled = !active || (!state.canNext && !state.playing);
    $('#prevBtn').disabled = !active || !state.canPrev;
    $('#nextBtn').disabled = !active || !state.canNext;
    $('#resetBtn').disabled = !active;
    $('[data-t="last"]').disabled = !active || !state.canNext;
    ruler.setAttribute('aria-disabled', String(!active));
    ruler.tabIndex = active ? 0 : -1;
    root.dataset.empty = String(!active);
    if (active) renderPlayhead();
    else {
      ruler.setAttribute('aria-valuenow','0');
      ruler.setAttribute('aria-valuemin','0');
      ruler.setAttribute('aria-valuemax','0');
      ruler.setAttribute('aria-valuetext','尚未创建运行');
    }
  }

  renderRuler(run ? run.steps.length : 0);
  if (run) bindRun(run);
  else {
    const empty = document.createElement('p'); empty.className = 'viz-empty';
    empty.textContent = structured ? '填写输入并运行，这里显示结构执行过程。' : c ? '填写输入并运行。动画视图待接入，当前使用状态表。' : '填入示例并开始分析，查看真实执行过程。'; scene.append(empty);
    applyView();
  }
  setStep(run?.steps[0] ?? null, {stepIndex:run ? 0 : -1,total:run?.steps.length ?? 0,canPrev:false,canNext:Boolean(run && run.steps.length > 1),playing:false});

  const observer = new ResizeObserver(queueFit); observer.observe(body);
  const rulerObserver = new ResizeObserver(updateLabelDensity); rulerObserver.observe(ruler);
  const bar = $('.win-bar'); let drag = null;
  bar.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button') || root.dataset.full === 'true') return;
    const box = root.getBoundingClientRect(), bounds = host.getBoundingClientRect();
    drag = {x:event.clientX,y:event.clientY,left:box.left-bounds.left,top:box.top-bounds.top};
    root.style.width = box.width+'px'; root.style.height = box.height+'px';
    root.classList.add('is-dragging'); bar.setPointerCapture(event.pointerId); event.preventDefault();
  });
  bar.addEventListener('pointermove', event => {
    if (!drag) return;
    root.style.left = Math.max(0,Math.min(host.clientWidth-root.offsetWidth,drag.left+event.clientX-drag.x))+'px';
    root.style.top = Math.max(0,Math.min(host.clientHeight-root.offsetHeight,drag.top+event.clientY-drag.y))+'px';
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) bar.addEventListener(type,()=>{drag=null;root.classList.remove('is-dragging');});

  return {
    el: root,
    setRun: bindRun,
    setStep,
    fitView,
    replay: () => (customList ? customList.playEnterAnimation() : structureView ? structureView.playEnterAnimation() : viz?.playEnterAnimation()),
    destroy: () => {
      destroyed = true; observer.disconnect(); rulerObserver.disconnect();
      if (fitFrame !== null) cancelAnimationFrame(fitFrame);
      window.removeEventListener('keydown', onHomeKey);
      window.removeEventListener('keydown', onEsc);
      if (root.dataset.full === 'true' || document.body.classList.contains('is-viz-full')) setFull(false);
      if (fitTimer) { clearTimeout(fitTimer); fitTimer = null; }
      viz?.destroy();
      structureView?.destroy();
      customList?.destroy();
      root.remove();
    }
  };
}
