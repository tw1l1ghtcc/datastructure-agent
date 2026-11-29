import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  MAX_TOC_ROWS, TOC_ROW_HEIGHT, TOC_SKIP_UNITS, activeTocIndex, attachTocScrollSpy,
  createNoteToc, splitHeadingNumber, tocEnabledFor, tocEntriesFrom,
} from '../frontend/src/features/notes/toc.js';

/**
 * 任务 003 · 学习笔记右侧目录
 *
 * 验收口径：
 *   ① 绪论不挂目录，其余每个单元都有；
 *   ② 目录是「序号 + 标题」，收 h3（小节）/h4（子节），章名与细节不进；
 *   ③ 有限框：一次最多 6 条（行高 × 条数只有一份真值，来自 toc.js），超出在框内滚；
 *   ④ 悬停变色（CSS 契约）；当前小节会高亮、指示条会滑动、进度线会走；
 *   ⑤ 点击条目跳到对应标题，并把那一节短暂高亮。
 * 真浏览器点不到（本机没有浏览器自动化），所以把"能测的都测死"：
 * 纯函数、真实笔记 HTML 的大纲、DOM 行为、CSS 契约、页面接线。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

/* ---------------------------------------------------------------- 1. 纯函数 */

test('目录只挂在绪论以外的单元上', () => {
  assert.equal(tocEnabledFor('intro'), false, '绪论不算，不该挂目录');
  for (const unit of ['linear-list', 'stack-queue-array', 'string', 'tree', 'graph', 'search', 'sort']) {
    assert.equal(tocEnabledFor(unit), true, unit + ' 必须有目录');
  }
  assert.equal(tocEnabledFor(''), false);
  assert.equal(tocEnabledFor(null), false);
  assert.deepEqual([...TOC_SKIP_UNITS], ['intro']);
});

test('序号与标题拆开：带序号、不带序号、只有序号三种都要稳', () => {
  assert.deepEqual(splitHeadingNumber('2.1.1 线性表的定义'), { number: '2.1.1', title: '线性表的定义' });
  assert.deepEqual(splitHeadingNumber('2.1  线性表的定义和基本操作'), { number: '2.1', title: '线性表的定义和基本操作' });
  assert.deepEqual(splitHeadingNumber('共享栈'), { number: '', title: '共享栈' });
  assert.deepEqual(splitHeadingNumber('3.4 数组和特殊矩阵 '), { number: '3.4', title: '数组和特殊矩阵' });
  assert.deepEqual(splitHeadingNumber('2.3.4 循环链表'), { number: '2.3.4', title: '循环链表' });
  assert.deepEqual(splitHeadingNumber(''), { number: '', title: '' });
  assert.deepEqual(splitHeadingNumber(undefined), { number: '', title: '' });
});

test('只收 h3/h4：章名（h2）与细节（h5）不进目录', () => {
  const entries = tocEntriesFrom([
    { tag: 'H2', text: '第2章 线性表' },
    { tag: 'H3', text: '代码与位序约定' },
    { tag: 'H3', text: '2.1 线性表的定义和基本操作', id: 'linear-1' },
    { tag: 'H4', text: '2.1.1 线性表的定义' },
    { tag: 'H5', text: '定义、长度与空表' },
    { tag: 'H4', text: '   ' },
  ]);
  assert.deepEqual(entries.map(e => e.title), ['代码与位序约定', '线性表的定义和基本操作', '线性表的定义']);
  assert.deepEqual(entries.map(e => e.level), [1, 1, 2]);
  assert.deepEqual(entries.map(e => e.number), ['', '2.1', '2.1.1']);
  assert.equal(entries[1].id, 'linear-1', '有 id 的标题要记住，深链可能用到');
  assert.deepEqual(tocEntriesFrom(null), []);
});

test('当前小节判定：最后一个已滚过阈值的标题，退回第一条兜底', () => {
  assert.equal(activeTocIndex([], 96), -1);
  assert.equal(activeTocIndex([200, 300], 96), 0, '一条都没滚到判定线时停在第一条');
  assert.equal(activeTocIndex([-50, 40, 300], 96), 1);
  assert.equal(activeTocIndex([-400, -300, -200], 96), 2, '全部滚过去时停在最后一条');
  assert.equal(activeTocIndex([NaN, 10, NaN], 96), 1, '量不到的元素不参与判定');
});

