import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createFlowOverlay, flowCurve, flowLabel } from '../frontend/src/features/custom-code/flow-overlay.js';

/**
 * 跨结构搬移的虚线箭头（`post[pn] = ops[top - 1]`）
 *
 * 验收口径：
 *   ① 引擎要标出"从哪一格搬到哪一格"（含确切下标，不是"大概在栈附近"）；
 *   ② 覆盖层要能跨卡片画：起点在来源格朝目标那侧、终点在目标格朝来源那侧、末端有箭头；
 *   ③ 一端没画出来时**跳过**这一条，不许画半截线；
 *   ④ 同一段代码里没有跨结构赋值时，一条都不许画。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

/* ---------------- 1. 几何（纯函数） ---------------- */

test('箭头几何：起点终点都取格子中心，带箭头且是曲线', () => {
  const curve = flowCurve({ x: 10, y: 10, width: 30, height: 20 }, { x: 10, y: 100, width: 30, height: 20 });
  assert.equal(curve.downward, true);
  assert.deepEqual(curve.start, { x: 25, y: 20 }, '起点 = 来源格中心');
  assert.deepEqual(curve.end, { x: 25, y: 110 }, '终点 = 目标格中心');
  assert.match(curve.d, /^M 25\.0 20\.0 C /, '要是三次贝塞尔（不是直线）');
  assert.equal(curve.arrow.split(' ').length, 3, '箭头是三个点');
  assert.equal(curve.arrow.split(' ')[1], '25.0,110.0', '箭头尖就落在目标格中心');
});

test('箭头几何：目标在上方时仍取两端中心，曲线方向反过来', () => {
  const curve = flowCurve({ x: 0, y: 100, width: 20, height: 20 }, { x: 0, y: 10, width: 20, height: 20 });
  assert.equal(curve.downward, false);
  assert.deepEqual(curve.start, { x: 10, y: 110 });
  assert.deepEqual(curve.end, { x: 10, y: 20 });
});

test('流向说明文字：ops[1] → post[3]', () => {
  assert.equal(flowLabel({ from: { array: 'ops', index: 1 }, to: { array: 'post', index: 3 } }), 'ops[1] → post[3]');
  assert.equal(flowLabel({}), '?[?] → ?[?]');
});

/* ---------------- 2. 覆盖层（假 DOM 量位置） ---------------- */

