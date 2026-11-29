/**
 * 排序算法清单与标题 —— **唯一来源**（002 收敛散点清单）
 *
 * 为什么要有这个文件：这份清单原来在四处各存一份
 *   app.js（SORT_ALGORITHMS + sortTitles）、visualization/window.js（SORT_ALGORITHMS + sortNames）、
 *   visualization/prototype-array.js（SORT_ALGORITHMS）、workbench/input.js（parseInput 与 validVariables 各一份）。
 * 新增一个排序时漏改任何一处，就会出现"输入被按二分查找校验、要求数组非递减"或者
 * "步骤校验直接失败"这类莫名其妙的报错——鸡尾酒排序与树形选择排序首批接入时就踩了这个坑。
 *
 * 以后新增排序：只在 SORT_ALGORITHMS 加一个 id、在 SORT_TITLES 加一个标题，
 * 再补各自的步骤生成与高亮规则即可。
 */
export const SORT_ALGORITHMS = Object.freeze([
  'bubble-sort',
  'insertion-sort',
  'binary-insertion-sort',
  'shell-sort',
  'selection-sort',
  'quick-sort',
  'heap-sort',
  'merge-sort',
  'cocktail-sort',
  'tournament-sort',
]);

export const SORT_TITLES = Object.freeze({
  'bubble-sort': '冒泡排序',
  'insertion-sort': '直接插入排序',
  'binary-insertion-sort': '折半插入排序',
  'shell-sort': '希尔排序',
  'selection-sort': '简单选择排序',
  'quick-sort': '快速排序',
  'heap-sort': '堆排序',
  'merge-sort': '归并排序',
  'cocktail-sort': '鸡尾酒排序',
  'tournament-sort': '树形选择排序（胜者树）',
});

/** 该算法是否走"数组输入 + 数组视图"的排序管线 */
export function isSortAlgorithm(algorithm) {
  return SORT_ALGORITHMS.includes(algorithm);
}

/** 取排序算法的中文名；未登记时给回退名，不返回 undefined */
export function sortTitle(algorithm, fallback = '排序') {
  return SORT_TITLES[algorithm] ?? fallback;
}
