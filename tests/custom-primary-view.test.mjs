import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { primaryViewOfRun } from '../frontend/src/features/custom-code/engine-frame.js';

/**
 * PR #81 评审 §1 / §2 的接线守卫：
 *   §1「按主视图更新标题、无障碍标签和图例」—— 跑有向图 DFS 却写着"数组视图"是实拍里被抓到的错；
 *   §2「把导出放在自定义代码的运行结果旁」—— 导出控件原来挤在输入表单的动作行里。
 *
 * 本轮跑不了浏览器（沙箱没有 Playwright），所以这里只看**源码契约 + 纯函数**：
 * 主视图判定（primaryViewOfRun）在 engine-frame.test.mjs 里逐形态断言，
 * 这里盯住"判定结果真的接到了标题/无障碍/图例/控件位置"这几处入口。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const source = async (path) => (await readFile(ROOT + path, 'utf8')).replace(/\r\n/g, '\n');

test('§1 视口标题按主视图来：图 → 图视图，其余结构 → 结构视图', async () => {
  const windowJs = await source('frontend/src/features/visualization/window.js');
  const chrome = /function applyCustomChrome\(current\) \{[\s\S]*?\n  \}/.exec(windowJs)?.[0] ?? '';
  assert.ok(chrome, '没找到 applyCustomChrome()');
  assert.match(chrome, /const \{ kind, name \} = primaryViewOfRun\(current\);/, '主视图判定要走 engine-frame.js 的唯一来源');
  assert.match(chrome, /querySelector\('\.vh-title'\)\.textContent = name;/, '视口标题必须跟着主视图换（不能永远是「数组视图」）');
  assert.match(chrome, /querySelector\('\.win-sub'\)\.textContent = '自定义代码 · ' \+ name;/, '窗口副标题同步');
  assert.match(chrome, /querySelector\('\[data-viz-body\]'\)\.setAttribute\('aria-label'/, '无障碍标签也要跟着换');
  assert.match(chrome, /legend\.hidden = kind === 'graph' \|\| kind === 'tree'/, '图和树的图例由视图自己画，视口这条要收起');
  assert.match(chrome, /kind === 'list'/, '链表有自己的视口图例（颜色含义要写明）');
  assert.match(chrome, /legend-left|legend-mid|legend-right/, '图例沿用项目已有的色板类名');

  /* 纯函数本身：有图运行必须报「图视图」，纯数组才报「数组视图」 */
  const graphRun = { structure: 'structure', steps: [{ layers: [{ style: 10, id: 'g', props: {}, data: { nodes: [{ id: 'n0', label: 'A' }], edges: [] } }] }] };
  assert.equal(primaryViewOfRun(graphRun).name, '图视图');
  assert.equal(primaryViewOfRun({ structure: 'array', steps: [] }).name, '数组视图');
});

test('§1 图例新增「本步正在改的结点」色板，且链路视图可用', async () => {
  const css = await source('frontend/src/features/visualization/window.css');
  assert.match(css, /\.viewport-legend \.legend-hot\{background:#fdeaea;color:#8f2020\}/, '粉红色板（plus 的 f1 状态）要有对应类名');
});

test('§2 导出控件摆在运行结果旁，而不是输入表单里', async () => {
  const html = await source('frontend/index.html');
  const region = /<section class="visualization-region"[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  assert.ok(region, '没找到运行结果区 .visualization-region');
  assert.match(region, /id="viz-run-tools"/, '运行结果区要有工具条容器');
  assert.match(region, /<button id="export-animation"[^>]*>导出动画<\/button>/, '导出入口要在运行结果旁边');
  /* 输入表单的动作行里不该再有它（避免出现两个导出按钮、语义重复） */
  const actions = /<div class="input-actions">[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
  assert.doesNotMatch(actions, /export-animation/, '输入表单的动作行不再放导出按钮');
  assert.equal((html.match(/id="export-animation"/g) ?? []).length, 1, '导出控件只能有一个');

  const app = await source('frontend/src/app.js');
  assert.match(app, /\$\('viz-run-tools'\)\.hidden = !custom;/, '只有自定义代码才露出这条工具栏');
});

test('§2 抓帧/截断/恢复三件事都接在导出入口上', async () => {
  const app = await source('frontend/src/app.js');
  assert.match(app, /const \{ steps: kept, dropped, gap \} = limitExportSteps\(run\.steps\);/, '步数上限要拿到 gap 才能如实说明保留了哪几步');
  assert.match(app, /captureFrames\(\{[\s\S]{0,1500}?restore:/, '抓帧要走 captureFrames（它保证 finally 里恢复播放位置）');
  assert.match(app, /range: gap \?/, '截断信息要写进导出物本身');
  assert.match(app, /这里跳到末步/, '末步那一帧要标出中间省略的步数');
});