/* ---------------------------------------------------------------- 2. 真实笔记的大纲 */

const headingRe = /<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>/g;
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
async function outlineOf(unit) {
  const html = await readFile(ROOT + 'frontend/assets/notes/' + unit + '.html', 'utf8');
  const headings = [];
  for (const match of html.matchAll(headingRe)) {
    const idMatch = /id="([^"]+)"/.exec(match[2]);
    headings.push({ tag: 'h' + match[1], text: plain(match[3]), id: idMatch ? idMatch[1] : '' });
  }
  return headings;
}

test('每个单元都能生成一份可用的目录（绪论除外）', async () => {
  const files = (await readdir(ROOT + 'frontend/assets/notes')).filter(name => name.endsWith('.html')).map(name => name.replace(/\.html$/, ''));
  assert.ok(files.length >= 7, '笔记单元偏少：' + files.length);
  for (const unit of files) {
    const entries = tocEntriesFrom(await outlineOf(unit));
    if (!tocEnabledFor(unit)) {
      continue;
    }
    assert.ok(entries.length >= 5, unit + ' 的目录条目太少：' + entries.length);
    assert.ok(entries.some(entry => entry.number), unit + ' 的目录里没有带序号的标题');
    assert.ok(entries.some(entry => entry.level === 2), unit + ' 的目录没有子节（h4）');
    assert.ok(entries.every(entry => entry.title && !entry.title.startsWith('#')), unit + ' 有空的/脏的标题');
    // 行高 × 条数决定框的高度：条目必须多于 6 条才有"框内滚动"这件事
    assert.ok(entries.length > MAX_TOC_ROWS, unit + ' 的目录不足以验证框内滚动');
  }
});

test('线性表单元：目录按文档顺序、序号递增、层级正确', async () => {
  const entries = tocEntriesFrom(await outlineOf('linear-list'));
  const numbered = entries.filter(entry => entry.number);
  assert.ok(numbered.length >= 10, '带序号的条目偏少：' + numbered.length);
  for (let i = 1; i < numbered.length; i += 1) {
    const prev = numbered[i - 1].number.split('.').map(Number);
    const next = numbered[i].number.split('.').map(Number);
    const order = prev[0] - next[0] || (prev[1] ?? -1) - (next[1] ?? -1) || (prev[2] ?? -1) - (next[2] ?? -1);
    assert.ok(order < 0, `序号没有递增：${numbered[i - 1].number} → ${numbered[i].number}`);
  }
  const first = entries.find(entry => entry.number === '2.1');
  assert.ok(first, '应有 2.1 这一节');
  const child = entries[entries.indexOf(first) + 1];
  assert.equal(child.level, 2, '2.1 后面应跟着它的子节（h4）');
  assert.match(child.number, /^2\.1\./);
});

/* ---------------------------------------------------------------- 3. DOM 行为 */

function fakeDocument() {
  const make = (tag) => {
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      textContent: '',
      title: '',
      hidden: false,
      dataset: {},
      attributes: {},
      classes: new Set(),
      children: [],
      style: { setProperty(name, value) { node.style[name] = String(value); } },
      listeners: new Map(),
      scrollTop: 0,
      append(...children) { node.children.push(...children); return node; },
      replaceChildren(...children) { node.children = [...children]; return node; },
      remove() {},
      setAttribute(name, value) { node.attributes[name] = String(value); },
      getAttribute(name) { return Object.hasOwn(node.attributes, name) ? node.attributes[name] : null; },
      removeAttribute(name) { delete node.attributes[name]; },
      addEventListener(type, fn) { if (!node.listeners.has(type)) node.listeners.set(type, []); node.listeners.get(type).push(fn); },
      removeEventListener() {},
      dispatch(type) { for (const fn of node.listeners.get(type) ?? []) fn({ type, target: node }); },
      focus() {},
      scrollIntoView() { node.scrolled = true; },
      getBoundingClientRect() { return { top: node.rectTop ?? 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; },
    };
    node.classList = {
      add(...names) { for (const name of names) node.classes.add(name); },
      remove(...names) { for (const name of names) node.classes.delete(name); },
      contains(name) { return node.classes.has(name); },
    };
    Object.defineProperty(node, 'className', {
      set(value) { for (const token of String(value).split(/\s+/)) if (token) node.classes.add(token); },
      get() { return [...node.classes].join(' '); },
    });
    return node;
  };
  return { createElement: make };
}

