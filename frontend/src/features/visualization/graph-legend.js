/**
 * 自定义代码图视图的**图例（颜色说明）**。
 *
 * 为什么要有它（用户 2026-11-30："为什么节点的颜色表示的意义，说明确 —— 现在好多情况都是
 * 节点从始至终都是绿色的"）：图视图的顶点有几种底色，但页面上从来没写过哪个颜色是什么意思，
 * 而"绿"又是累积的（游标到过就一直绿），跑到后面整张图一片绿，看不出本步在哪儿。
 * 于是这里按**画面里这一步真出现的标志**列图例（没有的标志不列，和 treeviz 图例同一套原则），
 * 并把"累积"这件事写在字面上，不让人以为绿 = 算法认为已访问。
 *
 * 语义（全部来自运行期事实，不看算法）：
 *   白底         游标还没到过的顶点
 *   绿底         游标到过的顶点（**累计**，不等于算法里的 visited/color 标记）
 *   橙底         本步的顶点：游标停在这儿，或本步改了这个顶点的值
 *   橙圈         本步改了这个顶点的值（顶点下方小字变了）
 *   橙粗箭头     本步走过或写出的那条边
 *   顶点下方小字  程序自己维护的"每顶点一个值"的数组（color[u] / dist[u]…）的当前值
 *
 * 图例条目只描述画面，不认识任何算法；没有的内容绝不列。
 */

/** 图例项：`[类名, 文案]`，顺序＝从"最本步"到"最背景" */
export function graphLegendItems({ vertexCount = 0, visited = [], current, changed, edge, badgeName = '' } = {}) {
  const items = [];
  const marks = new Set([...visited, current, changed].filter((item) => item !== undefined && item !== null && item !== ''));
  const total = Number.isFinite(Number(vertexCount)) ? Number(vertexCount) : 0;
  const plain = Math.max(0, total - marks.size);
  if (current !== undefined && current !== null && current !== '') {
    items.push(['is-current', '橙＝本步的顶点：游标停在 ' + current]);
  }
  if (changed !== undefined && changed !== null && changed !== '') {
    items.push(['is-changed', '橙圈＝本步改了顶点 ' + changed + ' 的值']);
  }
  if (Array.isArray(edge) && edge.length === 2 && edge[0] !== undefined) {
    items.push(['is-edge', '橙粗箭头＝本步走过或写出的边 ' + edge[0] + ' → ' + edge[1]]);
  }
  if (visited.length) {
    items.push(['is-visited', '绿＝游标到过 ' + visited.length + ' 个顶点（累计，不等于算法记的访问标记）']);
  }
  if (plain > 0) items.push(['is-plain', '白＝游标还没到过（' + plain + ' 个）']);
  if (badgeName) items.push(['is-badge', '顶点下方小字＝' + badgeName + '[u] 的当前值']);
  return items;
}

const el = (doc, tag, className, text) => {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * 创建图图例。
 * @returns {{element: HTMLElement, showStep: (input: object) => number, destroy: () => void}}
 */
export function createGraphLegend({ doc = globalThis.document } = {}) {
  const root = el(doc, 'div', 'bsviz-graph-legend');
  root.hidden = true;
  root.setAttribute?.('aria-label', '颜色说明');

  function showStep(input = {}) {
    const items = graphLegendItems(input);
    root.replaceChildren(...items.map(([kind, text]) => el(doc, 'span', 'bsviz-graph-legend-item ' + kind, text)));
    root.hidden = items.length === 0;
    return items.length;
  }

  return { element: root, showStep, destroy: () => root.remove() };
}
