import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { equalizeFoldCards } from '../frontend/src/features/workbench/catalog-fold.js';

/**
 * 折叠条的默认高度：**以最高的那张卡为目标**（用户 2026-11-30）。
 *
 * 八张卡的知识单元数不一样（6～13 个），`align-items:stretch` 只对齐"收起态"的最高值；
 * 一旦展开某一章的列表，那张卡长高，整条就跳。这里量"全部展开时的最高值"钉成 min-height。
 */

const makeCard = (openHeight, closedHeight) => {
  const details = { open: false };
  return {
    details,
    get offsetHeight() { return details.open ? openHeight : closedHeight; },
    querySelector: (selector) => (selector === 'details' ? details : null),
  };
};

const makeGrid = (cards) => ({
  /* 真实浏览器的 style 是 CSSStyleDeclaration：这里只实现用到的 setProperty/removeProperty */
  style: {
    setProperty(name, value) { this[name] = String(value); },
    removeProperty(name) { delete this[name]; },
  },
  querySelectorAll: (selector) => (selector === '.course-card' ? cards : []),
});

test('量到的是"全部展开时最高那张卡"的高度，并写进 grid 的 min-height', () => {
  const cards = [makeCard(400, 140), makeCard(610, 150), makeCard(500, 138)];
  const grid = makeGrid(cards);
  const result = equalizeFoldCards(grid);
  assert.equal(result.cards, 3);
  assert.equal(result.height, 610, '目标高度＝最高的那张（展开后）');
  assert.equal(grid.style['min-height'], '610px', 'min-height 要写成像素值');
});

test('量完立刻把列表收回去：用户不该看到一排全展开', () => {
  const cards = [makeCard(400, 140), makeCard(610, 150)];
  const grid = makeGrid(cards);
  equalizeFoldCards(grid);
  assert.deepEqual(cards.map((card) => card.details.open), [false, false], '所有 details 都要恢复成收起');
});

test('本来就展开着的列表不被动：量完仍保持展开', () => {
  const cards = [makeCard(400, 140), makeCard(610, 150)];
  cards[1].details.open = true;
  equalizeFoldCards(makeGrid(cards));
  assert.deepEqual(cards.map((card) => card.details.open), [false, true]);
});

test('没有卡片 / 没有容器时不写任何值，也不抛异常', () => {
  assert.deepEqual(equalizeFoldCards(null), { height: 0, cards: 0, opened: 0 });
  assert.deepEqual(equalizeFoldCards(makeGrid([])), { height: 0, cards: 0, opened: 0 });
  const grid = makeGrid([]);
  equalizeFoldCards(grid);
  assert.equal(grid.style['min-height'], undefined, '量不到高度就不要写 min-height');
});

test('接入与样式契约：ui.js 进目录时对齐、CSS 有兜底高度且窄屏不受影响', async () => {
  const ROOT = fileURLToPath(new URL('../', import.meta.url));
  const ui = (await readFile(ROOT + 'frontend/src/features/workbench/ui.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/import \{ equalizeFoldCards \} from '\.\/catalog-fold\.js'/.test(ui), 'ui.js 要引入 equalizeFoldCards');
  assert.ok(/if \(name === 'catalog'\) syncCatalogFold\(\);/.test(ui), '进入课程目录时要对齐折叠条高度');
  assert.ok(/listen\(window, 'resize', scheduleCatalogFold\)/.test(ui), '窗口宽度变了要重新量（换行会改高度）');

  const css = (await readFile(ROOT + 'frontend/src/styles/workbench.css', 'utf8')).replace(/\r\n/g, '\n');
  const strip = /\.catalog-grid\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(/min-height:var\(--catalog-fold-min-h,420px\)/.test(strip), '折叠条要有兜底高度（JS 不给时也不至于太矮）');
  const fallback = /@media\(hover:none\),\(max-width:1100px\)\{[\s\S]*?\.catalog-grid\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(/min-height:0/.test(fallback), '窄屏退回普通网格时不该继承折叠条的高度');
});