function mountWithDoc() {
  const doc = fakeDocument();
  const mount = doc.createElement('aside');
  mount.ownerDocument = doc;
  return { doc, mount };
}

const sampleEntries = (count) => Array.from({ length: count }, (_, i) => ({
  index: i, level: i % 3 === 0 ? 1 : 2, number: '2.' + (i + 1), title: '小节 ' + (i + 1), id: 'sec-' + i, element: null,
}));

/* 行现在分两层：`.note-toc-row`（容器）+ `.note-toc-jump`（跳转）/+ `.note-toc-toggle`（折叠） */
const collectRows = (node, out = []) => {
  for (const child of node.children ?? []) {
    if (child.classes?.has('note-toc-row')) out.push(child);
    collectRows(child, out);
  }
  return out;
};
const collectGroups = (node, out = []) => {
  for (const child of node.children ?? []) {
    if (child.classes?.has('note-toc-group')) out.push(child);
    collectGroups(child, out);
  }
  return out;
};
const jumpOf = (row) => row.children.find(child => child.classes.has('note-toc-jump'));
const toggleOf = (row) => row.children.find(child => child.classes.has('note-toc-toggle')) ?? null;
/** 取目录里的行（文档顺序，与 entries 下标一一对应） */
function rowsOf(mount) {
  const [, box] = mount.children;
  const [, , scroll] = box.children;
  return collectRows(scroll.children[0]);
}

test('有限框：一次最多 6 条（行高 × 条数由 toc.js 给定，CSS 只消费）', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show(sampleEntries(12), { unit: 'linear-list' });
  const [head, box] = mount.children;
  assert.equal(head.classes.has('note-toc-head'), true);
  assert.equal(box.classes.has('note-toc-box'), true);
  assert.equal(MAX_TOC_ROWS, 6, '用户指定：一次最多放 6 个标题');
  assert.equal(box.style['--toc-rows'], '6');
  assert.equal(box.style['--toc-row-h'], TOC_ROW_HEIGHT + 'px');
  const [, , scroll] = box.children;
  assert.equal(scroll.classes.has('note-toc-scroll'), true, '滚动必须发生在中间那层');
  assert.equal(scroll.style.maxHeight, TOC_ROW_HEIGHT * MAX_TOC_ROWS + 'px', '框高必须正好放 6 条');
  assert.equal(toc.rows().length, 12, '12 条都要在框里（靠框内滚动看后面的）');
  assert.equal(rowsOf(mount).length, 12, '行数要和条目数一致');
  assert.equal(mount.hidden, false);
});

test('条目是「序号 + 标题」，点击跳转按钮会回调并高亮；指示条跟着当前条目走', () => {
  const { mount } = mountWithDoc();
  const picked = [];
  const toc = createNoteToc({ mount, onSelect: (entry, index) => picked.push([entry.title, index]) });
  toc.show(sampleEntries(9), { unit: 'linear-list' });
  const [, box] = mount.children;
  const [, marker] = box.children;
  const rows = rowsOf(mount);
  const jump = jumpOf(rows[0]);
  assert.equal(jump.children[0].textContent, '2.1', '第一段是序号');
  assert.equal(jump.children[1].textContent, '小节 1', '第二段是标题');
  assert.equal(rows[1].dataset.level, '2', '子节要带 data-level=2（CSS 靠它缩进）');

  jumpOf(rows[3]).dispatch('click');
  assert.deepEqual(picked, [['小节 4', 3]]);
  assert.equal(toc.activeIndex(), 3);
  assert.equal(rows[3].classes.has('is-active'), true);
  assert.equal(rows[3].attributes['aria-current'], 'true');
  assert.equal(marker.style.transform, 'translateY(' + (3 * TOC_ROW_HEIGHT + 6) + 'px)');
  assert.equal(marker.style.opacity, '1');

  toc.setActive(5);
  assert.equal(rows[3].classes.has('is-active'), false, '上一条要摘掉高亮');
  assert.equal(rows[5].classes.has('is-active'), true);
});

