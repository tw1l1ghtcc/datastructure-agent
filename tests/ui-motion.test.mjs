import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * 交互动效的样式契约（用户 2026-11-30 截图：侧栏五个图标）。
 * 注：原来还有"进入算法工作台"白底按钮那一组，用户后来把那个入口删了（hero 只留算法条），一并撤掉断言。
 *
 * 这里只钉三件容易在后续改动中静默丢掉的事：
 *   ① 侧栏导航有 hover/active 动效（整项轻移 + 图标微动 + 切换时弹一下）；

 *   ② 尊重 prefers-reduced-motion，而且**不带 fill-mode** ——
 *      带 `both` 的 animation 会永久压住 hover 的 transform（本仓在 avc-el 上踩过）。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const css = async () => (await readFile(ROOT + 'frontend/src/styles/workbench.css', 'utf8')).replace(/\r\n/g, '\n');

test('侧栏导航：悬停轻移 + 图标微动 + 成为当前页时弹一下', async () => {
  const sheet = await css();
  const must = [
    ['.nav-item:hover{transform:translateX(3px)}', '悬停时整项轻移'],
    ['.nav-item:hover .nav-icon{transform:scale(1.14) rotate(-6deg)}', '悬停时图标微动'],
    ['.nav-item:active{transform:translateX(3px) scale(.97)}', '按下有回弹'],
    ['.nav-item.active:hover{transform:none}', '当前页那项不位移（滑动药丸是按 nav 坐标算的）'],
    ['@keyframes nav-icon-pop{', '切换页面时图标弹一下'],
    ['.nav-item.active .nav-icon{animation:nav-icon-pop .34s', '当前页的图标要挂上这条动画'],
  ];
  const missing = must.filter(([needle]) => !sheet.includes(needle)).map(([, why]) => why);
  assert.deepEqual(missing, [], '侧栏动效缺失：' + missing.join('、'));
  /* 一次性动画：不能带 fill-mode，否则 hover 的 transform 永久失效 */
  assert.equal(/nav-icon-pop [^;{}]*\bboth\b/.test(sheet), false, 'nav-icon-pop 不能带 fill-mode: both');
});

test('侧栏动效尊重 prefers-reduced-motion', async () => {
  const sheet = await css();
  const block = /@media\(prefers-reduced-motion:reduce\)\{[^@]*?\.nav-item[^@]*?\}/.exec(sheet)?.[0] ?? '';
  assert.ok(block, '缺少把导航/按钮动效关掉的那条 media 查询');
  for (const needle of ['.nav-item', '.nav-icon', 'animation:none!important', 'transition:none!important']) {
    assert.ok(block.includes(needle), '减少动态效果时没关掉：' + needle);
  }
});
