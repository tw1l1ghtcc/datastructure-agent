import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createExplanationPanel } from '../frontend/src/features/visualization/explanation-panel.js';

/**
 * 「本步解释」面板：上面一行是这一步执行的那行代码（用户 2026-11-29），下面才是解释文字。
 * 这里用最小假 DOM 验结构、顺序与"没有代码就藏起来"，不引浏览器。
 */

function withDom(run) {
  const previous = globalThis.document;
  const make = (tag) => {
    const node = {
      tagName: String(tag || 'div').toLowerCase(),
      className: '', textContent: '', hidden: false, attributes: {}, children: [],
      dataset: {},
      setAttribute(name, value) { node.attributes[name] = String(value); },
      append(...items) { node.children.push(...items); },
      replaceChildren(...items) { node.children = items; },
      addEventListener(type, handler) { node.attributes['on:' + type] = handler; },
    };
    return node;
  };
  globalThis.document = { createElement: make };
  try { return run(); } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

const classesOf = (root) => {
  const out = [];
  const walk = (node) => {
    if (node.className) out.push(node.className);
    for (const child of node.children ?? []) walk(child);
  };
  walk(root);
  return out;
};
const find = (root, className) => {
  if (String(root.className ?? '').split(/\s+/).includes(className)) return root;
  for (const child of root.children ?? []) {
    const hit = find(child, className);
    if (hit) return hit;
  }
  return null;
};

test('面板结构：标题 / 代码行 / 解释 / 状态，代码行排在解释文字**上面**', () => {
  const panel = withDom(() => createExplanationPanel());
  const order = panel.explain.children.map((node) => node.className);
  assert.deepEqual(order, ['bsviz-explain-head', 'bsviz-code', 'bsviz-caption', 'bsviz-status'],
    '代码行的位置在解释文字上面');
  assert.equal(panel.code.hidden, true, '没有代码时先藏起来');
  assert.equal(panel.code.tagName, 'pre', '代码用 pre 保留缩进');
});

test('setCode：有代码就显示原文，空白就藏起来（不留空壳）', () => {
  const panel = withDom(() => createExplanationPanel());
  panel.setCode('  p->lchild = NULL;');
  assert.equal(panel.code.hidden, false);
  assert.equal(panel.code.textContent, '  p->lchild = NULL;', '缩进要保留，代码和右边面板同一串字');

  panel.setCode('   ');
  assert.equal(panel.code.hidden, true, '全空白也要藏起来');
  panel.setCode('');
  assert.equal(panel.code.hidden, true);
});

test('收起时：代码行与解释一起隐藏（折叠开关仍然有效）', () => {
  const panel = withDom(() => createExplanationPanel());
  panel.setCode('int x = 1;');
  const toggle = find(panel.explain, 'bsviz-explain-toggle');
  toggle.attributes['on:click']();
  assert.equal(panel.explain.dataset.collapsed, 'true');
  assert.equal(toggle.textContent, '展开');
  toggle.attributes['on:click']();
  assert.equal(panel.explain.dataset.collapsed, 'false');
  assert.equal(toggle.textContent, '收起');
});
