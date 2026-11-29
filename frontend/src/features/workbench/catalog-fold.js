/**
 * 课程目录「折叠条」的高度对齐（用户 2026-11-30：**默认卡片要足够高，以最高的那张为目标**）。
 *
 * 折叠条的八张卡是并排的 flex 项：`align-items:stretch` 只能让它们等于"**收起态**里最高的那张"，
 * 可每章的知识单元数不一样（6～13 个），一旦把某一章的列表展开，那张卡就长高 → 整条跟着跳。
 *
 * 这里量一次"全部单元列表都展开时最高那张卡有多高"，把它写成 `min-height` 钉在折叠条上：
 *   · 默认就留足空间 → 展开任何一章都不会把页面往下挤；
 *   · 用 `min-height` 而不是 `height` → 以后某章单元更多时照样撑得开，不会裁内容。
 *
 * 只在课程目录这一页做（量高度要读布局），并且**列完立刻收回去**，
 * 所以用户看不到"一闪而过的全展开"（同一个任务里改完再改回，浏览器只画最后那一帧）。
 */

/**
 * @param {Element|null} grid 折叠条容器（`.catalog-grid`）
 * @returns {{height:number, cards:number, opened:number}} 量到的高度与卡片数
 */
export function equalizeFoldCards(grid) {
  const cards = grid && typeof grid.querySelectorAll === 'function'
    ? [...grid.querySelectorAll('.course-card')]
    : [];
  if (!cards.length) return { height: 0, cards: 0, opened: 0 };

  const reopened = [];
  let tallest = 0;
  let opened = 0;
  try {
    /* 全部展开再量：这样每张卡都是"内容全露出来"的高度，最高的那张就是目标高度 */
    for (const card of cards) {
      const details = typeof card.querySelector === 'function' ? card.querySelector('details') : null;
      if (details && !details.open) {
        details.open = true;
        reopened.push(details);
        opened += 1;
      }
    }
    for (const card of cards) tallest = Math.max(tallest, Number(card.offsetHeight) || 0);
  } finally {
    for (const details of reopened) details.open = false;
  }

  if (tallest > 0) {
    if (grid.style && typeof grid.style.setProperty === 'function') {
      grid.style.setProperty('min-height', tallest + 'px');
    } else if (grid.style) {
      grid.style.minHeight = tallest + 'px';
    }
  }
  return { height: tallest, cards: cards.length, opened };
}
