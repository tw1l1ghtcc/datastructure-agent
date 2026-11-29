/**
 * 2-3 树（多路查找树）—— C 包「多路归并与多路查找树」新案例（002）
 *
 * 为什么选它：主菜单第七章已有 B 树 / B+ 树，但"阶数最小的多路查找树"——每个结点 1 或 2 个关键字、
 * 2 或 3 个孩子——是讲清"分裂与提升"的最小模型，且不在主菜单里。
 *
 * 与项目的一致性：步骤里给出 {root, nodes:[{id, keys, children, leaf}], currentNode, path}，
 * 与 B 树同一套结构描述，因此直接复用统一结构视图里的多关键字矩形节点（multiwayTreeFrame）。
 */

const SOURCE_VERSION = 'two-three-tree-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'Node *root = new_leaf();          /* 2-3 树：结点存 1 或 2 个关键字 */' },
  { lineId: 'insert', text: 'void insert(int key) { root = insert_rec(root, key); }' },
  { lineId: 'leaf-insert', text: '  if (node->leaf) { node->keys[n++] = key; sort(node->keys); }' },
  { lineId: 'split-leaf', text: '  if (node->n == 3) {                        /* 满了：分裂并把中间关键字提升 */' },
  { lineId: 'split', text: '    mid = node->keys[1]; right = new_leaf(node->keys[2]); node->n = 1;' },
  { lineId: 'descend', text: '  else { i = find_child(node, key); promote = insert_rec(node->child[i], key); }' },
  { lineId: 'internal-insert', text: '  if (promote) { insert_key_and_child(node, i, promote); }' },
  { lineId: 'split-internal', text: '  if (node->n == 3) { mid = node->keys[1]; right = split_right(node); }' },
  { lineId: 'grow-root', text: '  if (promote_at_root) { new_root = new_internal(mid, left, right); }' },
  { lineId: 'search', text: 'int search(Node *node, int key) {              /* 每层只比较 1～2 次 */' },
  { lineId: 'done', text: '}' },
];

const isInt = value => Number.isSafeInteger(value);

function validate(input) {
  const { keys, queries = [] } = input ?? {};
  if (!Array.isArray(keys) || keys.length > 64) throw new TypeError('keys 必须是最多 64 个安全整数的数组。');
  if (!keys.every(isInt)) throw new TypeError('keys 里的元素必须都是安全整数。');
  if (!Array.isArray(queries) || queries.length > 32) throw new TypeError('queries 必须是最多 32 个安全整数的数组。');
  if (!queries.every(isInt)) throw new TypeError('queries 里的元素必须都是安全整数。');
  return { keys, queries };
}

export const DEFAULT_INPUT = { keys: [10, 20, 5, 6, 30], queries: [6, 7] };

