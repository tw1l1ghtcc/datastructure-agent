/**
 * 学习笔记右侧目录（任务 003）
 *
 * 需求（用户 2026-11-25 指定）：
 *   · 学习笔记的**每个单元**（绪论不算）右侧都有目录；
 *   · 目录是「序号 + 标题」纵向排列，装在一个**有限框**里 —— 一次最多放 6 条，超出在框内滚轮滚动；
 *   · 鼠标悬停要有变色提示；（下面「自加特效」是额外做的）
 *
 * 目录条目从**已经渲染好的笔记标题**里取，不在构建期生成：
 *   ① 笔记 HTML 是 `npm run build:notes` 的产物，改一版目录就得重跑构建，
 *      而本机没有 katex/marked（构建跑不了）——运行时收集才不会被构建链卡住；
 *   ② 标题层级由 markdown 深度决定（`##` → h3、`###` → h4），所以只收 h3/h4：
 *      章名（h2）不进目录，"定义、长度与空表"这类细节（h5）太碎也不进。
 *
 * 自加的特效（都满足「该动才动」）：
 *   1. 滑动指示条：当前小节的高亮条在条目间滑动（transform 补间，不重排）；
 *   2. 阅读进度线：框左边缘一条随滚动增长的渐变线；
 *   3. 悬停：底色 + 序号变色调 + 轻微右移（CSS，纯视觉提示）；
 *   4. 入场错峰：换单元时条目依次淡入（只在新单元装载时播一次）；
 *   5. 点击跳转后目标标题短暂高亮（900ms 后自己撤掉，不常驻）；
 *   6. 自动跟随：当前小节被滚出框外时，框内自己滚回来（不带动整页）。
 *   `prefers-reduced-motion` 时全部退化为静态（CSS 媒体查询 + JS 侧不播入场）。
 */

/** 目录框一次最多放 6 条（用户指定），超出的靠框内滚动 */
export const MAX_TOC_ROWS = 6;
/** 单条行高（px）：CSS 里 `--toc-row-h` 与这里必须一致，否则"6 条"就对不上 */
export const TOC_ROW_HEIGHT = 34;
/** 绪论（第一章 · 数据结构概述）不挂目录：用户要求"从第一章开始，绪论不算" */
export const TOC_SKIP_UNITS = new Set(['intro']);

/** 该单元要不要挂目录 */
export function tocEnabledFor(unit) {
  const id = String(unit ?? '').trim();
  return Boolean(id) && !TOC_SKIP_UNITS.has(id);
}

/** "2.1.1 线性表的定义" → { number: '2.1.1', title: '线性表的定义' }；没序号时 number 为空 */
export function splitHeadingNumber(text) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return { number: '', title: '' };
  const match = /^(\d+(?:\.\d+)*)\.?\s*(.*)$/.exec(raw);
  if (!match || !match[2]) return { number: '', title: raw };
  return { number: match[1], title: match[2].trim() };
}

/**
 * 标题列表 → 目录条目。只收 h3（小节，2.1 …）与 h4（子节，2.1.1 …）。
 * @param {Array<{tag?:string, level?:number|string, text:string, id?:string, element?:object}>} headings
 */
export function tocEntriesFrom(headings) {
  const entries = [];
  for (const heading of headings ?? []) {
    const tag = String(heading?.tag ?? '').toLowerCase();
    const level = tag === 'h3' ? 1 : tag === 'h4' ? 2 : 0;
    if (!level) continue;
    const { number, title } = splitHeadingNumber(heading.text);
    if (!title) continue;
    entries.push({
      index: entries.length,
      level,
      number,
      title,
      id: String(heading.id ?? ''),
      element: heading.element ?? null,
    });
  }
  return entries;
}

/**
 * 滚动到哪儿算"正在读哪一节"：返回最后一个"已经滚过阈值"的标题下标。
 * 纯函数（喂 tops 数组即可单测），DOM 那边只负责量 getBoundingClientRect().top。
 * @param {number[]} tops 各标题相对视口顶部的距离
 * @param {number} threshold 判定线（顶栏高度 + 一点余量）
 */
