import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ARRAY_MIN_CELL_W, neededArrayWidth } from '../frontend/vendor/plus/app/svg-stage.js';
import { dispatch } from '../frontend/vendor/plus/vendor/engine/dispatch.js';

/**
 * 一维数组卡：**数值不许被省略号吃掉，左右不许被裁掉**。
 *
 * 用户 2026-11-30 的截图（`temp.ch` + 16 个 float 格）：格子被压到 ~20px，值显示成 `4…`、`9…`、`2…`，
 * 首尾两格还各被切掉一块。根因有两个，这里各钉一条：
 *   ① `one-array` 的 fitLabel 在放不下时"截断 + 省略号" → 数字被吃掉；
 *   ② 画布宽度按可见宽度算，16 格硬挤进去 → 格窄、值放不下、两端顶到边缘。
 * 现在：格子按"每格至少 ARRAY_MIN_CELL_W"排版，画布跟着变宽（外层横向滚动），值放不下就压缩字距。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LABELS = ['4.53', '9.1', '2.2', '0', '2', '0', '0', '0', '5.5', '2.2', '2.2', '0', '5.5', '2.2', '2.2', '0'];

const arrayLayer = (labels) => ({
  id: 'arr:temp',
  title: 'temp.ch',
  style: 1,
  props: {},
  data: {
    name: 'temp.ch',
    values: labels.map(Number),
    labels: [...labels],
    indexBase: 0,
  },
  roles: { pointers: [], focus1: [], focus2: [] },
});

const layoutAt = (layer, width) => dispatch(1).instance.layout(layer, { x: 0, y: 0, w: width, h: 300 }, { bg: '#ffffff' }).prims;

test('长数组的卡按"每格至少 44px"加宽，短数组维持原宽度；其它结构的卡不受影响', () => {
  const long = arrayLayer(LABELS);
  const wide = neededArrayWidth(long, 460);
  assert.ok(wide > 460, '16 格在 460px 的卡里放不下，画布必须加宽：' + wide);
  assert.ok(wide >= LABELS.length * ARRAY_MIN_CELL_W, '加宽后每格至少 ' + ARRAY_MIN_CELL_W + 'px：' + wide);

  const short = arrayLayer(['1', '2', '3', '4']);
  assert.equal(neededArrayWidth(short, 460), 460, '4 格本来就放得下，不该无谓加宽');

  assert.equal(neededArrayWidth({ style: 3, data: { nodes: [] } }, 460), 460, '非数组层不改宽度');
  assert.equal(neededArrayWidth(null, 460), 460, '没有层就按可见宽度');

  const huge = arrayLayer(Array.from({ length: 200 }, (_, i) => String(i)));
  assert.ok(neededArrayWidth(huge, 460) <= 3200, '再长的数组画布也要有上限，不能宽到荒唐');
});

test('加宽后的画布：16 个 float 的值原样显示，一格都没被截断，两端也没出画布', () => {
  const layer = arrayLayer(LABELS);
  const width = neededArrayWidth(layer, 460);
  const prims = layoutAt(layer, width);

  const cells = prims.filter((p) => p.kind === 'rect' && /^cell-/.test(p.key));
  const values = prims.filter((p) => /^val-/.test(p.key));
  assert.equal(cells.length, LABELS.length);
  assert.equal(values.length, LABELS.length);

  const truncated = values.filter((p) => String(p.text).includes('…'));
  assert.deepEqual(truncated.map((p) => p.text), [], '数值不许出现省略号');
  assert.deepEqual(values.map((p) => p.text), LABELS, '每个格子的值都要与数组原值一致');

  const left = Math.min(...cells.map((c) => c.x));
  const right = Math.max(...cells.map((c) => c.x + c.w));
  assert.ok(left >= 0, '最左一格必须还在画布里：' + left);
  assert.ok(right <= width, `最右一格不能被裁掉（右沿 ${right} 应 ≤ 画布 ${width}）`);
  assert.ok(left > 8 && right < width - 8, '两端都要留出边距，不能被贴边切掉');
});

test('真的窄到放不下（超长数组被画布上限挡住）时，宁可压缩字距也不丢字', () => {
  const layer = arrayLayer(Array.from({ length: 200 }, (_, i) => String(i * 137)));
  const width = neededArrayWidth(layer, 460);
  const values = layoutAt(layer, width).filter((p) => /^val-/.test(p.key));
  assert.ok(values.length === 200);
  assert.deepEqual(values.filter((p) => String(p.text).includes('…')), [], '压缩也不要省略号');
  assert.ok(values.some((p) => p.textLength), '放不下时要用 textLength 压缩字距');
});

test('vendor 副本与 drivenengine/plus0102 的源保持一致（这次改过的 5 个文件）', async () => {
  const files = [
    'app/svg-stage.js', 'app/prim-dom.js', 'app/plus-viz.css',
    'vendor/engine/prims.js', 'vendor/engine/renderers/one-array.js',
  ];
  for (const file of files) {
    const a = await readFile(ROOT + 'frontend/vendor/plus/' + file, 'utf8');
    const b = await readFile(ROOT + 'drivenengine/plus0102/' + file, 'utf8');
    assert.equal(a.replace(/\r\n/g, '\n'), b.replace(/\r\n/g, '\n'), file + '：vendor 副本与 drivenengine 源脱节了');
  }
});