export function generateTwoThreeTreeSteps(input) {
  const { keys, queries } = validate(input);

  let nextId = 0;
  const makeNode = (leaf) => ({ id: nextId, keys: [], children: [], leaf });
  let root = makeNode(true);
  nextId += 1;

  const steps = [];
  const seenKeys = new Set();

  // 把整棵树拍平成"节点表"（结构视图要的形态与 B 树一致）
  function snapshot() {
    const out = [];
    const walk = node => {
      out.push({ id: node.id, keys: [...node.keys], children: node.children.map(child => child.id), leaf: node.leaf });
      for (const child of node.children) walk(child);
    };
    walk(root);
    return out;
  }

  function record(event, lineId, description, extra = {}) {
    const done = event === 'done';
    steps.push({
      schemaVersion: '1.0', algorithm: 'two-three-tree', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId,
      variables: {
        root: root.id,
        nodes: snapshot(),
        currentNode: extra.currentNode ?? null,
        path: extra.path ?? [],
        key: extra.key ?? null,
        queries: extra.queries ?? [],
        found: extra.found ?? null,
      },
      description, done,
      result: done ? { keys: [...seenKeys].sort((a, b) => a - b), queries: extra.queries ?? [] } : null,
    });
  }

  record('init', 'init', '初始化：2-3 树只有一个空的叶结点。');

  /** 递归插入；返回 { mid, right } 表示"中间关键字要被提升" */
  function insertInto(node, key, path) {
    if (node.leaf) {
      node.keys.push(key);
      node.keys.sort((a, b) => a - b);
      record('leaf-insert', 'leaf-insert', `叶结点 #${node.id} 插入 ${key}，现在有 ${node.keys.length} 个关键字：${node.keys.join('、')}。`, { currentNode: node.id, path: [...path, node.id], key });
      if (node.keys.length <= 2) return null;
      const mid = node.keys[1];
      const right = makeNode(true);
      nextId += 1;
      right.keys = [node.keys[2]];
      node.keys = [node.keys[0]];
      record('split', 'split-leaf', `叶结点 #${node.id} 满了（3 个关键字），分裂：中间关键字 ${mid} 上提，右半关键字 ${right.keys[0]} 放进新叶 #${right.id}。`, { currentNode: node.id, path: [...path, node.id], key });
      return { mid, right };
    }

    let index = 0;
    while (index < node.keys.length && key > node.keys[index]) index += 1;
    record('descend', 'descend', `内部结点 #${node.id}（关键字 ${node.keys.join('、')}）比较 ${key}，下到第 ${index + 1} 个孩子。`, { currentNode: node.id, path: [...path, node.id], key });
    const promoted = insertInto(node.children[index], key, [...path, node.id]);
    if (!promoted) return null;

    node.keys.splice(index, 0, promoted.mid);
    node.children.splice(index + 1, 0, promoted.right);
    record('internal-insert', 'internal-insert', `内部结点 #${node.id} 接收上提的关键字 ${promoted.mid}，现在关键字 ${node.keys.join('、')}，孩子 ${node.children.map(child => '#' + child.id).join('、')}。`, { currentNode: node.id, path: [...path, node.id], key });
    if (node.keys.length <= 2) return null;

    const mid = node.keys[1];
    const right = makeNode(false);
    nextId += 1;
    right.keys = [node.keys[2]];
    right.children = node.children.slice(2);
    node.keys = [node.keys[0]];
    node.children = node.children.slice(0, 2);
    record('split', 'split-internal', `内部结点 #${node.id} 也满了，分裂：中间关键字 ${mid} 继续上提，右半成为新内部结点 #${right.id}。`, { currentNode: node.id, path: [...path, node.id], key });
    return { mid, right };
  }

  for (const key of keys) {
    if (seenKeys.has(key)) {
      record('skip', 'insert', `关键字 ${key} 已存在，跳过（2-3 树里关键字唯一）。`, { key });
      continue;
    }
    seenKeys.add(key);
    const promoted = insertInto(root, key, []);
    if (promoted) {
      const newRoot = makeNode(false);
      nextId += 1;
      newRoot.keys = [promoted.mid];
      newRoot.children = [root, promoted.right];
      root = newRoot;
      record('grow-root', 'grow-root', `根结点分裂后长高一层：新根 #${root.id} 只有关键字 ${promoted.mid}，两个孩子 #${root.children[0].id}、#${root.children[1].id}。`, { currentNode: root.id, path: [root.id], key });
    } else {
      record('inserted', 'insert', `关键字 ${key} 插入完成，树高不变。`, { key });
    }
  }

  // 查找：每层比较 1～2 次
  const found = [];
  for (const target of queries) {
    let node = root;
    const path = [];
    for (;;) {
      path.push(node.id);
      record('search-node', 'search', `查询 ${target}：在结点 #${node.id}（关键字 ${node.keys.join('、') || '空'}）比较。`, { currentNode: node.id, path: [...path], key: target });
      if (node.keys.includes(target)) {
        found.push({ key: target, found: true, node: node.id });
        record('search-hit', 'search', `查询 ${target}：在结点 #${node.id} 命中。`, { currentNode: node.id, path: [...path], key: target, found: true });
        break;
      }
      if (node.leaf) {
        found.push({ key: target, found: false, node: node.id });
        record('search-miss', 'search', `查询 ${target}：到达叶结点 #${node.id} 仍未命中，说明树里没有它。`, { currentNode: node.id, path: [...path], key: target, found: false });
        break;
      }
      let index = 0;
      while (index < node.keys.length && target > node.keys[index]) index += 1;
      node = node.children[index];
    }
  }

  record('done', 'done', `结束：树里共 ${seenKeys.size} 个关键字，树高 ${height(root)}。`, { queries: found });
  return { steps, result: { keys: [...seenKeys].sort((a, b) => a - b), queries: found }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}

function height(node) {
  let level = 1;
  let cursor = node;
  while (!cursor.leaf) { cursor = cursor.children[0]; level += 1; }
  return level;
}
