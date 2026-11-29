import { normalizeTree, SOURCE_VERSION as TREE_SOURCE_VERSION } from './binary-tree-util.js';

/**
 * 二叉树镜像（交换左右子树）—— G 包「二叉树与树的应用」新案例（002）
 *
 * 为什么选它：主菜单第五章有遍历、重建、线索化、森林转换，但没有"翻转 / 镜像"这一类
 * 结构性操作。它的观感也最好：每交换一次，孩子位置真的左右对调——正好吃到统一结构视图的
 * "同 id 节点位置补间"，节点是滑过去的而不是瞬移。
 *
 * 与项目的一致性：
 *   · 输入与第五章其它树算法相同（{root, nodes}），走 g 包管线；
 *   · 步骤变量沿用 {root, nodes, stack, currentNode, childNode, order}，
 *     因此直接复用 binaryTraversalFrame 适配器与统一结构视图，不新增渲染器。
 */
const SOURCE_VERSION = `${TREE_SOURCE_VERSION.split('-c')[0]}-mirror-c-v1`;

const SOURCE_LINES = [
  { lineId: 'helper', text: 'void mirror(BST *tree, int node) {' },
  { lineId: 'enter', text: '  int left = tree->nodes[node].left;' },
  { lineId: 'right', text: '  int right = tree->nodes[node].right;' },
  { lineId: 'swap', text: '  tree->nodes[node].left = right;   /* 交换左右孩子 */' },
  { lineId: 'swap-back', text: '  tree->nodes[node].right = left;' },
  { lineId: 'left-check', text: '  if (left >= 0) {' },
  { lineId: 'traverse-left', text: '    mirror(tree, left);           /* 交换前记录的左孩子 */' },
  { lineId: 'resume-left', text: '  }' },
  { lineId: 'right-check', text: '  if (right >= 0) {' },
  { lineId: 'traverse-right', text: '    mirror(tree, right);' },
  { lineId: 'resume-right', text: '  }' },
  { lineId: 'return', text: '  return;' },
  { lineId: 'done', text: '}' },
];

/**
 * 生成二叉树镜像的执行步骤：进入结点 → 交换左右孩子 → 递归两棵子树。
 * @param {{root: string|null, nodes: Array<{id: string, left: string|null, right: string|null}>}} input
 */
export function generateBinaryTreeMirrorSteps(input) {
  // normalizeTree 只做校验（孩子存在、可达、无环），这里自己维护一份可变副本
  const valid = normalizeTree(input);
  const nodes = new Map();
  for (const node of valid.values()) nodes.set(node.id, { id: node.id, left: node.left, right: node.right });

  const steps = [];
  const stack = [];
  const order = [];               // 被处理（交换过）的结点顺序

  function record(event, lineId, description, { currentNode = null, childNode = null } = {}) {
    const done = event === 'done';
    steps.push({
      schemaVersion: '1.0', algorithm: 'binary-tree-mirror', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId, description, done,
      variables: {
        root: input.root,
        nodes: Array.from(nodes.values(), node => ({ ...node })),
        stack: stack.map(id => ({ id, level: stack.indexOf(id) + 1, phase: 'mirror' })),
        currentNode,
        childNode,
        // 镜像没有"访问顺序"，角标会误导，所以 order 留空；改用一个"已交换结点数"计数
        order: [],
        swapped: order.length,
      },
      result: done ? Array.from(nodes.values(), node => ({ ...node })) : null,
    });
  }

  record('init', 'helper', '从根开始，逐个结点交换左右孩子；交换后仍对原子树继续镜像。');

  function mirror(id, level) {
    if (id === null || id === undefined || !nodes.has(id)) return;
    const node = nodes.get(id);
    stack.push(id);
    record('visit', 'enter', `进入节点 ${id}（第 ${level} 层），记下它的左孩子 ${node.left ?? '空'}、右孩子 ${node.right ?? '空'}。`, { currentNode: id });

    const left = node.left;
    const right = node.right;
    node.left = right;
    node.right = left;
    order.push(id);
    record('swap', 'swap', `交换节点 ${id} 的左右孩子：现在左孩子是 ${node.left ?? '空'}、右孩子是 ${node.right ?? '空'}。`, { currentNode: id });

    if (left !== null) {
      record('descend', 'traverse-left', `继续镜像原来的左子树（根 ${left}）。`, { currentNode: id, childNode: left });
      mirror(left, level + 1);
      record('resume', 'resume-left', `原来的左子树处理完，回到节点 ${id}。`, { currentNode: id, childNode: left });
    }
    if (right !== null) {
      record('descend', 'traverse-right', `继续镜像原来的右子树（根 ${right}）。`, { currentNode: id, childNode: right });
      mirror(right, level + 1);
      record('resume', 'resume-right', `原来的右子树处理完，回到节点 ${id}。`, { currentNode: id, childNode: right });
    }

    stack.pop();
    record('return', 'return', `节点 ${id} 处理完成，返回上一层。`, { currentNode: stack.at(-1) ?? null });
  }

  if (input.root !== null) mirror(input.root, 1);
  record('done', 'done', order.length ? `镜像完成，共交换 ${order.length} 个节点的左右孩子。` : '空树，没有需要交换的节点。');

  return { steps, result: Array.from(nodes.values(), node => ({ ...node })), sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}

export const DEFAULT_INPUT = {
  root: 'A',
  nodes: [
    { id: 'A', left: 'B', right: 'C' },
    { id: 'B', left: 'D', right: null },
    { id: 'C', left: null, right: null },
    { id: 'D', left: null, right: null },
  ],
};
