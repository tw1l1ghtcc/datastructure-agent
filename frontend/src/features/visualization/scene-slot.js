/**
 * 场景取景器里"换主视图"的正确做法：**只换主视图自己那个节点**。
 *
 * 为什么要专门开一个模块（用户 2026-11-30）：
 *   导出的动画（custom-animation-…-ch6-cycle-detect.html）里，非图的数据结构跑到第 40 帧
 *   左右就不见了，往回拖也找不回来。原因不是数据没了，而是**画布被整块清过**：
 *   图状结构是"边一条条写进矩阵、图随之长大"的，图一变化就会重建预览，
 *   而旧实现写的是 `scene.replaceChildren(新图)` —— 把同一场景里排在下面的伴生视图
 *   （矩阵表格 / 数组格子 / 其它链树图摘要）一起从文档里摘掉了。
 *   节点一旦被摘掉，后面每步再往它里面画也画不到屏幕上了，所以"往前走会消失、
 *   往回拖也找不到"，直到重新跑一次（bindRun 重建场景）才恢复。
 *
 * 语义约定：
 *   - 只做 DOM 结构操作，不认识任何算法、不读 step；
 *   - `previous` 必须还是 `scene` 的孩子才就地替换，否则退化成"插到最前面"（主视图应该在最上面）；
 *   - 永远不动同一个场景里的其它孩子（伴生视图、图例、说明等都靠这一条活着）。
 */

/**
 * 用 `next` 替换场景里的 `previous`（主视图），其余子节点原样保留。
 * @param {Element} scene 场景根（`.viewport-scene`）
 * @param {Element|null|undefined} previous 上一次挂上去的主视图节点（可以已经不在场景里）
 * @param {Element} next 这次要挂上去的主视图节点
 * @returns {Element|null} 实际挂上去的节点（`next` 为空时原样返回空）
 */
export function swapSceneChild(scene, previous, next) {
  if (!scene || !next) return next ?? null;
  if (previous && previous !== next && previous.parentNode === scene && typeof previous.replaceWith === 'function') {
    previous.replaceWith(next);
    return next;
  }
  if (next.parentNode === scene) return next;
  /* 没有可替换的旧节点（换了运行 / 场景被别处重建过）：插回最前面，别把伴生视图顶下去 */
  if (scene.firstChild && typeof scene.insertBefore === 'function') scene.insertBefore(next, scene.firstChild);
  else scene.append(next);
  return next;
}