function fakeElement(rect, { children = [], tagName = 'div' } = {}) {
  const classes = new Set();
  const node = {
    tagName, attributes: {}, children: [], textContent: '', style: {},
    classList: {
      add(...names) { for (const name of names) classes.add(name); },
      remove(...names) { for (const name of names) classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    setAttribute(name, value) { node.attributes[name] = String(value); },
    getAttribute(name) { return node.attributes[name] ?? null; },
    append(...nodes) { node.children.push(...nodes); },
    replaceChildren(...nodes) { node.children = [...nodes]; },
    remove() { node.removed = true; },
    getBoundingClientRect() { return rect; },
    scrollLeft: 0, scrollTop: 0, scrollWidth: 400, scrollHeight: 600,
  };
  return node;
}

const svgDoc = () => ({
  createElementNS(_ns, tag) {
    const node = {
      tagName: tag, attributes: {}, children: [], textContent: '',
      setAttribute(name, value) { node.attributes[name] = String(value); },
      getAttribute(name) { return node.attributes[name] ?? null; },
      append(...nodes) { node.children.push(...nodes); },
      replaceChildren(...nodes) { node.children = [...nodes]; },
      remove() { node.removed = true; },
    };
    return node;
  },
});

test('覆盖层：两条端都在时画一条虚线箭头 + 一条说明；两端格子同时上色；一端缺失就整条跳过', () => {
  const host = fakeElement({ left: 0, top: 0, width: 400, height: 600 });
  host.ownerDocument = svgDoc();
  const overlay = createFlowOverlay(host);
  const from = fakeElement({ left: 20, top: 40, width: 40, height: 24 });
  const to = fakeElement({ left: 20, top: 300, width: 40, height: 24 });

  const flow = { from: { array: 'ops', index: 1 }, to: { array: 'post', index: 3 } };
  const drawn = overlay.update([flow], () => ({ from, to }));
  assert.equal(drawn, 1);
  const svg = overlay.element;
  assert.equal(svg.children.length, 3, 'path + 箭头 + 文字');
  assert.equal(svg.children[0].attributes.class, 'avc-flow');
  assert.match(svg.children[0].attributes.d, /^M /, '要有路径');
  assert.equal(svg.children[1].attributes.class, 'avc-flow-arrow');
  assert.equal(svg.children[2].textContent, 'ops[1] → post[3]');
  assert.equal(svg.attributes['width'], '400', '覆盖层按内容尺寸铺满，才能跟着容器滚');
  /* 赋值两侧的格子都要上色，且来源/去处用不同的类 */
  assert.equal(from.classList.contains('avc-flow-cell-from'), true, '来源格上色');
  assert.equal(to.classList.contains('avc-flow-cell-to'), true, '去处格上色');
  assert.equal(from.classList.contains('avc-flow-cell-to'), false);

  /* 目标格还没画出来（比如要写到的新格还没出现）→ 这一帧不画，不能画半截；上一帧的色也要撤掉 */
  assert.equal(overlay.update([flow], () => ({ from, to: null })), 0);
  assert.equal(overlay.element.children.length, 0);
  assert.equal(from.classList.contains('avc-flow-cell-from'), false, '没画出来就不许留色');

  /* 没有流向 → 清空 */
  assert.equal(overlay.update([], () => ({ from, to })), 0);
  overlay.destroy();
  assert.equal(overlay.element.removed, true);
});

test('覆盖层：视口放大/平移时按 CTM 换算，箭头仍落在格子中心（这是"箭头飘走"的根因）', () => {
  const host = fakeElement({ left: 100, top: 50, width: 800, height: 1200 });
  host.ownerDocument = svgDoc();
  const overlay = createFlowOverlay(host);
  /* 视口把内容放大 2 倍、平移 (100, 50)：屏幕坐标 = 本地 × 2 + (100, 50) */
  const scale = 2, tx = 100, ty = 50;
  const ctm = {
    a: scale, b: 0, c: 0, d: scale, e: tx, f: ty,
    inverse() { const s = 1 / scale; return { a: s, b: 0, c: 0, d: s, e: -tx / scale, f: -ty / scale }; },
  };
  overlay.element.getScreenCTM = () => ctm;
  overlay.element.getBoundingClientRect = () => ({ left: tx, top: ty, width: 800, height: 1200 });
  /* 本地格子 (40,60,40,24) 与 (40,300,40,24) → 屏幕上各放大一倍并平移 */
  const from = fakeElement({ left: 180, top: 170, width: 80, height: 48 });
  const to = fakeElement({ left: 180, top: 650, width: 80, height: 48 });
  assert.equal(overlay.update([{ from: { array: 'ops', index: 1 }, to: { array: 'post', index: 3 } }], () => ({ from, to })), 1);
  const d = overlay.element.children[0].attributes.d;
  /* 起点 = 来源格本地中心 (60, 72)；终点 = 目标格本地中心 (60, 312) */
  assert.match(d, /^M 60\.0 72\.0 /, '起点必须是来源格中心（本地坐标）：' + d);
  assert.ok(d.trim().endsWith('60.0 312.0'), '终点必须是目标格中心：' + d);
  const arrow = overlay.element.children[1].attributes.points;
  assert.equal(arrow.split(' ')[1], '60.0,312.0', '箭头尖落在目标格中心');
});

test('覆盖层：拿不到布局（宽高为 0）的元素视为没画出来', () => {
  const host = fakeElement({ left: 0, top: 0, width: 400, height: 600 });
  host.ownerDocument = svgDoc();
  const overlay = createFlowOverlay(host);
  const from = fakeElement({ left: 0, top: 0, width: 0, height: 0 });
  const to = fakeElement({ left: 20, top: 300, width: 40, height: 24 });
  assert.equal(overlay.update([{ from: { array: 'a', index: 0 }, to: { array: 'b', index: 1 } }], () => ({ from, to })), 0);
});

/* ---------------- 3. 引擎侧：真的能标出"从哪格到哪格" ---------------- */

test('引擎：`post[pn] = ops[top - 1]` 的两步搬移下标要精确到格子', async () => {
  const { traceProgram } = await import('../backend/src/custom-code/detect-engine.js');
  const code = await readFile(ROOT + 'frontend/samples/ch3-expression.c', 'utf8');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 4000, withLayers: true });
  assert.equal(trace.ok, true);
  const flows = trace.layerRun.steps.flatMap((step) => (step.flows || []).map((flow) => ({ line: step.lineId, ...flow })));
  assert.equal(flows.length, 2, '这段代码在两轮收尾里各搬一次：' + JSON.stringify(flows));
  assert.deepEqual(flows.map((flow) => [flow.line, flow.from.array, flow.from.index, flow.to.array, flow.to.index]), [
    ['58', 'ops', 1, 'post', 3],
    ['58', 'ops', 0, 'post', 4],
  ], '来源是栈顶（top-1）那格，去处是 post 的 pn 那格');
  /* 同时挂到两端的层上，渲染端才找得到 */
  const withFlows = trace.layerRun.steps.flatMap((step) => step.layers).filter((layer) => layer.roles?.flows?.length);
  assert.ok(withFlows.length >= 4, '来源层与目标层都要挂：' + withFlows.length);
});

test('引擎：没有跨结构赋值时一条流向都不许有（括号匹配只操作一个栈）', async () => {
  const { traceProgram } = await import('../backend/src/custom-code/detect-engine.js');
  const code = await readFile(ROOT + 'frontend/samples/ch3-bracket.c', 'utf8');
  const trace = await traceProgram({ code, lang: 'c', maxSteps: 3000, withLayers: true });
  assert.equal(trace.ok, true);
  const flows = trace.layerRun.steps.flatMap((step) => step.flows || []);
  assert.deepEqual(flows, [], '只有一个栈、没有"从 A 搬到 B"');
});
