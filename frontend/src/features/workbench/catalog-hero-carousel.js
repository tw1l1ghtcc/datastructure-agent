/**
 * 课程目录 hero 里的「算法条」：把原来那排写死的数字（1 3 5 7 9）换成**一条横向算法卡片条**，
 * 每次进目录随机挑一批工作台主界面里的算法。
 *
 * 形态照用户给的参考（`tem/01/bag01 - 副本` 那个 three.js 相片条）：一条**弧形**的卡片带，
 * 中间那张正对观众、最大最亮，两侧顺着弧线转开、往后退、变小变暗，再往外的被容器裁掉。
 * 立体感用纯 CSS 3D 复刻（perspective + preserve-3d + rotateY/translateZ 摆成圆弧），**不引 three.js**：
 *   · JS 只给每张卡一个"离中心几格"的 `--d`（拖拽时是小数，所以跟手）；
 *   · 几何全在 CSS：`rotateY(d × 24°) translateZ(430px)`，近大远小由镜头透视自然产生。
 * 拖拽/滚轮/方向键左右推，空闲时自己一格一格往前走；**鼠标单击只把那张转到中间，双击才进算法**；
 * 条里放的是**主界面全部算法**（顺序每次随机），并且是**无限循环**的（推到尽头会接回另一端）。
 *
 * 三条约定：
 *   · 算法清单**只有一个来源** —— `algorithm-menu.js` 的 `workbenchChapters()`，菜单里有什么这里才有什么；
 *   · 随机只决定"挑哪几个、什么顺序"，不编造算法；
 *   · 尊重 `prefers-reduced-motion`：不自动推进、不做过渡（拖拽仍然可用）。
 */

/** 横向布局常量：卡片宽 + 间距（必须与 CSS 里 .hero-carousel-item 的 width 和 gap 一致） */
export const ITEM_W = 210;
export const ITEM_GAP = 18;
export const ITEM_STEP = ITEM_W + ITEM_GAP;

/** 章节结构 → 扁平条目 [{id, title, chapter}] */
export function heroItemsFromChapters(chapters = []) {
  const out = [];
  for (const [chapter, rows] of chapters) {
    for (const [id, title] of rows || []) {
      if (!id || !title) continue;
      out.push({ id: String(id), title: String(title), chapter: String(chapter ?? '') });
    }
  }
  return out;
}

/**
 * 洗牌后取 `count` 个（不重复）。`count <= 0` 表示**全部**（默认：主界面所有算法都进条里，
 * 只是顺序每次随机）。`random` 可注入，测试里用固定序列。
 */
export function pickHeroItems(items = [], { count = 0, random = Math.random } = {}) {
  const pool = Array.isArray(items) ? items.slice() : [];
  const asked = Math.floor(count) || 0;
  const want = asked > 0 ? Math.min(asked, pool.length) : pool.length;
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, want);
}

