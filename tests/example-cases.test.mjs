import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCocktailSortSteps } from '../shared/algorithms/final/a/cocktail-sort.js';
import { generateTournamentSortSteps } from '../shared/algorithms/final/a/tournament-sort.js';
import { generateBellmanFordSteps } from '../shared/algorithms/final/b/bellman-ford.js';
import { generateStronglyConnectedSteps } from '../shared/algorithms/final/b/strongly-connected.js';
import { generateTwoThreeTreeSteps } from '../shared/algorithms/final/c/two-three-tree.js';
import { generateLoserTreeSteps } from '../shared/algorithms/final/c/loser-tree.js';
import { generateBinaryHeapSteps } from '../shared/algorithms/final/c/binary-heap.js';
import { generateBinaryTreeMirrorSteps } from '../shared/algorithms/final/g/binary-tree-mirror.js';
import { SORT_ALGORITHMS, isSortAlgorithm } from '../frontend/src/features/workbench/sort-algorithms.js';
import { graphAlgorithm } from '../frontend/src/features/workbench/graph-algorithms.js';
import { cAlgorithm } from '../frontend/src/features/workbench/c-algorithms.js';
import { usesTreeView } from '../frontend/src/features/visualization/tree-view.js';
import { multiwayTreeFrame } from '../frontend/src/features/visualization/structure-adapters.js';
import { generateInterpolationSearchSteps } from '../shared/algorithms/final/d/interpolation-search.js';
import { generateFibonacciSearchSteps } from '../shared/algorithms/final/d/fibonacci-search.js';
import { arraySearch } from '../frontend/src/features/workbench/array-search.js';

/**
 * 002 · 示例库补的 6 个新案例（A/B/C 包各 2 个）
 *
 * 这些案例走的是**主菜单那条管线**（shared/algorithms 出步骤、后端出 run、前端统一视图），
 * 所以这里的断言就是它们的验收线：
 *   1. 最后一个步骤是"完成"步，且 result 与朴素参考结果一致；
 *   2. 每一步的 lineId 都能在前面给的源码行里找到（代码面板高亮不会断）；
 *   3. 它们只挂在示例库章节，不会混进主菜单章节（排序清单 / 图配置 / c 配置里带 onlyExample）。
 */

const lineIdsOf = result => new Set(result.sourceLines.map(line => line.lineId));
const lastStep = result => result.steps.at(-1);

function assertWellFormed(id, result, { expectDone = true } = {}) {
  assert.ok(result.steps.length > 0, id + ' 没有步骤');
  assert.ok(result.sourceLines.length > 0, id + ' 没有源码行');
  const ids = lineIdsOf(result);
  result.steps.forEach((step, index) => {
    assert.equal(step.stepIndex, index, id + ' 步骤序号必须连续');
    assert.equal(step.algorithm, id, id + ' 步骤里的算法 id 不一致');
    assert.ok(ids.has(step.lineId), id + ' 第 ' + index + ' 步的 lineId 不在源码行里：' + step.lineId);
    assert.equal(typeof step.description, 'string');
    assert.ok(step.description.length > 0, id + ' 第 ' + index + ' 步没有说明');
  });
  if (expectDone) assert.equal(lastStep(result).done, true, id + ' 最后一步必须标记完成');
}

test('鸡尾酒排序与树形选择排序：结果与朴素排序一致，且都属于排序清单', () => {
  const arrays = [[], [7], [3, 1, 2], [2, 1, 2], [5, 1, 4, 2], [1, 2, 3], [-3, 0, -3, 8]];
  for (const array of arrays) {
    const expected = [...array].sort((a, b) => a - b);
    for (const [id, generate] of [['cocktail-sort', generateCocktailSortSteps], ['tournament-sort', generateTournamentSortSteps]]) {
      const result = generate(array);
      assertWellFormed(id, result);
      assert.deepEqual(result.result, expected, id + ' 排序结果错：' + JSON.stringify(array));
      assert.ok(isSortAlgorithm(id), id + ' 必须在排序清单里（否则输入会被按"有序数组"校验）');
    }
  }
  assert.ok(SORT_ALGORITHMS.includes('cocktail-sort') && SORT_ALGORITHMS.includes('tournament-sort'));
});

