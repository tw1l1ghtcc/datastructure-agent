/**
 * 鸡尾酒排序（双向冒泡排序）—— A 包「比较排序」新案例（002）
 *
 * 为什么选它：主菜单第八章已有冒泡，但没有"双向冒泡"；它与冒泡同源、比较次数与
 * 移动次数的差别正好能在动画里看出来（对"基本有序但最小值在末尾"的序列只需很少几趟）。
 * 步骤结构与第八章其它比较排序完全一致（array + variables + event + lineId），
 * 所以直接复用项目的数组视图，不需要新渲染器。
 */
const SOURCE_VERSION = 'cocktail-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'void cocktail_sort(long long a[], int n) {' },
  { lineId: 'forward', text: '  int lo = 0, hi = n - 1;' },
  { lineId: 'compare-forward', text: '  for (int i = lo; i < hi; ++i) {' },
  { lineId: 'swap-forward', text: '    if (a[i] > a[i + 1]) swap(a, i, i + 1);' },
  { lineId: 'shrink-right', text: '  --hi;' },
  { lineId: 'backward', text: '  for (int i = hi; i > lo; --i) {' },
  { lineId: 'compare-backward', text: '    if (a[i - 1] > a[i]) swap(a, i - 1, i);' },
  { lineId: 'shrink-left', text: '  ++lo;' },
  { lineId: 'loop', text: '  }' },
  { lineId: 'done', text: '}' },
];

export function generateCocktailSortSteps(input) {
  const array = [...input];
  const n = array.length;
  const steps = [];

  // variables 约定（数组视图据此高亮）：
  //   index        本步比较的两格中【较小的下标】，交换动画也用它
  //   settledLeft  左侧已归位的个数；settledRight 右侧已归位的个数
  //   size         原数组长度（渲染层算"右侧归位边界"要用）
  //   direction    forward / backward，仅用于说明与文案
  const state = {
    index: null, lo: 0, hi: Math.max(0, n - 1), direction: 'forward',
    settledLeft: 0, settledRight: 0, size: n, swaps: 0,
  };

  function record(event, lineId, description) {
    const done = event === 'sorted';
    steps.push({
      schemaVersion: '1.0', algorithm: 'cocktail-sort', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId, array: [...array],
      variables: { ...state }, description, done, result: done ? [...array] : null,
    });
  }

  function finish() {
    return { steps, result: array, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  record('init', 'init', `开始鸡尾酒排序（双向冒泡），共 ${n} 个元素。`);
  if (n <= 1) {
    record('sorted', 'done', '数组为空或只有一个元素，已经有序。');
    return finish();
  }

  let lo = 0;
  let hi = n - 1;
  let pass = 0;

  while (lo < hi) {
    pass += 1;
    let swapped = false;

    state.direction = 'forward';
    state.lo = lo;
    state.hi = hi;
    record('pass', 'forward', `第 ${pass} 趟正向：从下标 ${lo} 向右两两比较到 ${hi}。`);
    for (let i = lo; i < hi; i += 1) {
      state.index = i;
      record('compare', 'compare-forward', `比较 A[${i}] = ${array[i]} 和 A[${i + 1}] = ${array[i + 1]}。`);
      if (array[i] > array[i + 1]) {
        [array[i], array[i + 1]] = [array[i + 1], array[i]];
        state.swaps += 1;
        swapped = true;
        record('swap', 'swap-forward', `A[${i}] > A[${i + 1}]，交换两格（累计交换 ${state.swaps} 次）。`);
      }
    }
    hi -= 1;
    state.settledRight += 1;
    state.hi = hi;
    state.index = null;
    record('pass-end', 'shrink-right', `右端最大值归位，未排序区间收缩为 [${lo}, ${hi}]。`);
    if (!swapped) break;                       // 正向整趟没有交换 → 已经有序

    swapped = false;
    state.direction = 'backward';
    record('pass', 'backward', `第 ${pass} 趟反向：从下标 ${hi} 向左两两比较到 ${lo}。`);
    for (let i = hi; i > lo; i -= 1) {
      state.index = i - 1;
      record('compare', 'compare-backward', `比较 A[${i - 1}] = ${array[i - 1]} 和 A[${i}] = ${array[i]}。`);
      if (array[i - 1] > array[i]) {
        [array[i - 1], array[i]] = [array[i], array[i - 1]];
        state.swaps += 1;
        swapped = true;
        record('swap', 'compare-backward', `A[${i - 1}] > A[${i}]，交换两格（累计交换 ${state.swaps} 次）。`);
      }
    }
    lo += 1;
    state.settledLeft += 1;
    state.lo = lo;
    state.index = null;
    state.direction = 'forward';
    record('pass-end', 'shrink-left', `左端最小值归位，未排序区间收缩为 [${lo}, ${hi}]。`);
    if (!swapped) break;
  }

  state.index = null;
  state.settledLeft = n;
  state.settledRight = 0;
  record('sorted', 'done', `排序完成，共交换 ${state.swaps} 次。`);
  return finish();
}
