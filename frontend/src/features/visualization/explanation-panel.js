function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createExplanationPanel() {
  const caption = el('p', 'bsviz-caption');
  const status = el('p', 'bsviz-status');
  status.setAttribute('role', 'status');
  /* 这一步执行的那行代码：放在解释文字**上面**（用户 2026-11-29：「本步解释处把那一步的代码写在上面」）。
     没有源码行（比如纯文字说明的帧）就整行藏起来，不留一条空壳。 */
  const code = el('pre', 'bsviz-code');
  code.hidden = true;

  const explain = el('div', 'bsviz-explain');
  const explainHead = el('div', 'bsviz-explain-head');
  explainHead.append(el('span', 'bsviz-explain-title', '本步解释'));
  const explainToggle = el('button', 'bsviz-explain-toggle', '收起');
  explainToggle.setAttribute('type', 'button');
  explainToggle.setAttribute('aria-expanded', 'true');
  explainHead.append(explainToggle);
  explain.append(explainHead, code, caption, status);
  explain.dataset.collapsed = 'false';
  explainToggle.addEventListener('click', () => {
    const collapsed = explain.dataset.collapsed === 'true';
    explain.dataset.collapsed = collapsed ? 'false' : 'true';
    explainToggle.textContent = collapsed ? '收起' : '展开';
    explainToggle.setAttribute('aria-expanded', String(collapsed));
  });

  /** 设置"本步代码"：空串/空白就藏起来（不显示空白的代码行） */
  function setCode(text) {
    const value = String(text ?? '');
    code.textContent = value;
    code.hidden = value.trim() === '';
    return value;
  }

  return { explain, caption, status, code, setCode };
}
