import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { workbenchChapters } from '../frontend/src/features/workbench/algorithm-menu.js';
import { createHeroCarousel, heroItemsFromChapters, pickHeroItems } from '../frontend/src/features/workbench/catalog-hero-carousel.js';
import { isWorkbenchAlgorithm } from '../frontend/src/features/workbench/workbench-algorithms.js';

/**
 * 课程目录 hero 的「算法轮播」（用户 2026-11-30：把写死的 1 3 5 7 9 换成工作台主界面的算法，随机出现）。
 *
 * 钉四件事：
 *   ① 清单来源唯一：只从 `workbenchChapters()` 来，且每一条都是工作台真能打开的算法；
 *   ② 随机：每次挑一批且不重复（同样的随机序列结果可复现）；
 *   ③ 轮播 DOM：N 个可点按钮、带无障碍标签、点一下把 id 交回去；
 *   ④ 接线：index.html 里旧的那排数字没了，换成了轮播挂载点，样式与 app.js 都到位。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const fakeDoc = () => {
  const make = (tag) => {
    const node = {
      tagName: tag, className: '', textContent: '', children: [], dataset: {}, attributes: {}, handlers: {},
      style: { setProperty(name, value) { this[name] = String(value); } },
      append(...items) { node.children.push(...items); },
      replaceChildren(...items) { node.children = items; },
      setAttribute(name, value) { node.attributes[name] = String(value); },
      addEventListener(type, fn) { node.handlers[type] = fn; },
      remove() { node.removed = true; },
      setPointerCapture() {},
    };
    return node;
  };
  return { createElement: make };
};

test('轮播清单只来自算法菜单，而且每条都是工作台真能打开的算法', () => {
  const chapters = workbenchChapters();
  assert.ok(chapters.length >= 6, '菜单章节数偏少：' + chapters.length);
  const items = heroItemsFromChapters(chapters);
  assert.ok(items.length >= 40, '算法条目偏少：' + items.length);
  const bad = items.filter((item) => !isWorkbenchAlgorithm(item.id));
  assert.deepEqual(bad.map((item) => item.id), [], '轮播里出现了工作台打不开的算法：' + bad.map((item) => item.id).join(','));
  assert.ok(items.every((item) => item.title && item.chapter), '每条都要有标题与章节名');
});

test('随机挑一批：数量对、不重复、可复现；注入不同随机序列会换一批', () => {
  const items = heroItemsFromChapters(workbenchChapters());
  const seq = (values) => { let i = 0; return () => values[i++ % values.length]; };
  const a = pickHeroItems(items, { count: 9, random: seq([0.1, 0.9, 0.4, 0.7, 0.2]) });
  const b = pickHeroItems(items, { count: 9, random: seq([0.1, 0.9, 0.4, 0.7, 0.2]) });
  assert.equal(a.length, 9);
  assert.equal(new Set(a.map((item) => item.id)).size, 9, '不能出现重复条目');
  assert.deepEqual(a.map((item) => item.id), b.map((item) => item.id), '同一随机序列要可复现');

  const c = pickHeroItems(items, { count: 9, random: seq([0.7, 0.2, 0.9, 0.5, 0.1]) });
  assert.notDeepEqual(a.map((item) => item.id), c.map((item) => item.id), '换随机序列应当换一批/换顺序');

  assert.equal(pickHeroItems(items, { count: 0 }).length, items.length, 'count=0 → 主界面**全部**算法都进条里');
  assert.equal(pickHeroItems(items).length, items.length, '默认也是全部');
  assert.equal(pickHeroItems(items.slice(0, 3), { count: 9 }).length, 3, '条目不够就给全部');
  assert.equal(pickHeroItems([], { count: 9 }).length, 0);
});

test('轮播 DOM：N 个可点按钮、带无障碍标签、双击把算法 id 交回去', () => {
  const doc = fakeDoc();
  const host = doc.createElement('div');
  const items = heroItemsFromChapters(workbenchChapters());
  const picked = [];
  const carousel = createHeroCarousel(host, {
    items,
    count: 5,
    doc,
    autoSpin: false,
    reduceMotion: true,
    random: () => 0.42,
    onPick: (id) => picked.push(id),
  });
  const track = carousel.element.children[0];
  assert.equal(track.children.length, 5, '应当渲染 5 张算法卡');
  const labels = track.children.map((node) => node.attributes['aria-label'] || '');
  assert.ok(labels.every((label) => label.startsWith('进入算法工作台：')), '每张卡都要有无障碍标签：' + labels.join(' | '));
  assert.ok(track.children.every((node) => node.dataset.algorithm && isWorkbenchAlgorithm(node.dataset.algorithm)));

  /* 鼠标单击只居中、不进算法；双击才把 id 交回去（用户 2026-11-30 的交互） */
  track.children[0].handlers.click({ detail: 1, preventDefault() {} });
  assert.deepEqual(picked, [], '单击不进算法');
  track.children[0].handlers.dblclick({ preventDefault() {} });
  assert.deepEqual(picked, [track.children[0].dataset.algorithm], '双击才进算法');
  carousel.destroy();
  assert.equal(carousel.element.removed, true, 'destroy 要摘掉节点');

  const picked2 = [];
  const carousel2 = createHeroCarousel(doc.createElement('div'), {
    items, count: 4, doc, autoSpin: false, reduceMotion: true, random: () => 0.3,
    onPick: (id) => picked2.push(id),
  });
  const track2 = carousel2.element.children[0];
  track2.children[1].handlers.dblclick({ preventDefault() {} });
  assert.equal(picked2.length, 1);
  assert.equal(picked2[0], track2.children[1].dataset.algorithm);

  /* shuffle 每次重挑一批 */
  const before = carousel2.items.map((item) => item.id).join(',');
  carousel2.shuffle();
  assert.ok(carousel2.items.length === 4);
  assert.ok(before.length > 0);
});

