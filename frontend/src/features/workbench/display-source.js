const commentAnchors = {
  floyd: { 'init-dist': 'init' },
  'topological-sort': { 'calc-degree': 'init-degree', 'push-zero': 'init-queue' },
  'block-search': { 'block-selected': 'inner-loop' }
};

// Match quoted literals before comments so comment markers inside literals stay visible.
const sourceTokens = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[^]*?\*\/|\/\/[^\r\n]*/g;

export function displaySourceLines(run) {
  const lines = run.sourceLines ?? [];
  if (run.algorithm === 'custom-array') return lines;
  // plus 示例的"源码行"其实是每一步的中文说明，不是 C 代码：去掉引号/注释剥离，否则引号里的字会丢
  if (run.plus) return lines.map(line => ({ ...line, text: line.text.trimEnd() }));
  return lines
    .map(line => ({ ...line, text: line.text.replace(sourceTokens, token => token.startsWith('/') ? ' ' : token).trimEnd() }))
    .filter(line => line.text.trim());
}

export function displayLineId(algorithm, lineId) {
  const anchors = Object.hasOwn(commentAnchors, algorithm) ? commentAnchors[algorithm] : null;
  return anchors && Object.hasOwn(anchors, lineId) ? anchors[lineId] : lineId;
}

/**
 * 这一步执行的是哪一行源码 —— 给「本步解释」面板把那行代码显示出来用。
 *
 * 走 displaySourceLines：主菜单/示例库/自定义代码三种 run 的 sourceLines 形状不完全一样
 * （自定义代码是原样 C 代码；plus 示例是中文说明；普通算法会剥注释），这里统一取同一份显示文本，
 * 保证"解释里那行代码"和右边代码面板高亮的是同一行、同一串字。
 * 对不上就返回空串（面板会把那一行藏起来），不猜。
 */
export function codeLineOf(run, step) {
  const lineId = step?.lineId ?? step?.variables?.line ?? null;
  if (lineId === null || lineId === undefined || lineId === '') return '';
  const lines = displaySourceLines(run ?? {});
  const hit = lines.find(line => String(line.lineId) === String(lineId));
  if (hit) return String(hit.text ?? '');
  /* 只有当这些行**根本没带 lineId**时才按位置兜底。带了 lineId 却对不上，
     说明这一行被剥空了（比如纯注释行）或 lineId 是个事件名 —— 那就如实空着，
     绝不能顺移去显示下一行（显示错的代码比不显示更糟）。 */
  if (lines.some(line => line.lineId !== undefined && line.lineId !== null)) return '';
  const index = Number(lineId);
  if (!Number.isInteger(index) || index < 1) return '';
  const byIndex = lines[index - 1];
  return byIndex ? String(byIndex.text ?? '') : '';
}
