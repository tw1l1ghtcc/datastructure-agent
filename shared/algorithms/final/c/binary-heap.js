/**
 * 二叉堆（完全二叉树的顺序存储）—— 示例库「二叉树与树的应用」新案例（002）
 *
 * 为什么选它：主菜单第八章有堆排序，但那是**数组视图**；把"堆就是一棵完全二叉树"这件事
 * 画出来（下标 i 的左孩子 2i+1、右孩子 2i+2）正是"树的应用"的经典。主菜单没有这个视图。
 *
 * 与项目的一致性：步骤变量直接给 {root, nodes:[{id, keys, children, leaf}], currentNode, path}，
 * 与 B 树/2-3 树同一套结构描述，因此复用统一结构视图的多关键字节点（这里每个结点一个关键字）。
 */
const SOURCE_VERSION = 'binary-heap-c-v1';

const SOURCE_LINES = [
  { lineId: 'init', text: 'void build_heap(long long a[], int n) {           /* 大根堆 */' },
  { lineId: 'build-start', text: '  for (int i = n / 2 - 1; i >= 0; --i) sift_down(a, n, i);' },
  { lineId: 'sift', text: 'void sift_down(long long a[], int n, int i) {' },
  { lineId: 'children', text: '  int l = 2 * i + 1, r = 2 * i + 2, largest = i;   /* 完全二叉树的下标关系 */' },
  { lineId: 'compare-left', text: '  if (l < n && a[l] > a[largest]) largest = l;' },
  { lineId: 'compare-right', text: '  if (r < n && a[r] > a[largest]) largest = r;' },
  { lineId: 'swap', text: '  if (largest != i) { swap(a, i, largest); sift_down(a, n, largest); }' },
  { lineId: 'extract', text: 'long long extract_max(long long a[], int *n) {' },
  { lineId: 'extract-swap', text: '  long long top = a[0]; a[0] = a[--*n]; sift_down(a, *n, 0); return top;' },
  { lineId: 'done', text: '}' },
];

const isInt = value => Number.isSafeInteger(value);

function validate(input) {
  const { array } = input ?? {};
  if (!Array.isArray(array) || array.length > 24) throw new TypeError('array 必须是 0 到 24 个安全整数的数组。');
  if (!array.every(isInt)) throw new TypeError('数组元素必须是安全整数。');
  return { array };
}

export const DEFAULT_INPUT = { array: [3, 1, 6, 5, 2, 9] };

/** 由数组下标推出完全二叉树的结构（顺序存储 → 链式形态） */
function treeOf(a, size) {
  const nodes = [];
  for (let i = 0; i < size; i += 1) {
    const children = [];
    if (2 * i + 1 < size) children.push(String(2 * i + 1));
    if (2 * i + 2 < size) children.push(String(2 * i + 2));
    nodes.push({
      id: String(i),
      keys: [String(a[i])],
      children,
      leaf: children.length === 0,
      tag: 'i=' + i,
    });
  }
  return nodes;
}

export function generateBinaryHeapSteps(input) {
  const { array } = validate(input);
  const a = [...array];
  const n = a.length;
  const steps = [];
  let heapSize = n;
  let comparisons = 0;
  const extracted = [];          // 依次取出的堆顶（降序序列）

  function record(event, lineId, description, { currentNode = null, path = [], extra = {} } = {}) {
    const done = event === 'done';
    steps.push({
      schemaVersion: '1.0', algorithm: 'binary-heap', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId,
      variables: {
        root: n === 0 ? null : '0',
        nodes: treeOf(a, heapSize),
        currentNode,
        path,
        heapSize,
        comparisons,
        array: [...a],
        ...extra,
      },
      description, done,
      result: done ? { extracted: [...extracted], comparisons } : null,
    });
  }

  record('init', 'init', n === 0 ? '数组为空，没有结点。' : `把 ${n} 个元素看成一棵完全二叉树：下标 i 的左孩子是 2i+1、右孩子是 2i+2。`);
  if (n === 0) {
    record('done', 'done', '空堆，无需调整。');
    return { steps, result: { extracted: [], comparisons }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  record('build-start', 'build-start', `从最后一个非叶结点（下标 ${Math.floor(n / 2) - 1}）开始向前逐个下沉，建大根堆。`);

  const siftDown = (start) => {
    let i = start;
    for (;;) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let largest = i;
      record('compare', 'children', `结点 ${i}（值 ${a[i]}）：左孩子${left < heapSize ? '下标 ' + left + '（值 ' + a[left] + '）' : '不存在'}，右孩子${right < heapSize ? '下标 ' + right + '（值 ' + a[right] + '）' : '不存在'}。`, { currentNode: String(i), path: [String(i)] });
      if (left < heapSize) {
        comparisons += 1;
        if (a[left] > a[largest]) largest = left;
      }
      if (right < heapSize) {
        comparisons += 1;
        if (a[right] > a[largest]) largest = right;
      }
      record('compare', 'compare-right', `三者中最大的是${largest === i ? '根自己' : '下标 ' + largest}（值 ${a[largest]}）。`, { currentNode: String(largest), path: [String(i), String(largest)] });
      if (largest === i) break;
      [a[i], a[largest]] = [a[largest], a[i]];
      record('swap', 'swap', `交换下标 ${i} 与 ${largest}：父结点与较大的孩子换位，继续下沉。`, { currentNode: String(largest), path: [String(i), String(largest)] });
      i = largest;
    }
  };

  for (let i = Math.floor(n / 2) - 1; i >= 0; i -= 1) siftDown(i);
  record('build-end', 'build-start', `大根堆建好：每个结点都不小于它的孩子，堆顶 ${a[0]} 是最大值。`);

  // 逐个取出堆顶（堆排序的前半段，用树视图看"谁上浮成了新堆顶"）
  let remaining = n;
  while (remaining > 1) {
    const top = a[0];
    a[0] = a[remaining - 1];
    remaining -= 1;
    heapSize = remaining;
    extracted.push(top);
    record('extract', 'extract-swap', `取出堆顶 ${top}，把末尾元素换到堆顶，堆规模缩到 ${remaining}。`);
    siftDown(0);
    record('extracted', 'extract', `堆顶重新下沉完成，当前最大值是 ${a[0]}（已取出 ${n - remaining} 个）。`);
  }
  // 堆排序最后会剩下 1 个元素留在堆里，它是最小值，也要算进取出序列
  if (remaining === 1) extracted.push(a[0]);
  heapSize = n;

  record('done', 'done', `全部取出完成：降序为 ${extracted.join('、')}，共比较 ${comparisons} 次。`);
  return { steps, result: { extracted, comparisons }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}
