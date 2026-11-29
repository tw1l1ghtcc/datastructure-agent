import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * 自定义代码的视口取景：**每一步之后都要重新缩放到"能完整盖住所有数据结构"**。
 *
 * 用户 2026-11-30（截图里 s.ch / t.ch / v.ch / out.ch 一叠卡片）：跑到后面结构长大，
 * 视口却不跟着取景，卡片被挤出可视区。根因有两条，这里是它们的守卫：
 *   ① `fitView()` 里有一条"plus 结构族不取景，直接 1:1"的旧豁免 —— 自定义代码的多卡视图正好落进去；
 *   ② 多卡容器 `.plus-viz` 原来是 `height:100%`（高度=视口高度），取景只能按宽度算，
 *      量不到"全部卡片叠起来有多高"。
 * 这条测试只看**源码契约**（这三处一改就会静默退化，跑不了浏览器也得拦住）。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const source = async (path) => (await readFile(ROOT + path, 'utf8')).replace(/\r\n/g, '\n');

test('fitView：plus 结构族的 1:1 豁免要把自定义代码排除在外', async () => {
  const windowJs = await source('frontend/src/features/visualization/window.js');
  const fit = /function fitView\(\)[\s\S]*?\n  \}/.exec(windowJs)?.[0] ?? '';
  assert.ok(fit, '没找到 fitView()');
  assert.ok(/currentRun\.plus/.test(fit), 'fitView 里应有 plus 分支');
  assert.ok(/currentRun\.algorithm !== 'custom-engine'/.test(fit),
    '自定义代码必须走真正的取景（不能被 plus 结构族的 1:1 豁免吃掉）');
});

test('setStep：自定义代码每一步之后都排一次取景', async () => {
  const windowJs = await source('frontend/src/features/visualization/window.js');
  const setStep = /function setStep\([\s\S]*?\n  \}/.exec(windowJs)?.[0] ?? '';
  assert.ok(setStep, '没找到 setStep()');
  assert.ok(/if \(currentRun\?\.algorithm === 'custom-engine'\) queueFit\(\);/.test(setStep),
    'setStep 末尾要按 custom-engine 排一次 queueFit()，否则结构长大就挤出视口');
});

test('多卡容器在自定义代码里按内容撑高，取景才量得到全部结构', async () => {
  const windowCss = await source('frontend/src/features/visualization/window.css');
  assert.ok(/\.vizwin\[data-custom="true"\] \.plus-viz\s*\{[^}]*height:\s*auto/.test(windowCss),
    '自定义代码的 .plus-viz 必须是 height:auto（内容高度），否则取景只按视口高度算');
  const windowJs = await source('frontend/src/features/visualization/window.js');
  assert.ok(/root\.dataset\.custom = custom \? 'true' : 'false'/.test(windowJs),
    'window.js 要标记 data-custom，CSS 才能只对自定义代码生效');
  const plusViz = await source('frontend/vendor/plus/app/plus-viz.css');
  assert.ok(/\.plus-viz\s*\{[^}]*height:\s*100%/.test(plusViz),
    '示例库的 .plus-viz 仍是 height:100%（不受自定义代码那条规则影响）');
});