test('折叠：只有带子节的一级条目才有控件，点控件只折叠、不跳转', () => {
  const { mount } = mountWithDoc();
  const picked = [];
  const toc = createNoteToc({ mount, onSelect: (entry, index) => picked.push(index) });
  /* 0=一级(有子节) 1,2=子节 3=一级(有子节) 4,5=子节 6=一级(末尾无子节) */
  toc.show([
    { level: 1, number: '2.1', title: '甲', id: '', element: null },
    { level: 2, number: '2.1.1', title: '甲一', id: '', element: null },
    { level: 2, number: '2.1.2', title: '甲二', id: '', element: null },
    { level: 1, number: '2.2', title: '乙', id: '', element: null },
    { level: 2, number: '2.2.1', title: '乙一', id: '', element: null },
    { level: 2, number: '2.2.2', title: '乙二', id: '', element: null },
    { level: 1, number: '2.3', title: '丙', id: '', element: null },
  ], { unit: 'linear-list' });
  const rows = rowsOf(mount);
  assert.equal(toggleOf(rows[0]) !== null, true, '有子节的一级条目要有折叠控件');
  assert.equal(toggleOf(rows[6]), null, '没有子节的一级条目不画控件');
  assert.equal(toggleOf(rows[1]), null, '子节自己不再挂控件（只有两级）');
  assert.equal(toggleOf(rows[0]).attributes['aria-expanded'], 'true', '默认展开');
  assert.match(toggleOf(rows[0]).attributes['aria-label'], /收起「2\.1 甲」/, '控件要能读出来是收起谁');

  const groups = collectGroups(mount.children[1]);
  assert.equal(groups.length, 3, '每个一级条目一个分组');
  assert.equal(groups[0].children[0].children.length, 2, '2.1 的子节都在它自己的容器里');
  assert.equal(groups[0].dataset.open, '1');

  toggleOf(rows[0]).dispatch('click');
  assert.equal(groups[0].dataset.open, '0', '点控件 → 收起');
  assert.equal(toggleOf(rows[0]).attributes['aria-expanded'], 'false');
  assert.match(toggleOf(rows[0]).attributes['aria-label'], /展开「2\.1 甲」/);
  assert.deepEqual(picked, [], '折叠控件不能顺带跳转');

  toggleOf(rows[0]).dispatch('click');
  assert.equal(groups[0].dataset.open, '1', '再点一次 → 展开');
});

test('折叠与"当前小节"联动：收起时高亮退回父条目，读到被折叠的子节会自动展开', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show([
    { level: 1, number: '2.1', title: '甲', id: '', element: null },
    { level: 2, number: '2.1.1', title: '甲一', id: '', element: null },
    { level: 2, number: '2.1.2', title: '甲二', id: '', element: null },
    { level: 1, number: '2.2', title: '乙', id: '', element: null },
  ], { unit: 'linear-list' });
  const rows = rowsOf(mount);
  const groups = collectGroups(mount.children[1]);

  toc.setActive(2);                                  // 正在读 2.1.2
  assert.equal(rows[2].classes.has('is-active'), true);
  toggleOf(rows[0]).dispatch('click');               // 把 2.1 收起来
  assert.equal(groups[0].dataset.open, '0');
  assert.equal(toc.activeIndex(), 0, '趁收起时高亮退回父条目，不能停在看不见的子节上');
  assert.equal(rows[0].classes.has('is-active'), true);

  toc.setActive(2);                                  // 滚动又读到 2.1.2
  assert.equal(groups[0].dataset.open, '1', '读到被折叠的子节要自动展开');
  assert.equal(rows[2].classes.has('is-active'), true);
});

