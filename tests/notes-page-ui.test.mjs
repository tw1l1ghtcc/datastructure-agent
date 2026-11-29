import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHeroCarousel, heroItemsFromChapters } from '../frontend/src/features/workbench/catalog-hero-carousel.js';
import { workbenchChapters } from '../frontend/src/features/workbench/algorithm-menu.js';

/**
 * 本轮的五件事（用户 2026-11-30）：
 *   ① 算法条能用滚轮控制；
 *   ② 鼠标**单击只把那张转到中间，双击才进算法**（键盘 Enter 仍直接进）；
 *   ③ 课程卡里的"大字"（章节标题）可点 → 跳到该章学习笔记的**顶格**；
 *   ④ 学习笔记非顶格时露出"回到顶部"；
 *   ⑤ 笔记默认进来是**书目录式的平面目录**；选单元控件美化并有动效。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = async (p) => (await readFile(ROOT + p, 'utf8')).replace(/\r\n/g, '\n');

const fakeDoc = () => {
  const make = (tag) => ({
    tagName: tag, className: '', textContent: '', children: [], dataset: {}, attributes: {}, handlers: {},
    style: { setProperty(name, value) { this[name] = String(value); }, setProperty2() {} },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    addEventListener(type, fn) { (this.handlers[type] ||= []).push(fn); },
    fire(type, event = {}) { for (const fn of this.handlers[type] || []) fn(event); },
    remove() { this.removed = true; },
    setPointerCapture() {},
  });
  return { createElement: make };
};

const buildStrip = () => {
  const doc = fakeDoc();
  const items = heroItemsFromChapters(workbenchChapters());
  const picked = [];
  const carousel = createHeroCarousel(doc.createElement('div'), {
    items, count: 7, doc, autoSpin: false, reduceMotion: true, random: () => 0.27,
    onPick: (id) => picked.push(id),
  });
  const track = carousel.element.children[0];
  return { carousel, track, cards: () => track.children, picked };
};

test('算法条：滚轮能控制（换中心，且拦掉页面滚动）', () => {
  const { carousel, cards } = buildStrip();
  assert.equal(carousel.activeIndex, 0);
  let prevented = 0;
  carousel.element.fire('wheel', { deltaY: 140, deltaX: 0, preventDefault: () => { prevented += 1; } });
  assert.equal(carousel.activeIndex, 1, '向下滚 → 往前一格');
  assert.equal(prevented, 1, '要 preventDefault，别让页面跟着滚');
  carousel.element.fire('wheel', { deltaY: -140, deltaX: 0, preventDefault: () => { prevented += 1; } });
  assert.equal(carousel.activeIndex, 0, '向上滚 → 回一格');
  /* 横向滚轮也认 */
  carousel.element.fire('wheel', { deltaX: 200, deltaY: 0, preventDefault: () => { prevented += 1; } });
  assert.equal(carousel.activeIndex, 1);
  assert.equal(cards()[1].dataset.active, 'true');
  carousel.destroy();
});

test('算法条：单击不移动卡片也不进算法、双击才进、键盘 Enter（detail=0）直接进', () => {
  const { carousel, cards, picked } = buildStrip();
  /* 鼠标单击（detail=1）：**不移动卡片** —— 一移动第二下就打不到同一张，dblclick 永远不会触发 */
  const before = carousel.activeIndex;
  cards()[2].fire('click', { detail: 1, preventDefault() {} });
  assert.equal(carousel.activeIndex, before, '单击不移动卡片');
  assert.deepEqual(picked, [], '单击不进算法');
  /* 双击：进算法 */
  cards()[2].fire('dblclick', { preventDefault() {} });
  assert.equal(picked.length, 1);
  assert.equal(picked[0], cards()[2].dataset.algorithm);
  /* 键盘触发的 click（detail=0）：直接进，别让键盘用户没法用 */
  cards()[4].fire('click', { detail: 0, preventDefault() {} });
  assert.equal(picked.length, 2);
  assert.equal(picked[1], cards()[4].dataset.algorithm);
  carousel.destroy();
});

