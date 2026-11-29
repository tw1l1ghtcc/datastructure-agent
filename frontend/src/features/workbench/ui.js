import { gAlgorithm } from './g-algorithms.js';
import { dataAlgorithm as cAlgorithm } from './data-algorithms.js';
import { arraySearch } from './array-search.js';
import { graphAlgorithm } from './graph-algorithms.js';
import { isPlus } from '../visualization/ext/plus-bridge.js';
import { isWorkbenchAlgorithm } from './workbench-algorithms.js';
import { customSample } from '../custom-code/samples.js';
import { attachTocScrollSpy, createNoteToc, tocEnabledFor, tocEntriesFrom } from '../notes/toc.js';
import { equalizeFoldCards } from './catalog-fold.js';

export function createWorkbenchUI({ onNavigate = () => {} } = {}) {
  const $ = id => document.getElementById(id);
  const lifetime = new AbortController();
  const listen = (node, type, fn) => node.addEventListener(type, fn, { signal: lifetime.signal });
  const panel = $('tutor-window'), ball = $('tutor-toggle'), sidebar = $('sidebar-toggle');
  let algorithm = 'binary-search';
  let activeSample = null;   // 当前直链的自定义代码样例
  const uiKey = 'datastructure-agent:workbench-ui:v1';
  const nav = document.querySelector('.sidebar nav');
  function syncNavIndicator() {
    const active = nav.querySelector('.nav-item.active');
    if (!active?.getClientRects().length) return;
    const item = active.getBoundingClientRect(), bounds = nav.getBoundingClientRect();
    nav.style.setProperty('--nav-active-y', (item.top-bounds.top)+'px');
    nav.style.setProperty('--nav-active-height', item.height+'px');
    if (!nav.dataset.indicatorReady) {
      nav.dataset.indicatorReady = 'true';
      nav.getBoundingClientRect();
      nav.classList.add('indicator-animated');
    }
  }
  const navObserver = new ResizeObserver(syncNavIndicator); navObserver.observe(nav);
  let open = false, returnFocus = ball, drag = null;
  const notePicker = $('note-unit'), noteContent = $('note-content'), noteStatus = $('note-status');
  const noteTop = $('note-top');
  let activeNote = '', renderedUnit = '', noteRequest = null;
  let positionFrame = null;
  function queuePosition() {
    if (positionFrame !== null) return;
    positionFrame = requestAnimationFrame(() => {
      positionFrame = null;
      const timeline = document.querySelector('.vizwin .timeline')?.getBoundingClientRect();
      const base = innerWidth <= 540 ? 14 : 24, right = innerWidth <= 540 ? 14 : 26;
      const x = innerWidth - right - ball.offsetWidth, y = innerHeight - base - ball.offsetHeight;
      const overlaps = timeline && timeline.bottom > y && timeline.top < innerHeight - base && timeline.right > x && timeline.left < innerWidth - right;
      ball.style.bottom = (overlaps ? innerHeight - timeline.top + 12 : base) + 'px';
    });
  }
  try { document.body.dataset.sidebarCollapsed = localStorage.getItem(uiKey) !== 'expanded' ? 'true' : 'false'; } catch { /* Layout preference is optional. */ }
  function updateSidebar() {
    const collapsed = document.body.dataset.sidebarCollapsed === 'true';
    sidebar.setAttribute('aria-expanded', String(!collapsed));
    sidebar.setAttribute('aria-label', collapsed ? '展开侧栏' : '收起侧栏');
    sidebar.title = collapsed ? '展开侧栏' : '收起侧栏';
    sidebar.querySelector('[data-sidebar-arrow]').textContent = collapsed ? '›' : '‹';
    syncNavIndicator();
  }
  updateSidebar();
  listen(sidebar, 'click', () => {
    document.body.dataset.sidebarCollapsed = document.body.dataset.sidebarCollapsed === 'true' ? 'false' : 'true';
    updateSidebar();
    try { localStorage.setItem(uiKey, document.body.dataset.sidebarCollapsed === 'true' ? 'collapsed' : 'expanded'); } catch { /* Optional preference. */ }
  });
  /* ---------------- 学习笔记右侧目录（任务 003） ----------------
     条目从**渲染好的文章**里取（h3 = 小节、h4 = 子节），所以不动构建产物；
     绪论不挂目录（tocEnabledFor）；换单元时重挂，离开笔记页时摘掉滚动监听。 */
  const noteTocMount = $('note-toc');
  const noteToc = noteTocMount ? createNoteToc({ mount: noteTocMount, onSelect: entry => jumpToNoteHeading(entry) }) : null;
  let detachTocSpy = null;
  let tocUnit = '';
  function releaseNoteToc() {
    detachTocSpy?.();
    detachTocSpy = null;
    tocUnit = '';
    noteToc?.hide();
  }
  function jumpToNoteHeading(entry) {
    const heading = entry?.element;
    if (!heading || typeof heading.scrollIntoView !== 'function') return;
    heading.focus?.({ preventScroll: true });
    heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
    /* 跳过去的那一节短暂高亮一下，900ms 后撤掉（不常驻、不妨碍阅读） */
    heading.classList.add('note-heading-flash');
    setTimeout(() => heading.classList.remove('note-heading-flash'), 900);
  }
  function syncNoteToc(unit) {
    if (!noteToc || !tocEnabledFor(unit)) { releaseNoteToc(); return; }
    if (unit === tocUnit) return;                       // 同一单元重复进入：不重建、不重放入场动效
    detachTocSpy?.();
    detachTocSpy = null;
    const headings = Array.from(noteContent.querySelectorAll('h3, h4'));
    const entries = tocEntriesFrom(headings.map(element => ({
      tag: element.tagName, text: element.textContent, id: element.id, element,
    })));
    if (!entries.length) { releaseNoteToc(); return; }
    tocUnit = unit;
    noteToc.show(entries, { unit });
    detachTocSpy = attachTocScrollSpy({ entries, toc: noteToc });
  }
  /**
   * 学习笔记的**平面化目录**（用户 2026-11-30：默认点进来要像书目录）。
   * 直接由课程目录的卡片摊平：卡片里每一条 `#knowledge?unit=…&section=…` 就是一条目录项，
   * 所以这里不存在"第二份单元清单"，加单元只改卡片。
   */
  function flatNoteGroups() {
    const groups = [];
    for (const card of document.querySelectorAll('#catalog .course-card')) {
      const title = card.querySelector('h2')?.textContent?.trim() ?? '';
      const module = card.querySelector('.course-number')?.textContent?.trim() ?? '';
      const entries = [];
      for (const link of card.querySelectorAll('.course-topics a[href^="#knowledge?"]')) {
        const href = link.getAttribute('href') ?? '';
        const query = href.slice(href.indexOf('?') + 1);
        const params = new URLSearchParams(query);
        const unit = params.get('unit');
        if (!unit) continue;
        entries.push({ unit, section: params.get('section') ?? '', title: link.textContent.trim() });
      }
      if (entries.length) groups.push({ title, module, entries });
    }
    return groups;
  }

  function renderFlatNoteToc() {
    const groups = flatNoteGroups();
    const sections = groups.map((group) => '<section class="note-flat-group">'
      + '<h3>' + (group.module ? '<span>' + group.module + '</span>' : '') + group.title + '</h3>'
      + '<ol>' + group.entries.map((entry) => '<li><a href="#knowledge?unit=' + encodeURIComponent(entry.unit)
        + (entry.section ? '&section=' + encodeURIComponent(entry.section) : '')
        + '">' + entry.title + '</a></li>').join('') + '</ol></section>').join('');
    noteContent.innerHTML = '<div class="note-flat">'
      + '<p class="note-flat-lead">八章笔记都在这里。点任意一条直接跳到那一节；也可以在上面选单元。</p>'
      + sections + '</div>';
    return groups.length;
  }

  /** 非顶格时露出"回到顶部"（只在学习笔记页） */
  function syncNoteTop() {
    if (!noteTop) return;
    const scrolled = (window.scrollY || document.documentElement.scrollTop || 0) > 200;
    noteTop.hidden = !(document.body.dataset.page === 'knowledge' && scrolled);
  }
  if (noteTop) {
    window.addEventListener('scroll', syncNoteTop, { passive: true, signal: lifetime.signal });
    listen(noteTop, 'click', () => {
      const reduce = globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      document.querySelector('#knowledge h1')?.focus?.({ preventScroll: true });
    });
  }
  /* 选单元时给控件一个"选中了"的回弹，视觉上确认这次切换生效 */
  if (notePicker) {
    listen(notePicker, 'change', () => {
      const label = notePicker.closest('.note-picker');
      if (!label) return;
      label.classList.remove('is-changed');
      void label.offsetWidth;
      label.classList.add('is-changed');
    });
  }

  async function showNote(unit, section) {
    noteRequest?.abort();
    noteStatus.hidden = true;
    notePicker.value = unit;
    noteContent.hidden = !unit || renderedUnit !== unit;
    if (!unit) {
      /* 默认进"学习笔记"没有 unit：给一张**书目录式的平面目录**，而不是空白页 */
      releaseNoteToc();
      renderedUnit = '';
      noteContent.hidden = false;
      renderFlatNoteToc();
      noteStatus.textContent = '挑一章：点目录里的条目直接跳到那一节，或从上面选择单元。';
      noteStatus.hidden = false;
      return;
    }
    if (renderedUnit !== unit) {
      const request = new AbortController();
      noteRequest = request;
      try {
        const response = await fetch('/assets/notes/' + encodeURIComponent(unit) + '.html', { signal: request.signal });
        if (!response.ok) throw new Error('笔记读取失败');
        const html = await response.text();
        if (request.signal.aborted) return;
        noteContent.innerHTML = html;
        renderedUnit = unit;
        noteContent.hidden = false;
      } catch {
        if (request.signal.aborted) return;
        noteContent.hidden = true;
        releaseNoteToc();
        noteStatus.textContent = '笔记读取失败，请重新选择单元。';
        noteStatus.hidden = false;
        return;
      }
    }
    syncNoteToc(unit);
    if (section) {
      const heading = noteContent.querySelector('#' + CSS.escape(section));
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'start' });
    }
  }
  const pages = { catalog: '课程目录', workbench: '算法工作台', knowledge: '学习笔记', practice: '过程练习', records: '错题与记录' };
  let currentPage = null;
  function route() {
    const [hash, query] = location.hash.slice(1).split('?');
    const name = ({ 'exercise-panel': 'practice', 'records-mount': 'records', 'tutor-knowledge-view': 'knowledge' })[hash] || hash;
    const params = new URLSearchParams(query);
    const legacyIntro = params.get('topic') === 'overview-1';
    return [name, {
      replace: true,
      unit: legacyIntro ? 'intro' : params.get('unit'),
      section: legacyIntro ? 'basics' : params.get('section'),
      algorithm: params.get('algorithm'),
      sample: params.get('sample')
    }];
  }
  function navigate(name, { replace = false, unit = '', section = '', algorithm: requestedAlgorithm = null, sample: requestedSample = null } = {}) {
    if (!Object.hasOwn(pages,name)) name = 'workbench';
    const query = new URLSearchParams();
    if (name === 'knowledge' && unit && Array.from(notePicker.options).some(option => option.value === unit)) {
      query.set('unit', unit);
      if (section && /^[a-z0-9-]{1,50}$/.test(section)) query.set('section', section);
    }
    /* 白名单只有一份：features/workbench/workbench-algorithms.js
       （以前是内联列表，新增排序/示例时不在这里加就写不进地址栏；plus 还误传了去掉前缀的 uid） */
    if (name === 'workbench' && isWorkbenchAlgorithm(requestedAlgorithm)) {
      query.set('algorithm', requestedAlgorithm);
      // 自定义代码可以直链到某个样例：笔记里的「在工作台运行这段代码」就靠它
      if (requestedAlgorithm === 'custom-array' && requestedSample && customSample(requestedSample)) {
        query.set('sample', requestedSample);
      }
    }
    const hash = '#' + name + (query.size ? '?' + query : '');
    if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState'](null,'',hash);
    const pageChanged = currentPage !== name;
    const nextAlgorithm = query.get('algorithm');
    const nextSample = query.get('sample');
    const algorithmChanged = nextAlgorithm !== null && nextAlgorithm !== algorithm;
    const sampleChanged = Boolean(nextSample && nextSample !== activeSample);
    if (!pageChanged && !algorithmChanged && !sampleChanged && (name !== 'knowledge' || activeNote === hash)) return;
    if (nextSample) activeSample = nextSample;
    if (name !== 'knowledge') { noteRequest?.abort(); releaseNoteToc(); }
    document.querySelector('.vizwin[data-full="true"] [data-viz-full]')?.click();
    onNavigate(name, nextAlgorithm, { sample: nextSample });
    if (open) show(false, false);
    for (const view of document.querySelectorAll('[data-page-view]')) view.hidden = view.dataset.pageView !== name;
    for (const link of document.querySelectorAll('.nav-item[data-page-link]')) {
      const active = link.dataset.pageLink === name;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
    }
    syncNavIndicator();
    currentPage = name; document.body.dataset.page = name;
    if (innerWidth <= 540) { document.body.dataset.sidebarCollapsed = 'true'; updateSidebar(); }
    $('page-breadcrumb').textContent = pages[name]; document.title = pages[name] + ' · 看懂每一步';
    ball.hidden = name !== 'workbench';   // 自定义代码同样能用「问一步」（后端已登记 run）
    if (pageChanged) document.querySelector('[data-page-view="'+name+'"] h1')?.focus({preventScroll:true});
    window.scrollTo(0,0); queuePosition();
    /* 折叠条：默认高度＝"最高的那张卡（单元列表展开后）"，这样展开任何一章都不会把页面挤下去。
       只在这一页做；宽度变化（换行/字体加载完）要重新量。 */
    if (name === 'catalog') syncCatalogFold();
    syncNoteTop();
    if (name === 'knowledge') {
      activeNote = hash;
      showNote(query.get('unit') ?? '', query.get('section'));
    }
  }
  for (const link of document.querySelectorAll('[data-page-link]')) listen(link, 'click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); navigate(link.dataset.pageLink);
  });
  /** 折叠条高度对齐：清掉上次的值再量（否则旧的 min-height 会把这次的结果顶高） */
  let foldTimer = null;
  function syncCatalogFold() {
    const grid = document.querySelector('#catalog .catalog-grid');
    if (!grid) return;
    if (grid.style && typeof grid.style.removeProperty === 'function') grid.style.removeProperty('min-height');
    equalizeFoldCards(grid);
  }
  function scheduleCatalogFold() {
    if (foldTimer) clearTimeout(foldTimer);
    foldTimer = setTimeout(() => { foldTimer = null; syncCatalogFold(); }, 120);
  }
  listen(window, 'resize', scheduleCatalogFold);
  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(() => { if (document.body.dataset.page === 'catalog') syncCatalogFold(); }).catch(() => {});
  }
  listen(window,'hashchange',()=>navigate(...route()));
  listen(window,'popstate',()=>navigate(...route()));

  function clampPosition() {
    if (!open || !panel.style.left) return;
    const rect = panel.getBoundingClientRect();
    panel.style.left = Math.max(12, Math.min(innerWidth - rect.width - 12, rect.left)) + 'px';
    panel.style.top = Math.max(12, Math.min(innerHeight - rect.height - 12, rect.top)) + 'px';
  }
  function show(value, restoreFocus = true) {
    open = value; panel.hidden = !value; ball.setAttribute('aria-expanded', String(value));
    ball.setAttribute('aria-label', value ? '收起步骤辅导' : '打开步骤辅导');
    if (value) {
      clampPosition(); $('tutor-close').focus({ preventScroll: true });
    } else if (restoreFocus) returnFocus.focus({ preventScroll: true });
  }
  listen(ball, 'click', () => { returnFocus = ball; show(!open); });
  listen($('tutor-close'), 'click', () => show(false));
  listen(document, 'pointerdown', event => {
    if (open && !drag && !panel.contains(event.target) && !ball.contains(event.target)) show(false, false);
  });
  listen(notePicker, 'change', () => navigate('knowledge', { unit: notePicker.value }));
  listen(panel, 'keydown', event => {
    if (event.key === 'Escape' && !document.body.classList.contains('is-viz-full')) { event.preventDefault(); event.stopPropagation(); show(false); }
  });
  const handle = panel.querySelector('[data-tutor-drag]');
  listen(handle, 'pointerdown', event => {
    if (event.button !== 0 || event.target.closest('button')) return;
    const rect = panel.getBoundingClientRect();
    drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    panel.style.left = rect.left + 'px'; panel.style.top = rect.top + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto';
    handle.setPointerCapture(event.pointerId); event.preventDefault();
  });
  listen(handle, 'pointermove', event => {
    if (!drag) return;
    panel.style.left = (event.clientX - drag.x) + 'px'; panel.style.top = (event.clientY - drag.y) + 'px'; clampPosition();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(handle, type, () => { drag = null; });
  listen(window, 'resize', () => { clampPosition(); queuePosition(); });
  listen(window, 'scroll', queuePosition);
  const layoutObserver = new ResizeObserver(queuePosition);
  layoutObserver.observe($('visualization-panel'));
  const prompts = {
    init: '二分查找为什么要求数组有序？',
    probe: '这次比较后，可以排除哪一半区间？',
    'move-left': '更新左边界后，为什么 mid 暂时是“未计算”？',
    'move-right': '更新右边界后，为什么 mid 暂时是“未计算”？',
    found: '如果数组有重复值，这次一定返回第一个位置吗？',
    'not-found': '哪个边界条件说明目标已经不在数组中了？'
  };
  const bfsPrompts = {
    init: 'BFS 为什么用队列？',
    'mark-start': '为什么要先标记起点？',
    'enqueue-start': '为什么起点要先入队？',
    dequeue: '为什么取出的是队首顶点？',
    'check-neighbor': '这条边会让哪个顶点进入队列？',
    'enqueue-neighbor': '为什么这个顶点要排到队尾？',
    'skip-neighbor': '为什么跳过这个邻点？',
    end: '为什么有的顶点没有被访问？'
  };
  const sortingPrompts = {
    init: '这步发生了什么？',
    compare: '这两个元素需要交换吗？',
    swap: '这次交换改变了什么？',
    'pass-end': '为什么这一轮结束有元素就位？',
    sorted: '如果有两个相等的元素，它们的相对顺序会变吗？',
  };
  return {
    start() { navigate(...route()); },
    navigate,
    setAlgorithm(value) {
      algorithm = value;
      /* 合并（PR #66 §1）：主分支把 G/C/并查集也算"无练习"；我们另加 plus 预览不接问答 */
      panel.querySelector('.tutor-practice').hidden = value === 'custom-array' || isPlus(value) || Boolean(graphAlgorithm(value) || arraySearch(value) || cAlgorithm(value) || value === 'union-find' || gAlgorithm(value));
      /* plus 示例是本地预览：后端没有这次运行的记录，步骤问答必然 404（评审报告 §3.10）→ 直接关掉入口 */
      /* plus 示例是本地预览：后端没有这次运行的记录，步骤问答必然 404 → 直接关掉入口。
         自定义代码（整程序/函数）现在都会登记 run，所以这里只排除 plus。 */
      const tutorUnavailable = isPlus(value);
      if (tutorUnavailable && open) show(false, false);
      ball.hidden = currentPage !== 'workbench' || tutorUnavailable;
    },
    setContext(context) {
      const g = gAlgorithm(algorithm);
      if (g) {
        $('tutor-prompt').textContent = g.prompt;
        return;
      }
      if (cAlgorithm(algorithm)) {
        $('tutor-prompt').textContent = '这一步改变了哪些状态，为什么？';
        return;
      }
      if (algorithm === 'union-find') {
        $('tutor-prompt').textContent = '这次合并为什么改变了父节点和集合数量？';
        return;
      }
      if (algorithm === 'custom-array') {
        $('tutor-prompt').textContent = '这一步的代码改了什么数据？为什么画面上是这样？';
        queuePosition();
        return;
      }
      if (arraySearch(algorithm)) {
        $('tutor-prompt').textContent = algorithm === 'block-search' ? '为什么可以跳过这一块？' : '顺序查找遇到重复值时会返回哪个下标？';
        return;
      }
      const activePrompts = algorithm === 'bfs' ? bfsPrompts
        : algorithm.endsWith('-sort') ? sortingPrompts : prompts;
      if (algorithm !== 'bfs' && graphAlgorithm(algorithm)) {
        $('tutor-prompt').textContent = context?.step?.done ? '这次运行得到了什么结果？' : '这一步改变了哪些状态，为什么？';
        return;
      }
      $('tutor-prompt').textContent = activePrompts[context?.step?.event] || activePrompts.init;
      queuePosition();
    },
    destroy() { lifetime.abort(); noteRequest?.abort(); navObserver.disconnect(); delete nav.dataset.indicatorReady; nav.classList.remove('indicator-animated'); layoutObserver.disconnect(); if (positionFrame !== null) cancelAnimationFrame(positionFrame); }
  };
}