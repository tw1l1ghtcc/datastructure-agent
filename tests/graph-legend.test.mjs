import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGraphLegend, graphLegendItems } from '../frontend/src/features/visualization/graph-legend.js';

/**
 * 图视图的颜色说明（用户 2026-11-30："为什么节点的颜色表示的意义，说明确"）。
 * 规则和 treeviz 图例一致：**画面里有哪个标志才列哪一条**，并且把"绿是累计的"写在字面上，
 * 免得让人以为绿 = 算法认为已访问。
 */

const kindOf = (items) => items.map(([kind]) => kind);
const textOf = (items) => items.map(([, text]) => text).join(' ｜ ');

const makeNode = (tag) => {
  const node = {
    tagName: String(tag || 'div').toLowerCase(),
    className: '', textContent: '', attributes: {}, children: [], hidden: false,
    append(...items) { node.children.push(...items); },
    replaceChildren(...items) { node.children = items; },
    setAttribute(key, value) { node.attributes[key] = String(value); },
    remove() { node.removed = true; },
  };
  return node;
};
const doc = { createElement: (tag) => makeNode(tag) };

test('什么都不动的一步：只说明"白底＝还没到过"，不列不存在的颜色', () => {
  const items = graphLegendItems({ vertexCount: 4, visited: [] });
  assert.deepEqual(kindOf(items), ['is-plain']);
  assert.ok(textOf(items).includes('4 个'), '要写清还有几个顶点没到过：' + textOf(items));
});

test('绿是**累计**的，图例必须把它说清楚（不是算法里的访问标记）', () => {
  const items = graphLegendItems({ vertexCount: 4, visited: ['0', '1'] });
  assert.ok(kindOf(items).includes('is-visited'));
  const text = textOf(items);
  assert.ok(text.includes('2 个'), '到过几个要写数字：' + text);
  assert.ok(text.includes('累计'), '必须写明是累计，否则会被当成算法的 visited');
  assert.ok(text.includes('不等于算法'), '不能让人把颜色当成颜色标记数组的值：' + text);
});

test('本步的顶点 / 改值 / 边 各占一条，颜色含义一句话说清', () => {
  const items = graphLegendItems({
    vertexCount: 4, visited: ['0'], current: '2', changed: '1', edge: ['0', '1'], badgeName: 'color',
  });
  assert.deepEqual(kindOf(items), ['is-current', 'is-changed', 'is-edge', 'is-visited', 'is-plain', 'is-badge']);
  const text = textOf(items);
  assert.ok(/游标停在 2/.test(text), '当前顶点要指名：' + text);
  assert.ok(/改了顶点 1 的值/.test(text), '改值的顶点也要指名：' + text);
  assert.ok(/边 0 → 1/.test(text), '边要画成箭头：' + text);
  assert.ok(/color\[u\]/.test(text), '顶点下方小字是谁的值要写出来：' + text);
  /* 到过的 + 当前 + 改值 一共标出 3 个顶点，白底只剩 4 - 3 = 1 个 */
  assert.ok(/白＝游标还没到过（1 个）/.test(text), '白底个数＝总数减去已经标出来的：' + text);
});

test('顶点全部到过时不再列"白底"这一条（画面上根本没有白底）', () => {
  const items = graphLegendItems({ vertexCount: 2, visited: ['A', 'B'] });
  assert.deepEqual(kindOf(items), ['is-visited']);
});

test('面板：每步整块重建，没有可说的就整块隐藏', () => {
  const legend = createGraphLegend({ doc });
  assert.equal(legend.showStep({ vertexCount: 0 }), 0, '没有顶点就没什么可说明的');
  assert.equal(legend.element.hidden, true);

  assert.equal(legend.showStep({ vertexCount: 3, visited: ['A'], current: 'B' }), 3, '橙 + 绿 + 白 三条');
  assert.equal(legend.element.hidden, false);
  assert.deepEqual(legend.element.children.map((child) => child.className.split(' ').pop()),
    ['is-current', 'is-visited', 'is-plain']);

  legend.showStep({});
  assert.equal(legend.element.hidden, true, '这一步没东西可说明就要收起来');
});