const el = (doc, tag, className, text) => {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const setVar = (node, name, value) => {
  if (!node || !node.style) return;
  if (typeof node.style.setProperty === 'function') node.style.setProperty(name, String(value));
  else node.style[name] = String(value);
};

/**
 * 建算法条。
 * @param {Element} host 挂载点
 * @param {{items?:Array, onPick?:Function, doc?:Document, autoSpin?:boolean, count?:number,
 *          random?:Function, reduceMotion?:boolean, intervalMs?:number}} options
 */
export function createHeroCarousel(host, {
  items = [],
  onPick = () => {},
  doc = (host && host.ownerDocument) || globalThis.document,
  autoSpin = true,
  count = 0,
  random = Math.random,
  reduceMotion = null,
  intervalMs = 2800,
} = {}) {
  const pool = Array.isArray(items) ? items : [];
  const root = el(doc, 'div', 'hero-carousel');
  const track = el(doc, 'div', 'hero-carousel-track');
  root.append(track);
  if (host) host.append(root);

  const prefersReduced = () => {
    if (reduceMotion !== null) return Boolean(reduceMotion);
    try { return Boolean(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; }
  };
  const reduced = prefersReduced();

  let shown = [];
  let active = 0;
  let drag = null;
  let timer = null;
  /* 双击判定：上一次点的是哪张、什么时候 */
  let lastTap = { id: null, at: 0 };

  /* 真 DOM 用 childNodes(NodeList)；简单假 DOM 里 replaceChildren 只写 children，两种都认 */
  const cards = () => {
    const live = (track && track.childNodes) || [];
    const nodes = live.length ? live : ((track && track.children) || []);
    const list = [];
    for (let i = 0; i < nodes.length; i += 1) list.push(nodes[i]);
    return list;
  };

  /**
   * 立体感的算法：卡片摆在一条**圆弧**上（CSS 用 `rotateY(d*角) translateZ(半径)` 画），
   * 中间那张正对观众、最靠前，两侧顺着弧线转开、往后退、变淡变暗 —— 与
   * `tem/01/bag01 - 副本` 那个 three.js 相片条同一套观感（近大远小、侧片透视收缩、外侧被容器裁掉）。
   * 这里只给每张卡算一个"距离 d"（可带小数，拖拽时才跟手），几何全交给 CSS。
   */
  function layout(frac = 0) {
    const n = shown.length;
    const half = n / 2;
    cards().forEach((node, i) => {
      /* 环形距离：把 (i - active) 折算到 [-n/2, n/2)。于是"最后一张"的左边就是"第一张" ——
         整条可以一直推下去（**无限循环**），跨越远端的卡片在看不见的地方换位，肉眼无感。 */
      let d = (i - active) - frac;
      if (n > 2) d = ((d + half) % n + n) % n - half;
      const far = Math.abs(d);
      setVar(node, '--d', d.toFixed(3));
      /* 曲线放缓：让 ±4、±5 格也还看得见（"卡片往左右延申"），更远的才隐去 */
      setVar(node, '--opacity', Math.max(0.05, 1 - far * 0.17).toFixed(3));
      setVar(node, '--dim', Math.max(0.4, 1 - far * 0.1).toFixed(3));
      if (node.dataset) {
        node.dataset.active = String(Math.abs(d) < 0.5);
        node.dataset.distance = String(Math.round(d));
      }
    });
    setVar(track, '--frac', Number(frac).toFixed(3));
  }

  function render(list) {
    shown = list;
    if (track.replaceChildren) {
      track.replaceChildren(...list.map((item, i) => {
        const button = el(doc, 'button', 'hero-carousel-item');
        button.type = 'button';
        button.dataset.algorithm = item.id;
        button.setAttribute?.('aria-label', '进入算法工作台：' + item.title + (item.chapter ? '（' + item.chapter + '）' : ''));
        button.append(el(doc, 'b', '', item.title), el(doc, 'small', '', item.chapter || ''));
        button.addEventListener?.('click', (event) => {
          /* 拖拽结束浏览器会补一个 click：位移超过 8px 就当拖拽，不处理 */
          if (drag && drag.moved > 8) { event?.preventDefault?.(); return; }
          /* 键盘 Enter/空格触发的 click 的 detail 是 0 —— 直接进，别让键盘用户没法用 */
          if (event && event.detail === 0) { onPick(item.id); return; }
          /* 鼠标单击**不移动卡片**：一旦把这张转到中间，第二下就落到别的卡上，
             浏览器再也不会给出 dblclick（用户 2026-11-30："双击没用"）。
             所以单击只做一次"点到你了"的轻微反馈，真正进算法靠双击。 */
          /* 先判"这是不是第二下"：连点两次 → 进算法，把单击的反馈一并清掉 */
          const now = Date.now();
          if (lastTap.id === item.id && now - lastTap.at <= 420) {
            lastTap = { id: null, at: 0 };
            if (button.dataset) delete button.dataset.picked;
            onPick(item.id);
            return;
          }
          lastTap = { id: item.id, at: now };
          /* 单击：给一圈"点到你了"的反馈，但**不移动卡片** */
          if (button.dataset) button.dataset.picked = 'true';
          const pickedTimer = globalThis.setTimeout?.(() => { if (button.dataset) delete button.dataset.picked; }, 320);
          if (pickedTimer && typeof pickedTimer.unref === 'function') pickedTimer.unref();
        });
        /* 原生 dblclick 也接上（有些浏览器/触控板会直接给这个事件） */
        button.addEventListener?.('dblclick', (event) => {
          if (drag && drag.moved > 8) { event?.preventDefault?.(); return; }
          lastTap = { id: null, at: 0 };
          onPick(item.id);
        });
        button.addEventListener?.('focus', () => { if (active !== i) { active = i; layout(); } });
        return button;
      }));
    }
    active = Math.min(active, Math.max(0, list.length - 1));
    if (root.dataset) root.dataset.count = String(list.length);
    layout();
  }

  const step = (dir) => {
    if (!shown.length) return;
    active = (active + dir + shown.length) % shown.length;
    layout();
  };

  /* 拖拽：跟手推条，松手吸附到最近一张 */
  const onPointerDown = (event) => {
    /* 注意：这里**不**立刻 setPointerCapture —— 那样 pointerup 会被重定向到容器，
       click/dblclick 的 target 也就变成了容器，卡片上的点击（含双击）全部失效。
       等指针真的移动超过阈值（确认是拖拽）再捕获。 */
    drag = { x: event.clientX ?? 0, moved: 0, pointerId: event.pointerId, captured: false };
    stopAuto();
  };
  const onPointerMove = (event) => {
    if (!drag) return;
    const dx = (event.clientX ?? 0) - drag.x;
    drag.moved = Math.max(drag.moved, Math.abs(dx));
    drag.dx = dx;
    if (!drag.captured && drag.moved > 6) {
      drag.captured = true;
      root.setPointerCapture?.(drag.pointerId);
    }
    /* 跟手：手指移动 1 张卡的距离 = 圆环转 1 格（小数距离让整个过程连续） */
    layout(-dx / ITEM_STEP);
  };
  const onPointerUp = () => {
    if (!drag) return;
    const dx = drag.dx ?? 0;
    const cells = Math.round(Math.abs(dx) / ITEM_STEP);
    /* 往左拖 = 看后面的卡片（active 前进）；往右拖 = 回看前面的 */
    const dir = dx < 0 ? 1 : -1;
    drag = null;
    if (cells > 0) step(dir * cells);
    else layout();
    startAuto();
  };
  root.addEventListener?.('pointerdown', onPointerDown);
  root.addEventListener?.('pointermove', onPointerMove);
  root.addEventListener?.('pointerup', onPointerUp);
  root.addEventListener?.('pointercancel', onPointerUp);
  root.addEventListener?.('pointerleave', onPointerUp);
  /* 滚轮控制这条算法带：竖向、横向滚轮都认；拦掉默认滚动，免得"想推条却滚走了整页" */
  root.addEventListener?.('wheel', (event) => {
    const dx = Number(event?.deltaX) || 0;
    const dy = Number(event?.deltaY) || 0;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (!delta) return;
    event.preventDefault?.();
    stopAuto();
    step(delta > 0 ? 1 : -1);
    startAuto();
  }, { passive: false });
  root.addEventListener?.('keydown', (event) => {
    if (event?.key === 'ArrowRight') { event.preventDefault?.(); step(1); }
    else if (event?.key === 'ArrowLeft') { event.preventDefault?.(); step(-1); }
  });

  function startAuto() {
    if (!autoSpin || reduced || timer || typeof globalThis.setInterval !== 'function') return;
    timer = globalThis.setInterval(() => step(1), intervalMs);
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  function stopAuto() {
    if (timer && typeof globalThis.clearInterval === 'function') globalThis.clearInterval(timer);
    timer = null;
  }

  render(pickHeroItems(pool, { count, random }));
  startAuto();

  return {
    element: root,
    get items() { return shown.slice(); },
    get activeIndex() { return active; },
    /** 每次进目录换一批/换顺序（随机出现） */
    shuffle() { active = 0; render(pickHeroItems(pool, { count, random })); },
    setItems(next) {
      pool.splice(0, pool.length, ...(Array.isArray(next) ? next : []));
      active = 0;
      render(pickHeroItems(pool, { count, random }));
    },
    next() { step(1); },
    prev() { step(-1); },
    destroy() {
      stopAuto();
      drag = null;
      root.remove?.();
    },
  };
}
