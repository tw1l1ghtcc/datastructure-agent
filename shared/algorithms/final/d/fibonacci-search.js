// shared/algorithms/final/d/fibonacci-search.js
// 002 · 斐波那契查找：用斐波那契数切分有序表，探测点按黄金分割比例前移；只做加减、不做乘除。
import { createStepFactory, requireArray, requireSafeInteger } from './util.js';

const SOURCE_VERSION = 'd-fibonacci-c-v1';

const SOURCE_LINES = [
  { lineId: 'function-start', text: 'int fibonacci_search(const long long a[], int n, long long target) {' },
  { lineId: 'build-fib', text: '  int fibM = smallest_fib_at_least(n + 1), fibM1 = fibM - 1, fibM2 = fibM - fibM1;' },
  { lineId: 'init', text: '  int offset = -1;                                  /* 已排除的左侧个数 */' },
  { lineId: 'loop-check', text: '  while (fibM > 1) {' },
  { lineId: 'probe', text: '    int i = min(offset + fibM2, n - 1);' },
  { lineId: 'compare', text: '    if (a[i] == target) return i;' },
  { lineId: 'shrink-left', text: '    else if (a[i] < target) { fibM = fibM1; fibM1 = fibM2; fibM2 = fibM - fibM1; offset = i; }' },
  { lineId: 'shrink-right', text: '    else { fibM = fibM2; fibM1 = fibM1 - fibM2; fibM2 = fibM - fibM1; }' },
  { lineId: 'last-check', text: '  if (fibM1 && offset + 1 < n && a[offset + 1] == target) return offset + 1;' },
  { lineId: 'not-found', text: '  return -1;' },
  { lineId: 'function-end', text: '}' },
];

/** 生成斐波那契查找的执行步骤（数组须非递减有序，允许重复） */
export function generateFibonacciSearchSteps(input) {
  const array = requireArray(input?.array ?? [], 'array');
  const target = requireSafeInteger(input?.target, 'target');
  const { steps, add } = createStepFactory('fibonacci-search', SOURCE_VERSION);

  const n = array.length;
  let comparisons = 0;
  let fibM = 1;
  let fibM1 = 1;
  let fibM2 = 0;
  while (fibM < n + 1) {          // 找到 F(m) >= n+1
    fibM2 = fibM1;
    fibM1 = fibM;
    fibM = fibM1 + fibM2;
  }
  let offset = -1;

  const windowLeft = () => Math.min(n, offset + 1);
  const windowRight = () => Math.min(n - 1, offset + fibM);

  const variables = (probe = null) => ({
    index: probe,
    current: probe === null ? null : array[probe],
    mid: probe,
    left: windowLeft(),
    right: windowRight(),
    comparisons,
    fib: fibM,
    offset,
  });

  add({
    event: 'init', lineId: 'build-fib', array, target,
    variables: variables(),
    description: array.length
      ? `取不小于 ${n + 1} 的斐波那契数 F=${fibM}，用黄金分割位置探测；查找 ${target}。`
      : '空表没有可比较的元素，直接返回未找到。',
  });

  if (n === 0) {
    add({ event: 'not-found', lineId: 'not-found', array, target, done: true, result: -1, variables: variables(), description: '空表，未找到目标值，返回 -1。' });
    return { steps, result: -1, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  while (fibM > 1) {
    const probe = Math.min(offset + fibM2, n - 1);
    comparisons += 1;
    add({
      event: 'probe', lineId: 'probe', array, target, variables: variables(probe),
      description: `按斐波那契切分取探测点：offset=${offset}、F(m)=${fibM}、F(m-2)=${fibM2}，得到下标 ${probe}。`,
    });
    const value = array[probe];
    add({ event: 'compare', lineId: 'compare', array, target, variables: variables(probe), description: `比较 A[${probe}] = ${value} 与目标 ${target}。` });
    if (value === target) {
      add({ event: 'found', lineId: 'compare', array, target, done: true, result: probe, variables: variables(probe), description: `命中：${target} 在下标 ${probe}。` });
      return { steps, result: probe, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
    }
    if (value < target) {
      offset = probe;
      fibM = fibM1;
      fibM1 = fibM2;
      fibM2 = fibM - fibM1;
      add({ event: 'move-left', lineId: 'shrink-left', array, target, variables: variables(probe), description: `A[${probe}] < ${target}，排除左侧，区间右移到 offset=${offset}。` });
    } else {
      fibM = fibM2;
      fibM1 = fibM1 - fibM2;
      fibM2 = fibM - fibM1;
      add({ event: 'move-right', lineId: 'shrink-right', array, target, variables: variables(probe), description: `A[${probe}] > ${target}，区间左移，下一轮 F(m)=${fibM}。` });
    }
  }

  if (fibM1 && offset + 1 < n && array[offset + 1] === target) {
    comparisons += 1;
    add({ event: 'found', lineId: 'last-check', array, target, done: true, result: offset + 1, variables: variables(offset + 1), description: `收尾检查命中：${target} 在下标 ${offset + 1}。` });
    return { steps, result: offset + 1, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  add({ event: 'not-found', lineId: 'not-found', array, target, done: true, result: -1, variables: variables(), description: `斐波那契切分已到尽头，未找到 ${target}，返回 -1。` });
  return { steps, result: -1, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}
