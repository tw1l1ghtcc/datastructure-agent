import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCompanionPanel } from '../frontend/src/features/custom-code/companion-views.js';

/**
 * 自定义代码的伴生视图：主视图之外的数据结构（数组 / 矩阵 / 其它链树图）一起显示。
 * 这里用最小假 DOM 验"按层类型分派"和"主层不重复画"，不引浏览器、不认识任何算法。
 */

const makeNode = (tag) => {
  const node = {
    tagName: String(tag || 'div').toLowerCase(),
    className: '', textContent: '', dataset: {}, attributes: {}, children: [], hidden: false,
    append(...items) { node.children.push(...items); },
    replaceChildren(...items) { node.children = items; },
    remove() { node.removed = true; },
  };
  return node;
};
const doc = { createElement: (tag) => makeNode(tag) };
const textsOf = (root) => {
  const out = [];
  const walk = (node) => { if (node.textContent) out.push(String(node.textContent)); for (const child of node.children ?? []) walk(child); };
  walk(root);
  return out;
};
const findAll = (root, predicate) => {
  const out = [];
  const walk = (node) => { if (predicate(node)) out.push(node); for (const child of node.children ?? []) walk(child); };
  walk(root);
  return out;
};

test('数组层 → 格子卡：未写过的格子显示 ?，本步聚焦的格子加 is-focus', () => {
  const panel = createCompanionPanel({ doc });
  const step = { layers: [
    { id: 'arr:nums', title: 'nums', style: 1, data: { values: [3, 1, 2], labels: ['3', '1', '2'], known: [true, false, true] }, roles: { focus1: [1] } },
  ] };
  const count = panel.showStep(step);
  assert.equal(count, 1);
  const cells = findAll(panel.element, (node) => String(node.className).split(/\s+/).includes('cc-cell'));
  assert.deepEqual(cells.map((cell) => cell.textContent), ['3', '?', '2'], '没写过的格子不能把内存里的乱值当数据');
  assert.ok(cells[1].className.includes('is-focus'), '本步聚焦的格子要高亮');
  assert.equal(panel.element.hidden, false);
});

test('矩阵层 → 小表格：聚焦格高亮，超过 6×6 只画左上 6×6', () => {
  const panel = createCompanionPanel({ doc });
  const values = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => '0'));
  values[0][1] = '1';
  const step = { layers: [{ id: 'mat:edge', title: 'edge', style: 2, data: { values, rows: 8, cols: 8 }, roles: { focus1: ['0,1'] } }] };
  panel.showStep(step);
  const cells = findAll(panel.element, (node) => String(node.className).split(/\s+/).includes('cc-matrix-cell'));
  assert.equal(cells.length, 36, '最多画 6×6');
  const focus = cells.find((cell) => cell.className.includes('is-focus'));
  assert.ok(focus, '聚焦格要高亮');
  assert.equal(focus.dataset.cell, '0,1');
});

test('其它链/树/图 → 摘要卡（结点数 + 标签，不重复画一遍）', () => {
  const panel = createCompanionPanel({ doc });
  const step = { layers: [{
    id: 'list:hB', title: 'hB', style: 3,
    data: { nodes: [{ id: 'n0', label: '3' }, { id: 'n1', label: '5' }] },
    roles: { cursor: { node: 'n1' } },
  }] };
  panel.showStep(step);
  const texts = textsOf(panel.element);
  assert.ok(texts.includes('2 个结点 · 链'), '要能看出是几个结点的链：' + texts.join('|'));
  assert.ok(texts.some((text) => text.includes('3 → 5')), '链的标签按顺序连起来');
  assert.ok(texts.some((text) => text.includes('当前节点：5')), '有游标就写当前节点');
});

test('主视图那一层不重复画；一步只有主层时整块隐藏', () => {
  const panel = createCompanionPanel({ doc });
  const primary = { id: 'graph-arr:edge', title: 'edge（图）', style: 10, data: { nodes: [{ id: 'g0', label: 'A' }], edges: [] } };
  const extra = { id: 'arr:color', title: 'color', style: 1, data: { values: [1], labels: ['1'] } };
  assert.equal(panel.showStep({ layers: [primary, extra] }, primary.id), 1, '只画伴生的那个');
  assert.equal(panel.showStep({ layers: [primary] }, primary.id), 0);
  assert.equal(panel.element.hidden, true, '一步只有主结构时不该留一条空面板');

  /* 数组/矩阵/其它结构混在一起：一次最多 2 张数组卡 + 1 张矩阵 + 2 张结构卡 */
  const many = { layers: [
    { id: 'arr:a', title: 'a', style: 1, data: { values: [1], labels: ['1'] } },
    { id: 'arr:b', title: 'b', style: 1, data: { values: [2], labels: ['2'] } },
    { id: 'arr:c', title: 'c', style: 1, data: { values: [3], labels: ['3'] } },
    { id: 'mat:m', title: 'm', style: 2, data: { values: [['0']], rows: 1, cols: 1 } },
    { id: 'list:l1', title: 'l1', style: 3, data: { nodes: [{ id: 'n0', label: 'x' }] } },
    { id: 'list:l2', title: 'l2', style: 3, data: { nodes: [{ id: 'n0', label: 'y' }] } },
    { id: 'list:l3', title: 'l3', style: 3, data: { nodes: [{ id: 'n0', label: 'z' }] } },
  ] };
  assert.equal(panel.showStep(many, null), 5, '2 数组 + 1 矩阵 + 2 链');
});
