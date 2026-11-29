/**
 * 「这个 id 是不是工作台能打开的算法」——**唯一判定**
 *
 * 这份白名单原来写死在 `ui.js` 的 `navigate()` 里，结果新增的排序（鸡尾酒排序、树形选择排序）
 * 不在名单里：选完算法后地址栏的 `#workbench?algorithm=…` 不会带上它们，复制地址/刷新就回到默认算法。
 * 笔记里的深链接也依赖同一套判断，所以收到这里，谁需要谁 import。
 */
import { isSortAlgorithm } from './sort-algorithms.js';
import { gAlgorithm } from './g-algorithms.js';
import { graphAlgorithm } from './graph-algorithms.js';
import { arraySearch } from './array-search.js';
import { dataAlgorithm } from './data-algorithms.js';
import { isPlus, plusCase } from '../visualization/ext/plus-bridge.js';

/** 不属于上面任何一类、但工作台确实支持的内置算法 */
const EXTRA_BUILT_INS = new Set(['binary-search', 'bubble-sort', 'custom-array', 'union-find']);

export function isWorkbenchAlgorithm(algorithm) {
  if (typeof algorithm !== 'string' || !algorithm) return false;
  if (EXTRA_BUILT_INS.has(algorithm)) return true;
  if (isSortAlgorithm(algorithm)) return true;
  if (gAlgorithm(algorithm) || graphAlgorithm(algorithm) || arraySearch(algorithm) || dataAlgorithm(algorithm)) return true;
  // 注意：plusCase 收的是完整 id（plus:<uid>），不是去掉前缀的 uid。
  // 之前 ui.js 传的是 uid，导致示例库算法永远写不进地址栏（复制地址/刷新会掉回默认算法）。
  if (isPlus(algorithm)) return Boolean(plusCase(algorithm));
  return false;
}