test('条状：中间一张、两侧按距离缩小变淡，next/prev 与自动前进都能换中心', () => {
  const doc = fakeDoc();
  const items = heroItemsFromChapters(workbenchChapters());
  const carousel = createHeroCarousel(doc.createElement('div'), {
    items, count: 5, doc, autoSpin: false, reduceMotion: true, random: () => 0.21,
  });
  const track = carousel.element.children[0];
  const cards = () => track.children;
  assert.equal(carousel.activeIndex, 0);
  assert.equal(cards()[0].dataset.active, 'true', '第一张是中间那张');
  assert.equal(cards()[0].style['--d'], '0.000', '中间那张 d=0（正对镜头）');
  assert.equal(cards()[1].style['--d'], '1.000', '右侧那张 d=1');
  /* 5 张卡 → 环形距离落在 [-2.5, 2.5)：第 4、5 张在左边（-2、-1），这就是"无限循环"的关键 */
  assert.deepEqual(cards().map((n) => n.style['--d']), ['0.000', '1.000', '2.000', '-2.000', '-1.000'], '按环形距离折返');
  assert.ok(cards().every((n) => Math.abs(Number(n.style['--d'])) <= 2.5), '距离永远不会超过半个环');
  assert.ok(Number(cards()[0].style['--opacity']) > Number(cards()[2].style['--opacity']), '越远越淡');
  assert.ok(Number(cards()[0].style['--dim']) >= Number(cards()[3].style['--dim']), '越远越暗');

  carousel.next();
  assert.equal(carousel.activeIndex, 1);
  assert.equal(cards()[1].dataset.active, 'true');
  assert.equal(cards()[0].dataset.active, 'false');
  carousel.prev();
  assert.equal(carousel.activeIndex, 0);
  /* 到头要绕回 */
  carousel.prev();
  assert.equal(carousel.activeIndex, 4);
  assert.equal(track.style['--frac'], '0.000', '不拖拽时小数距离为 0');
  carousel.destroy();
});

