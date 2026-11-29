import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { engineHealth, traceProgram } from '../backend/src/custom-code/detect-engine.js';
import { registerCustomTraceRun } from '../backend/src/routes/detect.js';
import { handleAgentExplain } from '../backend/src/agent/explain.mjs';
import { buildPrompt } from '../backend/src/agent/prompt.js';
import { drawableHeadCount } from '../frontend/src/features/custom-code/engine-program.js';

/**
 * 自定义代码里的「问一步」（用户 2026-11-30：算法工作台里那个可拖的问答键，自定义代码里也要有）。
 *
 * 之前它是被**故意关掉**的：整程序自定义代码走 `/api/detect/trace`，结果只回前端，
 * 后端没有 run 记录 → 助教按 runId 查必然 404，所以前端干脆不给入口。
 * 现在补成完整链路，这条测试把三段都钉住：
 *   ① 运行登记：`/api/detect/trace` 加 `register:true` → 折成 custom-array 的步骤存进 run store；
 *   ② 步骤对齐：前端会裁掉开头"画不出结构"的步，登记时必须裁同样多，否则答错步；
 *   ③ 助教侧：不再拒绝 custom-array，mock 回答里要出现"这一步执行的是哪一行"。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const compilerReady = () => {
  try { return engineHealth().ok; } catch { return false; }
};
const SAMPLE = (name) => readFile(ROOT + 'frontend/samples/' + name, 'utf8');

test('裁掉开头空步的规则：只有"开头连续没有结构层"才裁，数组族不裁', () => {
  const arrayOnly = [{ layers: [{ style: 1 }] }, { layers: [{ style: 1 }] }];
  assert.equal(drawableHeadCount(arrayOnly), 0, '全是数组层 → 一步都不裁');

  const withHead = [{ layers: [{ style: 1 }] }, { layers: [] }, { layers: [{ style: 9 }] }, { layers: [{ style: 9 }] }];
  assert.equal(drawableHeadCount(withHead), 2, '前两步画不出结构 → 裁 2 步');

  assert.equal(drawableHeadCount([]), 0);
  assert.equal(drawableHeadCount(null), 0);
});

test('登记 run：步骤与前端显示的一一对齐（裁同样多的开头步）', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  /* 用一份"开头一堆还没画结构"的样例：顺序存储的树（前 50 多步都在写数组） */
  const code = await SAMPLE('ch5-sqtree-index.c');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true, String(trace.log || '').slice(0, 200));

  const head = drawableHeadCount(trace.layerRun.steps);
  assert.ok(head > 0, '这份样例应当有开头空步可裁：' + head);

  const run = registerCustomTraceRun({ code, language: 'c' }, trace);
  assert.ok(run && run.runId, '应当登记出一个 run');
  assert.equal(run.algorithm, 'custom-array');
  assert.equal(run.trimmedHead, head, '登记时要记下裁了多少步');
  assert.ok(run.sourceLines.length > 10, '要带上源码行，助教才能说"这一步执行的是哪一行"');

  const frontendSteps = trace.layerRun.steps.slice(head);
  assert.equal(run.steps.length, Math.min(frontendSteps.length, 800));
  for (let i = 0; i < run.steps.length; i += 1) {
    assert.equal(run.steps[i].lineId, String(frontendSteps[i].lineId ?? ''), '第 ' + i + ' 步的行号必须与前端一致');
    assert.ok(run.steps[i].description, '每步都要有说明');
  }
  const withLayers = run.steps.filter((step) => step.layers.length);
  assert.ok(withLayers.length > 0, '至少要有几步带结构摘要');
  assert.ok(withLayers[0].layers.some((layer) => layer.id === 'tree-arr:data' || layer.style === 9), '树层要进摘要：' + JSON.stringify(withLayers[0].layers.map((l) => l.id)));
});

test('助教：custom-array 运行不再被拒绝，回答里带"执行了哪一行"和结构摘要', { skip: !compilerReady() && '本机没有 third_party 工具链' }, async () => {
  const code = await SAMPLE('ch6-cycle-detect.c');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  const run = registerCustomTraceRun({ code, language: 'c' }, trace);
  const idx = 40;

  const res = await handleAgentExplain(
    { runId: run.runId, stepIndex: idx, question: '这一步改了什么？', sessionId: 'probe', hintLevel: 2 },
    { mode: 'mock', req: null },
  );
  assert.equal(res.status, 200, '自定义代码的步骤问答不该再被拒绝：' + JSON.stringify(res.body));
  const answer = String(res.body.answer || '');
  assert.match(answer, /^\[Mock开发模式\]/, 'mock 模式仍走同一套前缀');
  assert.match(answer, /自定义代码第 \d+ 步/, answer);
  assert.match(answer, /这一步执行的是：/, '要说出执行的那行源码：' + answer);
  assert.ok(res.body.stepRefs?.[0]?.layers, '步骤引用里要带上结构摘要');
  assert.equal(res.body.stepRefs[0].lineId, run.steps[idx].lineId);

  /* 真实模型那条路的 prompt 也要带上自定义代码的客观上下文 */
  const messages = buildPrompt(run, run.steps[idx], 2, '这一步改了什么？', []);
  const user = messages[1].content;
  assert.ok(user.includes('这一步执行的第'), '提示词里要有执行行：' + user.slice(0, 200));
  assert.ok(user.includes('这一步画出来的结构'), '提示词里要有结构摘要');
  assert.ok(user.includes('运行期观测'), '要说明这是插桩观测，不套算法模板');
});

test('前端接线：整程序运行带 register、上下文交给助教、自定义代码里也有浮动问答键', async () => {
  const ep = (await readFile(ROOT + 'frontend/src/features/custom-code/engine-program.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/register: true/.test(ep), '整程序运行要请求后端登记 run');
  assert.ok(/runId: data\.runId \|\| \('engine-'/.test(ep), 'runId 要优先用后端登记的那个（问答按它查）');

  const app = (await readFile(ROOT + 'frontend/src/app.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/agent\.setContext\(preview \? null : context\);/.test(app),
    '自定义代码的上下文也要交给助教（只排除 plus 本地预览）');
  assert.equal(/agent\.setContext\(isCustom\(\) \|\| preview/.test(app), false, '不能再把自定义代码一律挡掉');

  const ui = (await readFile(ROOT + 'frontend/src/features/workbench/ui.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/ball\.hidden = name !== 'workbench';/.test(ui), '自定义代码里也要显示浮动问答键');
  assert.ok(/const tutorUnavailable = isPlus\(value\);/.test(ui), '只有 plus 预览才禁用问答');
  assert.ok(/if \(algorithm === 'custom-array'\) \{\n\s+\$\('tutor-prompt'\)/.test(ui), '自定义代码要有自己的提示问法');
});
