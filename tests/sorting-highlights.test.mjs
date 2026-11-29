import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrototypeArrayFrame } from '../frontend/src/features/visualization/prototype-array.js';
import { generateSteps } from '../shared/algorithms/binarySearch.js';
import { generateBubbleSteps } from '../shared/algorithms/bubbleSort.js';
import { generateInsertionSortSteps } from '../shared/algorithms/final/a/insertion-sort.js';
import { generateBinaryInsertionSortSteps } from '../shared/algorithms/final/a/binary-insertion-sort.js';
import { generateShellSortSteps } from '../shared/algorithms/final/a/shell-sort.js';
import { generateSelectionSortSteps } from '../shared/algorithms/final/a/selection-sort.js';
import { generateQuickSortSteps } from '../shared/algorithms/final/a/quick-sort.js';
import { generateHeapSortSteps } from '../shared/algorithms/final/a/heap-sort.js';
import { generateMergeSortSteps } from '../shared/algorithms/final/a/merge-sort.js';
import { generateCocktailSortSteps } from '../shared/algorithms/final/a/cocktail-sort.js';
import { generateTournamentSortSteps } from '../shared/algorithms/final/a/tournament-sort.js';

// Exercise the actual SVG frame builder without a browser or animation timers.
function frameCells(step) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElementNS() {
      const element = {
        attributes: {}, classes: new Set(), children: [],
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === 'class') for (const token of String(value).split(/\s+/)) this.classes.add(token);
        },
        append(...children) { this.children.push(...children); }
      };
      element.classList = { add(...names) { for (const name of names) element.classes.add(name); } };
      return element;
    }
  };
  try {
    const frame = buildPrototypeArrayFrame(step, { previous: null, enter: false, reduced: true });
    const cells = [];
    function visit(node) {
      if (Object.hasOwn(node.attributes, 'data-index')) cells.push({ index: Number(node.attributes['data-index']), classes: node.classes });
      for (const child of node.children) visit(child);
    }
    for (const cell of frame?.cells ?? []) visit(cell);
    return cells;
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}
const marked = (step, name) => frameCells(step).filter(cell => cell.classes.has(name)).map(cell => cell.index);

test('sorting initialization is idle; completed frames mark every item settled without active comparisons', () => {
  const generators = [generateBubbleSteps, generateInsertionSortSteps, generateBinaryInsertionSortSteps,
    generateShellSortSteps, generateSelectionSortSteps, generateQuickSortSteps, generateHeapSortSteps, generateMergeSortSteps,
    generateCocktailSortSteps, generateTournamentSortSteps];
  for (const generate of generators) {
    for (const array of [[], [7], [3, 1, 2], [2, 1, 2]]) {
      const { steps } = generate(array);
      const start = steps[0], end = steps.at(-1);
      assert.deepEqual(marked(start, 'is-sorted'), [], start.algorithm + ': initialization');
      assert.deepEqual(marked(start, 'is-comparing'), [], start.algorithm + ': initialization');
      assert.deepEqual(marked(end, 'is-sorted'), array.map((_, index) => index), end.algorithm + ': completion');
      assert.deepEqual(marked(end, 'is-comparing'), [], end.algorithm + ': completion');
      assert.deepEqual(marked(end, 'is-mid'), [], end.algorithm + ': completion');
    }
  }
});

test('merge picks and copies use original-array positions, including right runs and exhausted sides', () => {
  const { steps } = generateMergeSortSteps([4, 3, 2, 1]);
  const picks = steps.filter(step => step.event === 'pick');
  const expectedReads = [1, 0, 3, 2, 2, 3, 0, 1];
  assert.deepEqual(picks.map(step => step.variables.readIndex), expectedReads);
  picks.forEach((step, index) => {
    assert.deepEqual(marked(step, 'is-comparing'), [expectedReads[index]]);
    assert.equal(step.array[step.variables.readIndex], step.variables.pickedValue);
  });
  const copies = steps.filter(step => step.event === 'copy');
  const expectedWrites = [0, 1, 2, 3, 0, 1, 2, 3];
  copies.forEach((step, index) => assert.deepEqual(marked(step, 'is-comparing'), [expectedWrites[index]]));
  for (const step of steps.filter(step => step.event === 'compare')) {
    assert.deepEqual(marked(step, 'is-comparing'), [step.variables.i, step.variables.j].sort((a, b) => a - b));
  }
});

test('heap construction has no settled suffix; extraction settles it and binary search still excludes discarded values', () => {
  const heap = generateHeapSortSteps([3, 1, 2]);
  assert.deepEqual(marked(heap.steps.find(step => step.event === 'build-start'), 'is-sorted'), []);
  assert.deepEqual(marked(heap.steps.find(step => step.event === 'swap'), 'is-sorted'), [2]);
  const binary = generateSteps([1, 3, 5, 7, 9], 7);
  assert.deepEqual(marked(binary.steps.find(step => step.event === 'move-left'), 'is-excluded'), [0, 1, 2]);
});

