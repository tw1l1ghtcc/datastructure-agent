// shared/algorithms/final/d/interpolation-search.js
// 002 · 插值查找：按"目标值在区间里的位置比例"直接估算探测点，适合分布均匀的有序表。
import { createStepFactory, requireArray, requireSafeInteger } from './util.js';

const SOURCE_VERSION = 'd-interpolation-c-v1';

const SOURCE_LINES = [
  { lineId: 'function-start', text: 'int interpolation_search(const long long a[], int n, long long target) {' },
  { lineId: 'init', text: '  int low = 0, high = n - 1;' },
  { lineId: 'loop-check', text: '  while (low <= high && target >= a[low] && target <= a[high]) {' },
  { lineId: 'same-value', text: '    if (a[low] == a[high]) return a[low] == target ? low : -1;   /* 防止除以 0 */' },
  { lineId: 'estimate', text: '    int mid = low + (target - a[low]) * (high - low) / (a[high] - a[low]);' },
  { lineId: 'compare', text: '    if (a[mid] == target) return mid;' },
  { lineId: 'move-left', text: '    else if (a[mid] < target) low = mid + 1;' },
  { lineId: 'move-right', text: '    else high = mid - 1;' },
  { lineId: 'not-found', text: '  return -1;' },
  { lineId: 'function-end', text: '}' },
];

/**
 * 生成插值查找的执行步骤。
 * @param {{ array: number[], target: number }} input 数组须非递减有序（允许重复）
 */
export function generateInterpolationSearchSteps(input) {
  const array = requireArray(input?.array ?? [], 'array');
  const target = requireSafeInteger(input?.target, 'target');
  const { steps, add } = createStepFactory('interpolation-search', SOURCE_VERSION);

  let low = 0;
  let high = array.length - 1;
  let comparisons = 0;

  const variables = (probe = null) => ({
    index: probe,
    current: probe === null ? null : array[probe],
    mid: probe,
    left: low,
    right: high,
    comparisons,
  });

  add({
    event: 'init', lineId: 'init', array, target,
    variables: variables(),
    description: array.length
      ? `在 ${array.length} 个有序元素里查 ${target}；插值查找按数值比例估算探测位置，而不是取中点。`
      : '空表没有可比较的元素，直接返回未找到。',
  });

  if (array.length === 0) {
    add({ event: 'not-found', lineId: 'not-found', array, target, done: true, result: -1, variables: variables(), description: '空表，未找到目标值，返回 -1。' });
    return { steps, result: -1, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  while (low <= high && target >= array[low] && target <= array[high]) {
    if (array[low] === array[high]) {
      comparisons += 1;
      add({
        event: 'probe', lineId: 'same-value', array, target, variables: variables(low),
        description: `区间两端值都为 ${array[low]}，先判定是否相等（避免除以 0）：比较 A[${low}] = ${array[low]} 与 ${target}。`,
      });
      if (array[low] === target) {
        add({ event: 'found', lineId: 'compare', array, target, done: true, result: low, variables: variables(low), description: `命中：${target} 在下标 ${low}。` });
        return { steps, result: low, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
      }
      break;
    }

    const span = array[high] - array[low];
    const estimated = low + Math.floor(((target - array[low]) * (high - low)) / span);
    const mid = Math.min(high, Math.max(low, estimated));   // 估算值兜到区间内，防止越界
    comparisons += 1;
    add({
      event: 'probe', lineId: 'estimate', array, target, variables: variables(mid),
      description: `按比例估算探测点：low=${low}、high=${high}，A[low]=${array[low]}、A[high]=${array[high]}，算出下标 ${mid}。`,
    });
    const value = array[mid];
    add({
      event: 'compare', lineId: 'compare', array, target, variables: variables(mid),
      description: `比较 A[${mid}] = ${value} 与目标 ${target}。`,
    });
    if (value === target) {
      add({ event: 'found', lineId: 'compare', array, target, done: true, result: mid, variables: variables(mid), description: `命中：${target} 在下标 ${mid}。` });
      return { steps, result: mid, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
    }
    if (value < target) {
      low = mid + 1;
      add({ event: 'move-left', lineId: 'move-left', array, target, variables: variables(mid), description: `A[${mid}] < ${target}，左边界移到 ${low}。` });
    } else {
      high = mid - 1;
      add({ event: 'move-right', lineId: 'move-right', array, target, variables: variables(mid), description: `A[${mid}] > ${target}，右边界移到 ${high}。` });
    }
  }

  add({ event: 'not-found', lineId: 'not-found', array, target, done: true, result: -1, variables: variables(), description: `区间已空（low=${low}，high=${high}），未找到 ${target}，返回 -1。` });
  return { steps, result: -1, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}