test('课程卡"大字"是链接：指向该章笔记顶格（unit 与卡里第一条 knowledge 链接一致）', async () => {
  const html = await read('frontend/index.html');
  const cards = [...html.matchAll(/<article class="course-card[^"]*"[\s\S]*?<\/article>/g)].map((m) => m[0]);
  assert.ok(cards.length >= 8, '课程卡偏少：' + cards.length);
  const problems = [];
  for (const card of cards) {
    const first = /href="#knowledge\?unit=([a-z0-9-]+)/.exec(card)?.[1];
    const title = /<h2 id="course-heading-\d+"><a class="course-title-link" href="([^"]+)">([^<]+)<\/a><\/h2>/.exec(card);
    if (!first) { problems.push('卡片里没有 knowledge 链接'); continue; }
    if (!title) { problems.push('章节标题没包成链接：' + card.slice(0, 90)); continue; }
    const unit = /#knowledge\?unit=([a-z0-9-]+)/.exec(title[1])?.[1];
    if (unit !== first) problems.push('标题链接 unit=' + unit + ' 与卡片第一条 unit=' + first + ' 不一致');
    if (/section=/.test(title[1])) problems.push('标题链接不该带 section（要跳到章节顶格）：' + title[1]);
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('笔记页：平面目录由课程卡摊平、默认就显示；非顶格才露出"回到顶部"', async () => {
  const html = await read('frontend/index.html');
  assert.ok(/id="note-top"/.test(html), '要有回到顶部按钮');
  assert.ok(/<button class="note-top" id="note-top" type="button" hidden>/.test(html), '默认隐藏');

  const ui = await read('frontend/src/features/workbench/ui.js');
  /* 平面目录：从课程卡里取章节名 + 每条 unit/section/title */
  assert.ok(/document\.querySelectorAll\('#catalog \.course-card'\)/.test(ui), '目录条目要从课程卡摊平（唯一来源）');
  assert.ok(/\.course-topics a\[href\^="#knowledge\?"\]/.test(ui), '取卡片里的 unit/section 链接');
  /* 默认进笔记（没有 unit）→ 渲染平面目录，而不是直接 return 空白 */
  assert.ok(/if \(!unit\) \{\n(?:.|\n){0,400}?renderFlatNoteToc\(\);/.test(ui), '没选单元时要渲染平面目录');
  assert.ok(/noteStatus\.textContent = '挑一章/.test(ui), '平面目录上给一句引导');
  /* 回到顶部：>200px 且在学习笔记页才显示 */
  assert.ok(/const scrolled = \(window\.scrollY \|\| document\.documentElement\.scrollTop \|\| 0\) > 200;/.test(ui), '按滚动距离判断');
  assert.ok(/noteTop\.hidden = !\(document\.body\.dataset\.page === 'knowledge' && scrolled\);/.test(ui), '只在学习笔记页出现');
  assert.ok(/window\.scrollTo\(\{ top: 0, behavior: reduce \? 'auto' : 'smooth' \}\)/.test(ui), '点击平滑回到顶部（减少动效时瞬时）');
  /* 选单元动效 */
  assert.ok(/label\.classList\.add\('is-changed'\)/.test(ui), '切换单元要触发回弹动效');
});

test('样式：章节大字、选单元控件、平面目录、回到顶部都在，且尊重减少动效', async () => {
  const css = await read('frontend/src/styles/workbench.css');
  const must = [
    ['.course-card h2 .course-title-link{', '章节大字的链接样式'],
    ['.note-picker{', '选单元控件外框'],
    ['.note-picker::after{', '自画箭头'],
    ['appearance:none;-webkit-appearance:none;-moz-appearance:none', '去掉浏览器默认下拉样式'],
    ['@keyframes note-picker-pop{', '选单元回弹动效'],
    ['.note-flat{', '平面目录容器'],
    ['.note-flat-group li a{', '目录条目'],
    ['.note-top{', '回到顶部按钮'],
    ['@keyframes note-top-in{', '回到顶部出现动效'],
    ['overscroll-behavior:contain', '算法条里滚轮不外溢到页面'],
  ];
  const missing = must.filter(([needle]) => !css.includes(needle)).map(([, why]) => why);
  assert.deepEqual(missing, [], '样式缺失：' + missing.join('、'));
  assert.ok(/@media\(prefers-reduced-motion:reduce\)\{\n  \.note-picker,/.test(css), '减少动效时关掉这些动画');
});