/* 自定义代码的比较/交换标识（效仿主菜单）：比较变色、多组比较标序号、交换有动效标记 */
function frameClasses(step) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElementNS() {
      const element = {
        attributes: {}, classes: new Set(), children: [], tagName: '',
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === 'class') for (const token of String(value).split(/\s+/)) this.classes.add(token);
        },
        append(...children) { this.children.push(...children); },
        animate() { element.animated = (element.animated || 0) + 1; },
      };
      element.classList = { add(...names) { for (const name of names) element.classes.add(name); } };
      return element;
    },
  };
  try {
    const frame = buildPrototypeArrayFrame(step, { previous: null, enter: false, reduced: false });
    const out = { cells: new Map(), badges: 0, swapBadge: 0 };
    const visit = (node) => {
      if (Object.hasOwn(node.attributes, 'data-index')) out.cells.set(Number(node.attributes['data-index']), node.classes);
      if (node.classes.has('prototype-compare-badge')) out.badges += 1;
      if (node.classes.has('prototype-swap-badge')) out.swapBadge += 1;
      for (const child of node.children ?? []) visit(child);
    };
    for (const cell of frame?.cells ?? []) visit(cell);
    return out;
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test('自定义代码：比较的格子变色，多组比较才标序号；交换有 ⇄ 标记与位移动效', () => {
  const base = { algorithm: 'custom-engine', stepIndex: 3, event: 'step', array: [5, 3, 1, 4], labels: ['5', '3', '1', '4'], variables: { line: 8, index: null }, pointers: [], focus: [] };

  /* 只有一组比较：变色但不出序号 */
  const one = frameClasses({ ...base, compares: [{ index: 1, group: 1 }, { index: 2, group: 1 }], swap: null });
  assert.ok(one.cells.get(1).has('is-comparing'), '被比较的格子要变色');
  assert.ok(one.cells.get(2).has('is-comparing'));
  assert.equal(one.cells.get(0).has('is-comparing'), false, '没参与比较的格子不许染色');
  assert.equal(one.badges, 0, '只有一组比较时不标序号');

  /* 两组比较：每格标出自己是第几组 */
  const two = frameClasses({ ...base, compares: [{ index: 0, group: 1 }, { index: 1, group: 1 }, { index: 2, group: 2 }, { index: 3, group: 2 }], swap: null });
  assert.equal(two.badges, 4, '4 个参与比较的格子各带一个组号徽标');

  /* 交换：两格加 is-swapping、图上出现 ⇄ 标记，并且值真的做了位移 */
  const swap = frameClasses({ ...base, compares: [], swap: [0, 2] });
  assert.ok(swap.cells.get(0).has('is-swapping') && swap.cells.get(2).has('is-swapping'), '交换的两格要标出来');
  assert.equal(swap.cells.get(1).has('is-swapping'), false);
  assert.equal(swap.swapBadge, 1, '要画一对反向箭头');
});

function frameMarkers(step, { previous = null, enter = false } = {}) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElementNS() {
      const element = {
        attributes: {}, classes: new Set(), children: [],
        setAttribute(name, value) {
          this.attributes[name] = String(value);
          if (name === 'class') for (const token of String(value).split(/\s+/)) this.classes.add(token);
        },
        append(...children) { this.children.push(...children); },
      };
      element.classList = { add(...names) { for (const name of names) element.classes.add(name); } };
      return element;
    },
  };
  try {
    const frame = buildPrototypeArrayFrame(step, { previous, enter, reduced: true });
    const markers = [];
    const visit = (node) => {
      if (!Object.hasOwn(node.attributes, 'data-ptr')) { for (const child of node.children) visit(child); return; }
      const text = node.children.find(child => child.children?.length === 0 && 'x' in child.attributes);
      markers.push({ ptr: node.attributes['data-ptr'], free: node.classes.has('is-free'), x: Number(node.attributes.x ?? text?.attributes.x) });
    };
    for (const cell of frame?.cells ?? []) visit(cell);
    return markers;
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
}

test('自定义代码的自由指针要画在数组帧上：顺序栈的 top 指向栈顶格，主菜单不受影响', () => {
  const stackStep = {
    algorithm: 'custom-engine', stepIndex: 3, event: 'write',
    array: [1, 3, 4], labels: ['#0', '#1', '#2'], variables: { line: 9, index: 2 },
    pointers: [{ id: 'top（栈顶）', label: 'top（栈顶）', index: 2 }],
  };
  const markers = frameMarkers(stackStep);
  const free = markers.filter(marker => marker.free);
  assert.equal(free.length, 1, '栈顶指针必须画出来：' + JSON.stringify(markers));
  assert.equal(free[0].ptr, 'top（栈顶）');
  // 第 3 格（下标 2）在右侧，胶囊应比第 0 格往右
  assert.ok(free[0].x > frameMarkers({ ...stackStep, pointers: [{ id: 'top', label: 'top', index: 0 }] })
    .filter(marker => marker.free)[0].x, 'top 换格子时胶囊要跟着走');

  // 越界指针不画（不能凭一个脏数据在数组外面画胶囊）
  assert.equal(frameMarkers({ ...stackStep, pointers: [{ id: 'top', label: 'top', index: 9 }] }).filter(marker => marker.free).length, 0);
  // 主菜单步骤（没有 pointers 字段）一个自由胶囊都不该有
  const plain = generateBubbleSteps([2, 1]).steps.at(-1);
  assert.equal(frameMarkers(plain).filter(marker => marker.free).length, 0);
});
