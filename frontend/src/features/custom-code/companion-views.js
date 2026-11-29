/**
 * 自定义代码的**伴生视图**：主视图（树/图/链表）之外，这一步还观测到别的数据结构时，
 * 把它们一起画出来 —— 数组格子、矩阵表格、其它链/树/图的摘要。
 *
 * 为什么要独立成模块：主视图一次只能画一个结构（选中"结点最多/上一次那层"那一个），
 * 其余层就无声消失了。用户 2026-11-30 的要求是"动态过程中出现的其他数据形式也要显示"，
 * 而且**不能只对某个样例特判** —— 所以这里只看层的类型（style），不认识任何算法：
 *   style 1/5/6/7 → 一维数组 / 顺序栈（横排格子，未写过的格子显示 `?`）
 *   style 2       → 矩阵（≤6×6 的小表格，本步聚焦的格子高亮）
 *   style 3/9/10  → 其它链/树/图（紧凑摘要：几个结点、标签序列）
 *
 * 只读 step.layers，不缓存算法状态；每步整块重建，所以回看历史步就是真实快照。
 */

const ARRAY_STYLES = new Set([1, 5, 6, 7]);
const STRUCTURE_STYLES = new Set([3, 9, 10]);
const MAX_ARRAY_CARDS = 2;
const MAX_STRUCTURE_CARDS = 2;
const MAX_CELLS = 12;
const MAX_TABLE = 6;

const el = (doc, tag, className, text) => {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** 一维数组 / 顺序栈：横排格子，聚焦格加亮 */
function arrayCard(doc, layer) {
  const card = el(doc, 'section', 'cc-companion-card');
  card.dataset.kind = 'array';
  card.dataset.layer = String(layer.title ?? '');
  const cells = Array.isArray(layer.data?.cells) ? layer.data.cells : null;
  const rawLabels = cells ? cells.map((cell) => String(cell?.label ?? cell?.value ?? '')) : (layer.data?.labels ?? []).map(String);
  /* 没写过的格子显示 `?`：`known` 由折叠层按"声明/写入记录"给出（未初始化内存里的乱值不算数据） */
  const known = layer.data?.known;
  const labels = rawLabels.map((label, index) => (Array.isArray(known) && known[index] === false ? '?' : label));
  const focus = layer.roles?.focus1?.[0];
  const head = el(doc, 'header', 'cc-companion-head');
  head.append(el(doc, 'b', '', String(layer.title ?? '数组')),
    el(doc, 'span', 'cc-companion-meta', labels.length + ' 格' + (focus === undefined ? '' : ' · 本步聚焦 #' + focus)));
  card.append(head);
  const row = el(doc, 'div', 'cc-cells');
  const shown = labels.slice(0, MAX_CELLS);
  shown.forEach((label, index) => {
    const cell = el(doc, 'span', 'cc-cell' + (index === focus ? ' is-focus' : '') + (label === '?' ? ' is-unknown' : ''), label);
    cell.dataset.index = String(index);
    row.append(cell);
  });
  if (labels.length > shown.length) row.append(el(doc, 'span', 'cc-cell cc-more', '…+' + (labels.length - shown.length)));
  card.append(row);
  return card;
}

/** 矩阵：小表格，聚焦格高亮 */
function matrixCard(doc, layer) {
  const values = layer.data?.values ?? [];
  const rows = Math.min(values.length, MAX_TABLE);
  const cols = Math.min(values[0]?.length ?? 0, MAX_TABLE);
  if (!rows || !cols) return null;
  const focus = String(layer.roles?.focus1?.[0] ?? '');
  const card = el(doc, 'section', 'cc-companion-card');
  card.dataset.kind = 'matrix';
  card.dataset.layer = String(layer.title ?? '');
  const head = el(doc, 'header', 'cc-companion-head');
  head.append(el(doc, 'b', '', String(layer.title ?? '矩阵')),
    el(doc, 'span', 'cc-companion-meta', (layer.data?.rows ?? rows) + '×' + (layer.data?.cols ?? cols) + ' 矩阵'));
  card.append(head);
  const table = el(doc, 'table', 'cc-matrix');
  for (let r = 0; r < rows; r += 1) {
    const tr = el(doc, 'tr', '');
    for (let c = 0; c < cols; c += 1) {
      const value = values[r]?.[c];
      const td = el(doc, 'td', 'cc-matrix-cell' + (focus === r + ',' + c ? ' is-focus' : ''), value === undefined ? '·' : String(value));
      td.dataset.cell = r + ',' + c;
      tr.append(td);
    }
    table.append(tr);
  }
  card.append(table);
  return card;
}

/** 其它链/树/图：紧凑摘要（不重复画一遍，避免一个窗口里三张图互相抢眼） */
function structureCard(doc, layer) {
  const nodes = layer.data?.nodes ?? [];
  if (!nodes.length) return null;
  const card = el(doc, 'section', 'cc-companion-card');
  card.dataset.kind = 'structure';
  card.dataset.layer = String(layer.title ?? '');
  const head = el(doc, 'header', 'cc-companion-head');
  const kind = layer.style === 3 ? '链' : layer.style === 9 ? '树' : '图';
  head.append(el(doc, 'b', '', String(layer.title ?? kind)),
    el(doc, 'span', 'cc-companion-meta', nodes.length + ' 个结点 · ' + kind));
  card.append(head);
  const labels = nodes.slice(0, MAX_CELLS).map((node) => String(node.label ?? node.value ?? node.id));
  const line = el(doc, 'p', 'cc-companion-line', labels.join(layer.style === 3 ? ' → ' : ' '));
  card.append(line);
  const cursor = layer.roles?.cursor?.node;
  if (cursor !== undefined && cursor !== null) {
    const index = nodes.findIndex((node) => String(node.id) === String(cursor));
    if (index >= 0) card.append(el(doc, 'p', 'cc-companion-line', '当前节点：' + labels[index]));
  }
  return card;
}

/**
 * 创建伴生面板。
 * @returns {{element: HTMLElement, showStep: (step: object, primaryId?: string|null) => void}}
 */
export function createCompanionPanel({ doc = globalThis.document } = {}) {
  const root = el(doc, 'div', 'cc-companion');
  root.hidden = true;

  function showStep(step, primaryId = null) {
    const layers = (step?.layers ?? []).filter((layer) => layer && layer.id !== primaryId);
    const cards = [];
    for (const layer of layers.filter((layer) => ARRAY_STYLES.has(layer.style)).slice(0, MAX_ARRAY_CARDS)) {
      const card = arrayCard(doc, layer);
      if (card) cards.push(card);
    }
    const matrix = layers.find((layer) => layer.style === 2);
    if (matrix) {
      const card = matrixCard(doc, matrix);
      if (card) cards.push(card);
    }
    for (const layer of layers.filter((layer) => STRUCTURE_STYLES.has(layer.style)).slice(0, MAX_STRUCTURE_CARDS)) {
      const card = structureCard(doc, layer);
      if (card) cards.push(card);
    }
    root.replaceChildren(...cards);
    root.hidden = cards.length === 0;
    return cards.length;
  }

  return { element: root, showStep, destroy: () => root.remove() };
}