test('进度线：条目装得下时不出，装不下（>6 条）才出', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show(sampleEntries(4), { unit: 'string' });
  const [, box] = mount.children;
  const [progress] = box.children;
  toc.setProgress(0.5);
  assert.equal(progress.style.opacity, '0', '只放 4 条不需要进度线');

  toc.show(sampleEntries(20), { unit: 'tree' });
  const [, box2] = mount.children;
  const [progress2] = box2.children;
  toc.setProgress(0.5);
  assert.equal(progress2.style.opacity, '1');
  assert.equal(progress2.style.height, '50.0%');
});

test('框内滚动：指示条跟着可见区域算位置，滚动后不会滑出框外', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show(sampleEntries(14), { unit: 'sort' });
  const [, box] = mount.children;
  const [, marker, scroll] = box.children;
  toc.setActive(9);                       // 第 10 条：已在 6 行窗口之外 → 框内自动滚下去
  assert.equal(scroll.scrollTop, 9 * TOC_ROW_HEIGHT + TOC_ROW_HEIGHT - TOC_ROW_HEIGHT * MAX_TOC_ROWS);
  assert.equal(marker.style.opacity, '1', '滚到当前条目后指示条要可见');
  assert.equal(marker.style.transform, 'translateY(' + (9 * TOC_ROW_HEIGHT + 6 - scroll.scrollTop) + 'px)');

  scroll.scrollTop = 0;                   // 用户自己把框滚回顶部
  scroll.dispatch('scroll');
  assert.equal(marker.style.opacity, '0', '当前条目滚出可见区域时指示条收起，不留在框外');
});

test('折叠后行高变了：指示条位置以真实布局为准（offsetTop），不再按"下标 × 行高"硬算', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show([
    { level: 1, number: '2.1', title: '甲', id: '', element: null },
    { level: 2, number: '2.1.1', title: '甲一', id: '', element: null },
    { level: 2, number: '2.1.2', title: '甲二', id: '', element: null },
    { level: 1, number: '2.2', title: '乙', id: '', element: null },
  ], { unit: 'linear-list' });
  const [, box] = mount.children;
  const [, marker] = box.children;
  const rows = rowsOf(mount);
  rows[3].offsetTop = TOC_ROW_HEIGHT * 3 - TOC_ROW_HEIGHT * 2;   // 折叠掉两条子节后的真实位置
  toc.setActive(3);
  assert.equal(marker.style.transform, 'translateY(' + (rows[3].offsetTop + 6) + 'px)');
});

