/**
 * 自定义代码的**链表视图**：把引擎折叠出来的 style 3 层，交给 plus 的
 * `link-2d` 渲染器画（TLinkForm 那套：矩形结点 + 直角折线箭头 + 头指针标记 + 指针药丸）。
 *
 * 为什么不再用 treeviz（用户 2026-11-30 的截图）：自定义代码里的链表被画成"圆圈结点 +
 * `next` 边标签 + 一串地址数字"，看不出是个链，也分不清树与链表。主界面/示例库里的链表
 * 一直是 plus 的矩形链（一屏多张卡：head / p / tmp 各一条链），这里改成同一套画法，
 * 于是"树 → treeviz 圆圈""链表 → link 矩形"这两件事在界面上分得清清楚楚。
 *
 * 只做**数据形状转换**，不重画：结点值、链序、头指针、指针药丸全部来自引擎给的层，
 * 这一层不认识任何算法。
 */

import { createStage } from '../../../vendor/plus/app/svg-stage.js';
import { linkLayer } from '../../../vendor/plus/vendor/engine/model.js';

/** 沿 links 从 head 走出显示顺序；有环就停（link-2d 也会自己防环，这里先给个稳定顺序） */
export function chainOrderOf(data = {}) {
  const nodes = Array.isArray(data.nodes) ? data.nodes : [];
  const byId = new Map(nodes.map((node) => [String(node.id), node]));
  const nextOf = new Map((data.links ?? []).map((link) => [String(link.from), String(link.to)]));
  const order = [];
  const seen = new Set();
  let cur = data.head == null ? (nodes[0] ? String(nodes[0].id) : null) : String(data.head);
  while (cur && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    order.push(cur);
    cur = nextOf.get(cur) ?? null;
  }
  /* 没被 head 串起来的结点也留着（画在链尾），别让它们凭空消失 */
  for (const node of nodes) if (!seen.has(String(node.id))) { seen.add(String(node.id)); order.push(String(node.id)); }
  return order;
}

/** 我们的 style 3 层 → plus 的 linkLayer（只搬事实） */
export function toLinkLayer(layer = {}) {
  const data = layer.data || {};
  const roles = layer.roles || {};
  const nodes = (Array.isArray(data.nodes) ? data.nodes : []).map((node) => {
    const value = node.value ?? node.label ?? '';
    return {
      id: String(node.id),
      /* link-2d 画的是 value；地址（addr）只用于我们自己核对，不画进框里 */
      value: String(value),
    };
  });
  const ids = new Set(nodes.map((node) => node.id));
  const links = (Array.isArray(data.links) ? data.links : [])
    .map((link) => ({ from: String(link.from), to: String(link.to) }))
    .filter((link) => ids.has(link.from) && ids.has(link.to));
  /* 指针药丸：link-2d 认 `roles.pointers[].node`（结点 id）；没有 node 的（数组游标那种）不搬 */
  const pointers = (Array.isArray(roles.pointers) ? roles.pointers : [])
    .filter((pointer) => pointer && pointer.node != null && ids.has(String(pointer.node)))
    .map((pointer) => ({ id: String(pointer.id ?? pointer.label ?? 'p'), label: String(pointer.label ?? pointer.id ?? 'p'), node: String(pointer.node) }));
  const focus = (Array.isArray(roles.focus1) ? roles.focus1 : []).map(String).filter((id) => ids.has(id));
  return linkLayer({
    id: layer.id || 'list:custom',
    title: layer.title || data.name || '链',
    name: String(data.name ?? layer.title ?? ''),
    nodes,
    links,
    head: data.head == null ? (nodes[0] ? nodes[0].id : null) : String(data.head),
    order: chainOrderOf({ nodes, links, head: data.head }),
    roles: {
      pointers,
      ...(focus.length ? { focus1: focus } : {}),
      ...(Array.isArray(roles.changed) && roles.changed.length ? { focus2: roles.changed.map(String).filter((id) => ids.has(id)) } : {}),
      ...(Array.isArray(roles.allocated) && roles.allocated.length ? { added: roles.allocated.map(String).filter((id) => ids.has(id)) } : {}),
    },
  });
}

/** 一步里的所有链表层（一个指针一条链 → 一张卡，与主界面/示例库一致） */
export function listLayersOf(step, { limit = 4 } = {}) {
  const layers = (step && Array.isArray(step.layers) ? step.layers : []).filter((layer) => layer && layer.style === 3);
  const mapped = layers.map(toLinkLayer).filter((layer) => layer.data.nodes.length);
  /* 结点多的链优先（`head` 比一个悬空指针更能说明问题），卡数量封顶免得一屏全是碎片卡 */
  mapped.sort((a, b) => b.data.nodes.length - a.data.nodes.length);
  return mapped.slice(0, Math.max(1, limit));
}

/**
 * 创建链表视图。接口与 `createStructureView` 对齐，window.js 直接当"主视图"用。
 * @param {Element} host 挂载点（.viewport-scene）
 */
export function createCustomListView(host) {
  const doc = (host && host.ownerDocument) || globalThis.document;
  const root = doc.createElement('div');
  root.className = 'plus-viz custom-list-view';
  const stage = createStage(root);
  if (host) host.append(root);
  let current = null;
  return {
    element: root,
    setRun() { /* 层是每步现算的，不需要预置 run */ },
    showStep(step) {
      current = step || null;
      const layers = listLayersOf(step);
      if (!layers.length) { stage.render([], { animate: false }); return 0; }
      stage.render(layers, { animate: true });
      return layers.length;
    },
    getStep: () => current,
    playEnterAnimation() { if (current) this.showStep(current); },
    destroy() { root.remove(); },
  };
}