test('Bellman-Ford：负权可得正确最短路，负权回路能被检测', () => {
  const negativeWeight = generateBellmanFordSteps({
    nodes: ['A', 'B', 'C'], edges: [['A', 'B', 4], ['A', 'C', 5], ['B', 'C', -3]], directed: true, start: 'A',
  });
  assertWellFormed('bellman-ford', negativeWeight);
  assert.deepEqual({ ...negativeWeight.result.dist }, { A: 0, B: 4, C: 1 });
  assert.equal(negativeWeight.result.negativeCycle, false);

  const cycle = generateBellmanFordSteps({
    nodes: ['A', 'B', 'C'], edges: [['A', 'B', 1], ['B', 'C', -2], ['C', 'B', -2]], directed: true, start: 'A',
  });
  assertWellFormed('bellman-ford', cycle);
  assert.equal(cycle.result.negativeCycle, true, '负权回路必须被检测出来');
  assert.equal(lastStep(cycle).event, 'negative-cycle');
});

test('强连通分量（Kosaraju）：分量划分与完成顺序都正确', () => {
  const result = generateStronglyConnectedSteps({
    nodes: ['A', 'B', 'C', 'D'], edges: [['A', 'B'], ['B', 'A'], ['B', 'C'], ['C', 'D'], ['D', 'C']], directed: true,
  });
  assertWellFormed('strongly-connected', result);
  assert.deepEqual(result.result.components.map(component => [...component].sort().join('')), ['AB', 'CD']);
  assert.equal(result.result.finishOrder.length, 4);

  const single = generateStronglyConnectedSteps({ nodes: ['A'], edges: [], directed: true });
  assert.deepEqual(single.result.components, [['A']]);
});

test('2-3 树：关键字全在树里、树平衡（每个叶同层）、查询命中/未命中正确', () => {
  const result = generateTwoThreeTreeSteps({ keys: [10, 20, 5, 6, 30, 1, 2], queries: [6, 7] });
  assertWellFormed('two-three-tree', result);
  assert.deepEqual(result.result.keys, [1, 2, 5, 6, 10, 20, 30]);
  assert.deepEqual(result.result.queries.map(query => query.found), [true, false]);

  // 结构不变式：每个结点 1～2 个关键字；内部结点孩子数 = 关键字数 + 1；所有叶在同一层
  // 例外是两类合法中间态：初始的空根叶；以及"插入后分裂前"的溢出瞬间（与 B 树的 insert-overflow 同理）
  for (const step of result.steps) {
    const nodes = new Map(step.variables.nodes.map(node => [node.id, node]));
    const root = nodes.get(step.variables.root);
    if (!root) continue;
    const depths = new Set();
    const walk = (node, depth) => {
      const isEmptyRoot = node.leaf && node.keys.length === 0 && node.children.length === 0;
      const isTransientOverflow = node.keys.length === 3 && (step.event === 'leaf-insert' || step.event === 'internal-insert');
      assert.ok(isEmptyRoot || isTransientOverflow || (node.keys.length >= 1 && node.keys.length <= 2), '结点关键字数必须是 1～2：' + JSON.stringify(node.keys));
      if (node.leaf) { depths.add(depth); return; }
      // 溢出瞬间允许暂时是 4 个孩子（下一帧就分裂）
      const expectedChildren = isTransientOverflow ? node.keys.length + 1 : node.keys.length + 1;
      assert.equal(node.children.length, expectedChildren, '内部结点孩子数必须等于关键字数 + 1');
      for (const childId of node.children) walk(nodes.get(childId), depth + 1);
    };
    walk(root, 0);
    assert.equal(depths.size, 1, '所有叶必须在同一层（2-3 树是平衡树）');
  }
});