test('hide 清空且不留残影；同一单元重复 show 不重放入场动效', () => {
  const { mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  toc.show(sampleEntries(8), { unit: 'graph' });
  assert.equal(mount.dataset.enter, '1', '新单元装载要播入场动效');
  toc.show(sampleEntries(8), { unit: 'graph' });
  assert.equal(mount.dataset.enter, '0', '同一单元重复 show 不该再播');
  toc.hide();
  assert.equal(mount.hidden, true);
  assert.equal(mount.dataset.rows, '0');
  assert.deepEqual(toc.rows(), []);
  assert.equal(toc.activeIndex(), -1);
});

test('滚动联动：滚到哪里就高亮哪一节，并推动进度线', () => {
  const { doc, mount } = mountWithDoc();
  const toc = createNoteToc({ mount });
  const entries = sampleEntries(10).map((entry, index) => {
    const element = doc.createElement('h3');
    element.rectTop = 2000 + index * 200;            // 默认都在判定线下面（还没滚到）
    return { ...entry, element };
  });
  toc.show(entries, { unit: 'search' });
  // 第 0、1 条已在判定线之上，第 2 条刚好压线，后面还没滚到
  entries[0].element.rectTop = -600;
  entries[1].element.rectTop = -40;
  entries[2].element.rectTop = 96;
  entries[3].element.rectTop = 400;

  const handlers = new Map();
  let frame = null;
  const win = {
    innerHeight: 800,
    scrollY: 0,
    addEventListener(type, fn) { handlers.set(type, fn); },
    removeEventListener(type) { handlers.delete(type); },
    requestAnimationFrame(fn) { frame = fn; return 1; },
  };
  const root = { scrollHeight: 3200 };
  const detach = attachTocScrollSpy({ entries, toc, win, doc: { documentElement: root }, threshold: 96 });
  assert.equal(typeof detach, 'function');
  assert.equal(toc.activeIndex(), 2, '第一条刚压线时应高亮第 3 条');

  win.scrollY = 1200;
  handlers.get('scroll')();
  frame?.();
  assert.equal(toc.activeIndex(), 2);
  assert.equal(mount.children[1].children[0].style.height, (1200 / (3200 - 800) * 100).toFixed(1) + '%', '进度线要跟上滚动');

  entries[3].element.rectTop = -10;
  handlers.get('scroll')();
  frame?.();
  assert.equal(toc.activeIndex(), 3, '再往下滚一格就换到下一节');

  detach();
  assert.equal(handlers.has('scroll'), false, 'detach 必须真的摘掉监听');
});

test('目录收起时布局收成一列（不留 236px 空列）', () => {
  const { doc, mount } = mountWithDoc();
  const layout = doc.createElement('div');
  layout.dataset = {};
  mount.parentElement = layout;
  const toc = createNoteToc({ mount });
  assert.equal(layout.dataset.toc, 'off', '建出来时没有目录 → 一列');
  toc.show(sampleEntries(9), { unit: 'linear-list' });
  assert.equal(layout.dataset.toc, 'on', '有目录 → 两列');
  toc.hide();
  assert.equal(layout.dataset.toc, 'off', '收起后回到一列');
});

/* ---------------------------------------------------------------- 4. CSS 契约与页面接线 */

test('样式契约：有限框 6 条、悬停只变文字色、默认收成长条色块、悬停展开', async () => {
  const css = await readFile(ROOT + 'frontend/src/features/notes/toc.css', 'utf8');
  assert.match(css, /max-height:\s*calc\(var\(--toc-row-h[^)]*\)\s*\*\s*var\(--toc-rows,\s*6\)\)/, '框高必须是"行高 × 6"');
  assert.match(css, /overflow-y:\s*auto/, '超出要在框内滚动');

  /* 悬停只变文字颜色：不许加底色/位移（用户 2026-11-25 明确） */
  const hoverRule = /\.note-toc-row:hover[\s\S]{0,200}?\{([\s\S]*?)\}/.exec(css);
  assert.ok(hoverRule, '缺少悬停规则');
  assert.match(hoverRule[1], /color:\s*var\(--accent\)/, '悬停要把文字变主色');
  assert.doesNotMatch(hoverRule[1], /background|transform/, '悬停只能是文字变色，不能加底色或位移');

  /* 默认收成长条色块 → 悬停/聚焦展开成完整目录；只在能悬停的宽屏上收 */
  assert.match(css, /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)\s*and\s*\(min-width:\s*1101px\)/, '收起逻辑只在有鼠标的宽屏生效');
  assert.match(css, /--toc-rail-w:\s*5px/, '长条色块的宽度 = 14px 的三分之一');
  assert.match(css, /width:\s*var\(--toc-rail-w\)/, '收起时框宽 = 长条宽度');
  assert.match(css, /\.note-toc:hover \.note-toc-box,\s*\n?\s*\.note-toc:focus-within \.note-toc-box\s*\{[\s\S]{0,200}?width:\s*var\(--toc-open-w\)/, '悬停/聚焦要展开成完整目录');
  assert.match(css, /pointer-events:\s*none/, '收起时列表不可点（只有一条 5px 的缝，点错会跳节）');

  /* 收起态配色与那一条白条（用户 2026-11-25 指定） */
  const railBox = /\.note-toc-box\s*\{[^{}]*width:\s*var\(--toc-rail-w\)[^{}]*\}/.exec(css);
  assert.ok(railBox, '缺少收起态框样式');
  assert.match(railBox[0], /background:\s*var\(--accent\)/, '色块要用界面主色（紫）');
  assert.doesNotMatch(railBox[0], /linear-gradient/, '色块不再用渐变');
  assert.match(css, /\.note-toc-marker\s*\{\s*display:\s*none/, '收起时删掉中间那条多余的白条（当前小节指示条）');
  const railProgress = /\.note-toc-progress\s*\{[^{}]*left:\s*50%[^{}]*\}/.exec(css);
  assert.ok(railProgress, '收起时白条要水平居中');
  assert.match(railProgress[0], /margin-left:\s*-1px/, '居中用 1px 负边距对齐（2px 宽）');
  assert.match(railProgress[0], /background:\s*#fff/, '收起时白条是白色');
  assert.match(css, /\.note-toc:hover \.note-toc-marker,\s*\n?\s*\.note-toc:focus-within \.note-toc-marker\s*\{[\s\S]{0,120}?display:\s*block/, '展开后指示条要回来');

  assert.match(css, /\.note-toc-row\.is-active/, '当前小节要有高亮样式');
  assert.match(css, /\.note-toc-marker\s*\{[\s\S]{0,600}?transition:[^;]*transform/, '指示条要滑动而不是瞬移');

  /* 折叠：分组高度过渡 + 右侧控件 + 箭头方向 */
  assert.match(css, /\.note-toc-group\s*\{[^{}]*grid-template-rows:\s*1fr[^{}]*\}/, '分组默认展开');
  assert.match(css, /\.note-toc-group\[data-open="0"\]\s*\{\s*grid-template-rows:\s*0fr/, '收起的组高度要归零');
  assert.match(css, /\.note-toc-group\s*\{[^{}]*transition:\s*grid-template-rows/, '折叠要做高度过渡（不靠 JS 量高度）');
  assert.match(css, /\.note-toc-group-inner\s*\{[^{}]*min-height:\s*0[^{}]*overflow:\s*hidden/, '子层要能真的收起来');
  assert.match(css, /\.note-toc-jump\s*\{[^{}]*flex:\s*1/, '跳转按钮占满左侧，控件才落到右边');
  assert.match(css, /\.note-toc-toggle\s*\{[^{}]*flex:\s*none/, '展开/收起控件是固定在右侧那一小块');
  assert.match(css, /\.note-toc-toggle\[aria-expanded="false"\] \.note-toc-caret\s*\{\s*transform:\s*rotate\(-90deg\)/, '收起时箭头要转向');
  assert.match(css, /@media\s*\(max-width:\s*1100px\)/, '窄屏要把目录挪到正文上方');
  assert.match(css, /\.note-layout\[data-toc="off"\]/, '目录收起时布局要收成一列');
  assert.match(css, /prefers-reduced-motion/, '减少动态效果时不能还播动画');
  const reducedBlock = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(css);
  assert.ok(reducedBlock, '缺少 reduced-motion 块');
  assert.match(reducedBlock[1], /\.note-toc-box/, '减少动态效果时，收起/展开也不能做宽度动画');
  assert.match(css, /\.note-heading-flash/, '跳到那一节后要有短暂高亮');
});

test('页面接线：index.html 有目录挂载点与样式，ui.js 会挂/摘目录', async () => {
  const html = await readFile(ROOT + 'frontend/index.html', 'utf8');
  assert.match(html, /id="note-toc"/, 'index.html 缺少目录挂载点');
  assert.match(html, /class="note-layout"/, '正文与目录要包在同一个布局容器里（右侧目录）');
  assert.match(html, /features\/notes\/toc\.css/, '目录样式没有引入');

  const ui = await readFile(ROOT + 'frontend/src/features/workbench/ui.js', 'utf8');
  assert.match(ui, /from '\.\.\/notes\/toc\.js'/, 'ui.js 要接目录模块');
  assert.match(ui, /syncNoteToc\(unit\)/, '装载笔记后要同步目录');
  assert.match(ui, /releaseNoteToc\(\)/, '离开笔记页/空单元时要摘掉目录监听');
  assert.match(ui, /note-heading-flash/, '点击目录后要短暂高亮目标标题');
});