export function activeTocIndex(tops, threshold = 96) {
  const list = Array.isArray(tops) ? tops : [];
  if (!list.length) return -1;
  let active = 0;
  for (let i = 0; i < list.length; i += 1) {
    const top = Number(list[i]);
    if (Number.isFinite(top) && top <= threshold) active = i;
  }
  return active;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function prefersReducedMotion() {
  if (typeof globalThis.matchMedia !== 'function') return false;
  try { return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/**
 * 建目录。`mount` 是页面里那格 `<aside id="note-toc">`，条目由 `show()` 喂进来。
 * 不查 DOM、不猜层级：拿到的就是 ui.js 从文章里收集好的标题。
 */
export function createNoteToc({ mount, onSelect = () => {} } = {}) {
  if (!mount) throw new Error('createNoteToc 需要一个挂载点');
  const doc = mount.ownerDocument || globalThis.document;
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const head = el('div', 'note-toc-head');
  const caption = el('span', 'note-toc-caption', '目录');
  const counter = el('span', 'note-toc-count', '');
  head.append(caption, counter);

  const box = el('div', 'note-toc-box');
  /* 六条上限：行高与条数都写成自定义属性，CSS 的 max-height 直接乘出来，
     这样"一次最多 6 条"只有一个真值来源（这里），测试也能断言。 */
  box.style.setProperty('--toc-row-h', TOC_ROW_HEIGHT + 'px');
  box.style.setProperty('--toc-rows', String(MAX_TOC_ROWS));

  /* 三层分工（**滚动只发生在中间那层**）：
       .note-toc-box   带边框的"有限框"，不滚动 → 进度线/指示条钉在这里才不会跟着内容滚走
       .note-toc-scroll 真正滚动的那层，max-height = 行高 × 6
       .note-toc-list   条目 */
  const progress = el('span', 'note-toc-progress');
  progress.setAttribute('aria-hidden', 'true');
  const marker = el('span', 'note-toc-marker');
  marker.setAttribute('aria-hidden', 'true');
  marker.style.opacity = '0';
  const scroll = el('div', 'note-toc-scroll');
  scroll.style.maxHeight = TOC_ROW_HEIGHT * MAX_TOC_ROWS + 'px';
  const list = el('div', 'note-toc-list');
  scroll.append(list);
  box.append(progress, marker, scroll);

  mount.replaceChildren(head, box);
  mount.hidden = true;
  setLayoutToc(false);

  /* 目录收起时把布局收成一列：栅格第二列是 236px，留着会让正文白白窄一截 */
  function setLayoutToc(on) {
    const layout = mount.parentElement;
    if (layout && layout.dataset) layout.dataset.toc = on ? 'on' : 'off';
  }

  let rows = [];
  let entries = [];
  let groups = [];        // 折叠分组：每个一级条目（2.1…）+ 它下面的子节
  let active = -1;
  let shownUnit = '';

  /** 行在列表内容里的纵向位置：优先用真实布局（折叠后行高会变），量不到才退回"下标 × 行高" */
  function rowTopOf(index) {
    const row = rows[index];
    const top = row ? Number(row.offsetTop) : NaN;
    return Number.isFinite(top) ? top : index * TOC_ROW_HEIGHT;
  }

  /* 指示条：位置按"当前条目 - 框内已滚动的距离"算，框一滚就重算，
     所以它总停在**可见区域**里当前那一行旁边，而不会随内容滑出框外。 */
  function placeMarker() {
    if (active < 0 || !rows.length) { marker.style.opacity = '0'; return; }
    const rowTop = rowTopOf(active);
    const offset = Number(scroll.scrollTop || 0);
    const visible = rowTop >= offset && rowTop + TOC_ROW_HEIGHT <= offset + TOC_ROW_HEIGHT * MAX_TOC_ROWS;
    marker.style.transform = 'translateY(' + (rowTop + 6 - offset) + 'px)';
    marker.style.height = TOC_ROW_HEIGHT + 'px';
    marker.style.opacity = visible ? '1' : '0';
  }
  scroll.addEventListener('scroll', placeMarker);

  function groupOf(index) {
    return groups.find(group => group.childIndexes.includes(index)) || null;
  }

  function setGroupOpen(group, open) {
    if (!group) return;
    group.open = open;
    if (group.container) group.container.dataset.open = open ? '1' : '0';
    if (group.toggle) {
      group.toggle.setAttribute('aria-expanded', String(open));
      group.toggle.setAttribute('aria-label', (open ? '收起' : '展开') + '「' + group.label + '」的子节');
    }
  }

  /** 折叠/展开一个分组：把已经在看的小节一起收起来时，高亮移到父条目上 */
  function toggleGroup(group) {
    if (!group) return;
    const open = !group.open;
    setGroupOpen(group, open);
    if (!open && group.childIndexes.includes(active)) setActive(group.parentIndex);
    placeMarker();
    /* 高度是动画过渡的：动画结束后再摆一次指示条，免得停在过渡中间的位置 */
    setTimeout(placeMarker, 260);
  }

  function setActive(index) {
    if (!rows.length) return;
    const next = clamp(index, 0, rows.length - 1);
    if (next === active) return;
    if (active >= 0 && rows[active]) {
      rows[active].classList.remove('is-active');
      rows[active].removeAttribute('aria-current');
    }
    active = next;
    const row = rows[active];
    if (row) {
      row.classList.add('is-active');
      row.setAttribute('aria-current', 'true');
      /* 读到的是被折叠起来的小节 → 自动展开它所在的分组（不然"当前在哪"看不见） */
      const group = groupOf(active);
      if (group && !group.open) setGroupOpen(group, true);
      /* 自动跟随：当前条目滚出框外时，把框内滚动挪回来（不动整页） */
      const top = rowTopOf(active);
      const viewTop = Number(scroll.scrollTop ?? 0);
      const viewHeight = TOC_ROW_HEIGHT * MAX_TOC_ROWS;
      if (top < viewTop) scroll.scrollTop = top;
      else if (top + TOC_ROW_HEIGHT > viewTop + viewHeight) scroll.scrollTop = top + TOC_ROW_HEIGHT - viewHeight;
      placeMarker();
    }
  }

  function setProgress(ratio) {
    const value = Number(ratio);
    /* 条目装不满一屏时不需要进度线（画出来反而像"还剩很多没读"） */
    const needed = rows.length > MAX_TOC_ROWS;
    progress.style.height = needed && Number.isFinite(value) ? (clamp(value, 0, 1) * 100).toFixed(1) + '%' : '0%';
    progress.style.opacity = needed ? '1' : '0';
  }

  function select(index) {
    const entry = entries[index];
    if (!entry) return;
    setActive(index);
    onSelect(entry, index);
  }

  /**
   * 一行 = 「跳转按钮」+（有子节时）右侧「展开/收起」控件。
   * 用 div 包两个 button：button 里套 button 是非法的，屏幕阅读器也会乱。
   */
  function buildRow(entry, index, hasChildren) {
    const row = el('div', 'note-toc-row');
    row.dataset.index = String(index);
    row.dataset.level = String(entry.level);
    const jump = el('button', 'note-toc-jump');
    jump.setAttribute('type', 'button');
    if (entry.number) jump.append(el('span', 'note-toc-num', entry.number));
    jump.append(el('span', 'note-toc-title', entry.title));
    jump.addEventListener('click', () => select(index));
    row.append(jump);
    let toggle = null;
    if (hasChildren) {
      toggle = el('button', 'note-toc-toggle');
      toggle.setAttribute('type', 'button');
      toggle.setAttribute('aria-expanded', 'true');
      const caret = el('span', 'note-toc-caret', '▾');
      caret.setAttribute('aria-hidden', 'true');
      toggle.append(caret);
      row.append(toggle);
    }
    if (!entry.number) row.classList.add('is-unnumbered');
    row.title = (entry.number ? entry.number + ' ' : '') + entry.title;
    return { row, jump, toggle };
  }

  /**
   * 把条目排成"分组列表"：一级条目 = 一个分组（自己的行 + 子节容器），
   * 子节放进所属分组的容器里，容器高度由 CSS 过渡（grid-template-rows 0fr↔1fr）。
   * 返回的 rows 仍与 entries 下标一一对应，setActive 照旧按下标干活。
   */
  function buildList() {
    const nextRows = [];
    const nextGroups = [];
    const nodes = [];
    /* 先算"哪个一级条目有子节"：先建行再判断的话，父行已经建好了、没地方挂控件 */
    const childIndexesOf = new Map();
    let parent = -1;
    entries.forEach((entry, index) => {
      if (entry.level === 1) { parent = index; childIndexesOf.set(index, []); }
      else if (parent >= 0) childIndexesOf.get(parent).push(index);
    });

    let current = null;
    entries.forEach((entry, index) => {
      const childIndexes = entry.level === 1 ? (childIndexesOf.get(index) ?? []) : [];
      const built = buildRow(entry, index, childIndexes.length > 0);
      nextRows[index] = built.row;
      if (entry.level === 1) {
        const container = el('div', 'note-toc-group');
        container.dataset.open = '1';
        const inner = el('div', 'note-toc-group-inner');
        container.append(inner);
        current = {
          parentIndex: index,
          container,
          inner,
          toggle: built.toggle,
          childIndexes,
          open: true,
          label: (entry.number ? entry.number + ' ' : '') + entry.title,
        };
        nextGroups.push(current);
        /* 闭包要抓"本轮"的分组：抓 `current` 变量的话，点哪个控件都只会动最后一个分组 */
        const group = current;
        setGroupOpen(group, true);
        if (built.toggle) {
          built.toggle.addEventListener('click', event => {
            event.stopPropagation?.();          // 点控件只是折叠，不要顺带跳转
            toggleGroup(group);
          });
        }
        nodes.push(built.row, container);
      } else if (current) {
        current.inner.append(built.row);
      } else {
        /* 文档一开始就是子节（没有父条目）：自己开一个无控件分组，别把它丢掉 */
        const container = el('div', 'note-toc-group');
        container.dataset.open = '1';
        const inner = el('div', 'note-toc-group-inner');
        container.append(inner);
        current = { parentIndex: -1, container, inner, toggle: null, childIndexes: [], open: true, label: '' };
        nextGroups.push(current);
        current.inner.append(built.row);
        nodes.push(container);
      }
      if (entry.level === 2) current.childIndexes.push(index);
    });

    rows = nextRows;
    groups = nextGroups;
    return nodes;
  }

  function show(nextEntries, { unit = '' } = {}) {
    entries = Array.isArray(nextEntries) ? nextEntries : [];
    if (!entries.length) { hide(); return; }
    const nodes = buildList();
    const reduced = prefersReducedMotion();
    rows.forEach((row, index) => {
      /* 入场错峰：延迟写进自定义属性，CSS 里 animation-delay 用它；只给前 12 条排延迟 */
      row.style.setProperty('--toc-delay', String(reduced ? 0 : Math.min(index, 12) * 18));
    });
    list.replaceChildren(...nodes);
    counter.textContent = '共 ' + entries.length + ' 节';
    active = -1;
    marker.style.opacity = '0';
    scroll.scrollTop = 0;
    /* 入场动效只在新单元装载时播一次：同一个单元重复 show 不再重放 */
    const fresh = unit !== shownUnit;
    shownUnit = unit;
    mount.dataset.enter = fresh && !reduced ? '1' : '0';
    mount.dataset.rows = String(entries.length);
    mount.hidden = false;
    setLayoutToc(true);
    setProgress(0);
    setActive(0);
  }

  function hide() {
    mount.hidden = true;
    setLayoutToc(false);
    mount.dataset.rows = '0';
    mount.dataset.enter = '0';
    entries = [];
    rows = [];
    groups = [];
    active = -1;
    marker.style.opacity = '0';
    progress.style.height = '0%';
    progress.style.opacity = '0';
    scroll.scrollTop = 0;
    list.replaceChildren();
    counter.textContent = '';
    shownUnit = '';
  }

  function destroy() {
    hide();
    mount.replaceChildren();
  }

  return {
    element: mount,
    show,
    hide,
    destroy,
    setActive,
    setProgress,
    rows: () => rows.slice(),
    entries: () => entries.slice(),
    activeIndex: () => active,
  };
}

/**
 * 滚动联动：量每个标题的位置 → 算出当前小节 → 通知目录高亮 + 进度线。
 * 返回 detach（换单元或离开页面时必须调，否则监听会越积越多）。
 */
export function attachTocScrollSpy({ entries, toc, win = globalThis.window, doc = globalThis.document, threshold = 96 } = {}) {
  const list = Array.isArray(entries) ? entries.filter(entry => entry && entry.element) : [];
  if (!win || !toc || !list.length) return () => {};
  let frame = null;
  let detached = false;
  let lastActive = -1;

  const readTop = (element) => {
    if (typeof element.getBoundingClientRect !== 'function') return NaN;
    try { return element.getBoundingClientRect().top; } catch { return NaN; }
  };

  const measure = () => {
    if (detached) return;
    const active = activeTocIndex(list.map(entry => readTop(entry.element)), threshold);
    if (active !== lastActive) { lastActive = active; toc.setActive(active); }
    const root = doc && doc.documentElement;
    const viewport = Number(win.innerHeight) || 0;
    const total = root ? Number(root.scrollHeight) - viewport : 0;
    const offset = Number(win.scrollY ?? win.pageYOffset ?? 0);
    toc.setProgress(total > 0 ? offset / total : 0);
  };

  const schedule = () => {
    if (frame !== null || detached) return;
    const raf = typeof win.requestAnimationFrame === 'function'
      ? win.requestAnimationFrame.bind(win)
      : (fn) => setTimeout(fn, 16);
    frame = raf(() => { frame = null; measure(); });
  };

  win.addEventListener('scroll', schedule, { passive: true });
  win.addEventListener('resize', schedule);
  measure();

  return () => {
    if (detached) return;
    detached = true;
    win.removeEventListener?.('scroll', schedule);
    win.removeEventListener?.('resize', schedule);
  };
}