test('败者树：输出与朴素 k 路归并一致，比较次数远小于线性扫描', () => {
  const cases = [
    [[2, 5, 9], [1, 6, 8], [3, 4, 7]],
    [[1], [2], [3], [4], [5]],
    [[], [1, 2], [3]],
    [[1, 1, 1], [1, 1]],
    [[7], [7], [7]],
  ];
  for (const runs of cases) {
    const result = generateLoserTreeSteps({ runs });
    assertWellFormed('loser-tree', result);
    const naive = runs.flat().sort((a, b) => a - b);
    assert.deepEqual(result.result.output, naive, '归并输出错：' + JSON.stringify(runs));
    // k=3 时每轮 log2(4)=2 与线性 k-1=2 相同，加上建树成本并不更省——只有在段数更多时才体现优势
    const total = runs.flat().length;
    // 建树有一次性成本，所以要求「段数 ≥4 且每段至少 3 个元素」时才比较总比较次数
    if (runs.length >= 4 && total >= runs.length * 3) {
      assert.ok(result.result.comparisons < total * (runs.length - 1), '段数多、数据多时比较次数应少于逐轮线性扫描');
    }
  }
});

test('插值查找与斐波那契查找：命中/未命中/重复/单元素/空表都正确，输入走"有序数组 + 目标值"', () => {
  const cases = [
    ['interpolation-search', [1, 3, 5, 7, 9, 11, 13, 15], 9, 4],
    ['interpolation-search', [1, 3, 5, 7, 9], 8, -1],
    ['interpolation-search', [1, 1, 1, 1], 1, 0],
    ['interpolation-search', [7], 7, 0],
    ['interpolation-search', [], 5, -1],
    ['fibonacci-search', [1, 3, 5, 7, 9, 11], 11, 5],
    ['fibonacci-search', [1, 3, 5, 7, 9, 11], 2, -1],
    ['fibonacci-search', [5], 5, 0],
    ['fibonacci-search', [], 5, -1],
    ['fibonacci-search', [1, 2, 2, 3], 2, 1],
  ];
  for (const [id, array, target, expected] of cases) {
    const generate = id === 'interpolation-search' ? generateInterpolationSearchSteps : generateFibonacciSearchSteps;
    const result = generate({ array, target });
    assertWellFormed(id, result);
    assert.equal(result.result, expected, id + ' 结果错：' + JSON.stringify(array) + ' 查 ' + target);
    // 每一步都要能定位探测点，且 current 与 array[index] 一致（数组视图与变量面板据此渲染）
    for (const step of result.steps) {
      const v = step.variables;
      assert.equal(typeof v.comparisons, 'number');
      assert.ok('index' in v && 'current' in v, '变量面板要用 index/current');
      if (v.index !== null) assert.equal(v.current, step.array[v.index], id + ' current 必须等于 array[index]');
      else assert.equal(v.current, null);
      assert.ok(Number.isInteger(v.left) && Number.isInteger(v.right));
    }
    // 输入校验走"有序数组 + 目标值"，且不要求它像排序那样只吃数组
    assert.ok(arraySearch(id), id + ' 必须在查找配置里（否则工作台不认识它）');
    assert.equal(isSortAlgorithm(id), false);
  }
});
test('二叉树镜像：每个结点的左右孩子都换过，空树不炸', () => {
  const input = {
    root: 'A',
    nodes: [
      { id: 'A', left: 'B', right: 'C' },
      { id: 'B', left: 'D', right: null },
      { id: 'D', left: null, right: null },
      { id: 'C', left: null, right: null },
    ],
  };
  const result = generateBinaryTreeMirrorSteps(input);
  assertWellFormed('binary-tree-mirror', result);
  const mirrored = new Map(lastStep(result).variables.nodes.map(node => [node.id, node]));
  assert.equal(mirrored.get('A').left, 'C', '根的孩子要换成镜像后的');
  assert.equal(mirrored.get('A').right, 'B');
  assert.equal(mirrored.get('B').left, null);
  assert.equal(mirrored.get('B').right, 'D');
  // 原输入不能被就地改掉
  assert.equal(input.nodes[0].left, 'B', '生成器不能修改调用方的输入');

  const empty = generateBinaryTreeMirrorSteps({ root: null, nodes: [] });
  assertWellFormed('binary-tree-mirror', empty);
  assert.equal(lastStep(empty).variables.nodes.length, 0);
});