test('接线：旧的那排数字没了、换成轮播挂载点；app.js 挂上并在回到目录时换一批', async () => {
  const html = await readFile(ROOT + 'frontend/index.html', 'utf8');
  assert.equal(/class="catalog-array"/.test(html), false, '旧的静态数组标记要删掉');
  assert.ok(/id="catalog-hero-carousel"/.test(html), '要有轮播挂载点');
  assert.equal(/catalog-enter-workbench/.test(html), false, '「进入算法工作台」入口按钮已删除');
  assert.equal(/catalog-entry/.test(html), false, 'hero 里不再有任何入口按钮');

  const css = (await readFile(ROOT + 'frontend/src/styles/workbench.css', 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(/\.catalog-array\{/.test(css), false, '旧的 .catalog-array 规则要删掉');
  assert.ok(/\.hero-carousel\{[^}]*perspective:\s*1[0-9]{3}px/.test(css), '要给镜头距离（立体感）');
  assert.ok(/\.hero-carousel-track\{[^}]*transform-style:preserve-3d/.test(css), '3D 场景要保留');
  assert.ok(/\.hero-carousel-item\{[^}]*rotateY\(calc\(var\(--d,0\) \* var\(--ring-step\)\)\) translateZ\(var\(--ring-r\)\)/.test(css), '卡片要摆在圆弧上（近大远小）');
  assert.ok(/\.hero-carousel-item\{[^}]*filter:brightness\(var\(--dim/.test(css), '越远越暗');
  assert.ok(/\.hero-carousel-item\[data-active="true"\]\{background:#fff/.test(css), '中间那张要突出');
  assert.ok(/--ring-r:1500px/.test(css), '圆环半径放大：卡片往左右延申');
  assert.ok(/--ring-step:12deg/.test(css), '步长收小：一屏能看到更多格');
  assert.equal(/\.catalog-entry\{/.test(css), false, '入口按钮的样式也要删干净');
  assert.ok(/@media\(prefers-reduced-motion:reduce\)\{[^@]*\.hero-carousel/.test(css), '减少动态效果时要有退化样式');

  const app = (await readFile(ROOT + 'frontend/src/app.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/import \{ workbenchChapters \} from '\.\/features\/workbench\/algorithm-menu\.js'/.test(app), '清单要来自算法菜单');
  assert.ok(/createHeroCarousel\(\$\('catalog-hero-carousel'\), \{/.test(app), '要挂到挂载点上');
  assert.ok(/heroItemsFromChapters\(workbenchChapters\(\)\)/.test(app), '条目由菜单章节展开');
  assert.equal(/count:\s*9/.test(app), false, '不再只挑 9 个：全部算法都进条里');
  assert.ok(/onPick\(id\) \{ location\.hash = '#workbench\?algorithm=' \+ encodeURIComponent\(id\); \}/.test(app), '点一下要进那个算法');
  assert.ok(/if \(location\.hash\.startsWith\('#catalog'\)\) heroCarousel\.shuffle\(\);/.test(app), '每次回目录换一批');
});


test('双击才进算法：单击不移动卡片、两次连点算双击、键盘也能进、指针不要提前捕获', () => {
  const doc = fakeDoc();
  const items = heroItemsFromChapters(workbenchChapters());
  const picked = [];
  const captures = [];
  const carousel = createHeroCarousel(doc.createElement('div'), {
    items, count: 6, doc, autoSpin: false, reduceMotion: true, random: () => 0.37,
    onPick: (id) => picked.push(id),
  });
  const root = carousel.element;
  root.setPointerCapture = (id) => captures.push(id);
  const cards = root.children[0].children;

  /* ① 按下不立刻捕获指针（否则 click/dblclick 的 target 会被重定向到容器，双击就没了） */
  root.handlers.pointerdown?.({ clientX: 100, pointerId: 7 });
  assert.deepEqual(captures, [], 'pointerdown 时不能 setPointerCapture');
  root.handlers.pointermove?.({ clientX: 160 });
  assert.deepEqual(captures, [7], '真的拖动（>6px）之后才捕获');
  root.handlers.pointerup?.({});

  /* ② 单击**不改变**中间那张（改了就把卡片挪走了，第二下打不到同一张） */
  const before = carousel.activeIndex;
  cards[2].handlers.click({ detail: 1, preventDefault() {} });
  assert.equal(carousel.activeIndex, before, '单击不移动卡片');
  assert.equal(cards[2].dataset.picked, 'true', '单击给一圈"点到你了"的反馈');
  assert.deepEqual(picked, [], '单击不进算法');

  /* ③ 连点两次同一张（420ms 内）→ 进算法（不依赖浏览器 dblclick） */
  cards[2].handlers.click({ detail: 1, preventDefault() {} });
  assert.equal(picked.length, 1);
  assert.equal(picked[0], cards[2].dataset.algorithm);
  assert.equal(cards[2].dataset.picked, undefined, '第二次点击后清掉反馈');

  /* ④ 原生 dblclick 也认；键盘 click（detail=0）直接进 */
  cards[3].handlers.dblclick({ preventDefault() {} });
  assert.equal(picked.length, 2);
  cards[4].handlers.click({ detail: 0, preventDefault() {} });
  assert.equal(picked.length, 3);
  assert.equal(picked[2], cards[4].dataset.algorithm);
  carousel.destroy();
});
