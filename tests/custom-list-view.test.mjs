import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chainOrderOf, listLayersOf, toLinkLayer } from '../frontend/src/features/visualization/custom-list-view.js';
import { dispatch } from '../frontend/vendor/plus/vendor/engine/dispatch.js';

/**
 * 自定义代码里的**链表**要按 plus 的 link-2d 画（矩形结点 + 折线箭头 + 指针药丸），
 * 不能套 treeviz 的圆圈树视图 —— 用户 2026-11-30 的截图：一条双向链表被画成"圆圈 + next 边标签 + 一串地址"。
 *
 * 这条测试盯三件事：
 *   ① 我们的 style 3 层 → plus linkLayer 的转换只搬事实（结点值 / 链序 / 头指针 / 指针药丸）；
 *   ② 转换后真能用 plus 渲染器画出"矩形 + 箭头 + 药丸"，框里写的是结点值而不是地址；
 *   ③ window.js 里链表确实走这个视图（树仍走 treeviz）。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));

const listLayer = (over = {}) => ({
  id: 'list:head',
  title: 'head',
  style: 3,
  props: { roundShape: false, linkFirst: false, nodeW: 92, nodeH: 44, gap: 46 },
  data: {
    name: 'head（链）',
    nodes: [{ id: 'n1', value: '10' }, { id: 'n2', value: '20' }, { id: 'n3', value: '30' }],
    links: [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }],
    head: 'n1',
  },
  roles: { pointers: [{ id: 'head', label: 'head', node: 'n1' }, { id: 'cur', label: 'cur', node: 'n3' }, { id: 'i', label: 'i', index: 2 }], focus1: ['n3'] },
  ...over,
});

test('style 3 层 → plus linkLayer：结点值、链序、头指针、药丸都搬过来，地址不画进框', () => {
  const layer = toLinkLayer(listLayer());
  assert.equal(layer.style, 3);
  assert.deepEqual(layer.data.nodes.map((n) => n.value), ['10', '20', '30'], '框里写结点值');
  assert.deepEqual(layer.data.nodes.map((n) => Object.keys(n).sort().join(',')), ['id,value', 'id,value', 'id,value'], '不要把 addr 之类的字段带进渲染层');
  assert.deepEqual(layer.data.links, [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }]);
  assert.equal(layer.data.head, 'n1');
  assert.deepEqual(layer.data.order, ['n1', 'n2', 'n3'], '链序按 links 走出来');
  assert.deepEqual(layer.roles.pointers.map((p) => p.id + '→' + p.node), ['head→n1', 'cur→n3'], '只有"指到结点"的指针能成药丸');
  assert.deepEqual(layer.roles.focus1, ['n3']);
});

test('链序：成环不死循环；孤立结点也留在末尾', () => {
  assert.deepEqual(chainOrderOf({
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'x' }],
    links: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }],
    head: 'a',
  }), ['a', 'b', 'x']);
});

test('转换后的层用 plus 渲染器真画得出来：3 个矩形 + 2 条折线箭头 + 2 个药丸', () => {
  const plus = toLinkLayer(listLayer());
  const out = dispatch(3).instance.layout(plus, { x: 0, y: 0, w: 520, h: 260 }, { bg: '#ffffff' });
  const prims = out.prims;
  assert.equal(prims.filter((p) => String(p.key).startsWith('nfill-')).length, 3, '三个矩形结点');
  assert.equal(prims.filter((p) => String(p.key).startsWith('link-')).length, 2, '两条折线箭头');
  const pills = prims.filter((p) => /^ptr-[^-]+$/.test(String(p.key))).map((p) => p.key);
  assert.deepEqual(pills.sort(), ['ptr-cur', 'ptr-head'], '两个指针药丸');
  assert.deepEqual(prims.filter((p) => /^nv-/.test(String(p.key))).map((p) => p.text), ['10', '20', '30'], '框里是结点值');
  /* 头指针标记也要在（参考图里 head 那条小箭头） */
  assert.ok(prims.some((p) => p.key === 'head' || p.key === 'head-line'), '要画头指针标记');
});

test('一步里多个指针多条链：结点多的优先，最多 4 张卡，空链不出卡', () => {
  const step = {
    layers: [
      listLayer({ id: 'list:a', data: { name: 'a', nodes: [{ id: 'n0', value: '1' }], links: [], head: 'n0' }, roles: {} }),
      listLayer({ id: 'list:b' }),
      listLayer({ id: 'list:c', data: { name: 'c', nodes: [{ id: 'n0', value: '9' }, { id: 'n1', value: '8' }], links: [{ from: 'n0', to: 'n1' }], head: 'n0' }, roles: {} }),
      listLayer({ id: 'list:empty', data: { name: 'empty', nodes: [], links: [], head: null }, roles: {} }),
      { id: 'arr:a', style: 1, data: { values: [1, 2] } },
    ],
  };
  const layers = listLayersOf(step);
  assert.deepEqual(layers.map((l) => l.id), ['list:b', 'list:c', 'list:a'], '按结点数从多到少，空链与数组层不掺进来');
  assert.equal(listLayersOf(step, { limit: 2 }).length, 2);
});

test('window.js：链表走 custom-list-view，树仍走结构视图（区分树与链表）', async () => {
  const src = (await readFile(ROOT + 'frontend/src/features/visualization/window.js', 'utf8')).replace(/\r\n/g, '\n');
  assert.ok(/import \{ createCustomListView \} from '\.\/custom-list-view\.js'/.test(src), '要引入链表视图');
  /* 分流锚点：主视图判定只有一处（engine-frame.js 的 primaryViewOfRun），
     window.js 拿到 kind 之后按它分派 —— 标题与画面用的是同一个判定。 */
  const branch = /const \{ kind, layer: customFirstLayer \} = primaryViewOfRun\(nextRun\);\n([\s\S]{0,400})/.exec(src)?.[1] ?? '';
  assert.ok(/if \(kind === 'list'\) \{[\s\S]{0,200}?customList = createCustomListView\(scene\);/.test(branch), 'style 3 → 链表视图：' + branch.slice(0, 200));
  assert.ok(/\} else if \(kind === 'graph'\)/.test(branch), '图仍然走图预览');
  assert.ok(/\} else \{\n\s+structureView = createStructureView/.test(src), '树仍然走 treeviz 结构视图');
  assert.ok(/if \(customList && step\) \{\n\s+const drawn = customList\.showStep\(step\);/.test(src), '每一步都要刷新链表视图');
  assert.ok(/customList\?\.destroy\(\)/.test(src), '换运行/销毁时要清掉');
  assert.ok(/customList \? \{ \.\.\.step, layers: \(step\.layers \|\| \[\]\)\.filter\(\(layer\) => !layer \|\| layer\.style !== 3\) \} : step/.test(src), '伴生面板不要重复列已经被链表视图画过的链');
});