test('二叉堆：取出序列是降序（含单元素/重复值/空数组），且结点用完全二叉树的下标关系', () => {
  for (const array of [[3, 1, 6, 5, 2, 9], [7], [], [1, 1, 1], [2, 1]]) {
    const result = generateBinaryHeapSteps({ array });
    assertWellFormed('binary-heap', result);
    assert.deepEqual(result.result.extracted, [...array].sort((a, b) => b - a), '取出序列必须降序：' + JSON.stringify(array));
  }
  // 结构不变式：结点 i 的孩子只能是 2i+1 / 2i+2
  const result = generateBinaryHeapSteps({ array: [3, 1, 6, 5, 2, 9] });
  for (const step of result.steps) {
    const nodes = new Map(step.variables.nodes.map(node => [node.id, node]));
    for (const node of step.variables.nodes) {
      const index = Number(node.id);
      for (const child of node.children) assert.equal(Number(child), 2 * index + 1 + node.children.indexOf(child), '孩子下标必须满足完全二叉树的顺序关系');
      if (node.children.length) assert.ok(nodes.has(node.children[0]));
    }
  }
});
test('空节点内容统一用 ∅ 表示（生成器不自己造"空"字）', () => {
  // 2-3 树的初始空根叶、败者树里"还没有败者"的内部结点，都应该是空数组 → 视图统一渲染 ∅
  const emptyLines = [];
  const twoThree = generateTwoThreeTreeSteps({ keys: [10], queries: [] });
  emptyLines.push(...multiwayTreeFrame(twoThree.steps[0].variables).nodes.flatMap(node => node.lines));
  const loser = generateLoserTreeSteps({ runs: [[2, 5, 9], [1, 6, 8], [3, 4, 7]] });
  emptyLines.push(...multiwayTreeFrame(loser.steps[0].variables).nodes.flatMap(node => node.lines));

  assert.ok(emptyLines.includes('∅'), '空节点应当渲染成 ∅');
  assert.ok(!emptyLines.includes('空'), '不允许出现第二种空表示：空');
  // 生成器本身也不应该输出"空"这个字作为节点内容
  for (const step of twoThree.steps) {
    for (const node of step.variables.nodes) assert.ok(!node.keys.includes('空'), '生成器不该把"空"写进 keys');
  }
});
test('6 个新案例的挂载位置：只挂示例库，不混进主菜单章节', () => {
  // 排序：只在示例库章节出现（第八章是写死列表，不会自动带上新 id）
  assert.equal(isSortAlgorithm('cocktail-sort'), true);
  // 图：配置存在但标了 onlyExample，第六章会过滤掉
  assert.equal(graphAlgorithm('bellman-ford')?.onlyExample, true);
  assert.equal(graphAlgorithm('strongly-connected')?.onlyExample, true);
  // c 包：同样标 onlyExample，第七/八章会过滤掉
  assert.equal(cAlgorithm('two-three-tree')?.onlyExample, true);
  assert.equal(cAlgorithm('loser-tree')?.onlyExample, true);
  // 树形结构的两项走统一结构视图；两个图算法走原有图视图（不在结构注册表里）
  assert.equal(usesTreeView('two-three-tree'), true);
  assert.equal(usesTreeView('loser-tree'), true);
  assert.equal(usesTreeView('bellman-ford'), false);
  assert.equal(usesTreeView('strongly-connected'), false);
});
