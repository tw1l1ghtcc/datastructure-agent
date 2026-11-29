const configs = {
  'optimal-merge-tree': { title: '最佳归并树', field: 'weights', label: '各段长度／权重', example: '2, 3, 7',
    help: '最多 64 个非负安全整数，逗号分隔。留空表示没有待归并段。', fields: [['candidates','候选节点'],['selected','本次选中'],['parent','新节点'],['cost','累计代价']] },
  'multiway-merge': { title: '多路平衡归并', field: 'runs', label: '输入有序段（一行一段）', example: '1, 4\n2, 3\n0, 5', param: 'k', paramLabel: '归并路数 k', min: 2, max: 32, default: 2,
    help: '每段非递减有序，最多 32 段、合计 128 个安全整数。空行表示空段。', fields: [['pass','当前趟数'],['groupStart','本批首段'],['positions','读取位置'],['output','本批输出']] },
  'replacement-selection': { title: '置换选择', field: 'array', label: '原始数组', example: '4, 5, 1, 2, 6', param: 'capacity', paramLabel: '缓冲容量', min: 1, max: 64, default: 2,
    help: '最多 128 个安全整数，逗号分隔。输入可以无序、重复或留空。', fields: [['readIndex','下一读取下标'],['active','活动区'],['frozen','冻结区'],['currentRun','当前输出段']] },
  'b-tree': { title: 'B 树', field: 'keys', label: '按顺序插入的键', example: '10, 20, 5, 6', param: 't', paramLabel: '最小度数 t', min: 2, max: 8, default: 2, tree: true,
    help: '最多 64 个安全整数，重复键忽略。t=2 时每节点最多 3 个键。', fields: [['phase','阶段'],['key','当前键'],['currentNode','当前节点 ID'],['path','访问路径']] },
  'b-plus-tree': { title: 'B+ 树', field: 'keys', label: '按顺序插入的键', example: '10, 20, 30, 40, 50, 60, 70', tree: true,
    help: '最多 64 个安全整数，重复键忽略。内部节点最多 3 个孩子，叶节点最多 2 个键。', fields: [['phase','阶段'],['key','当前键'],['currentNode','当前节点 ID'],['path','访问路径']] },
  // 002 示例库 C 包新案例（onlyExample：只挂在「示例库 · 多路归并与多路查找树」章节）
  'two-three-tree': { title: '2-3 树', field: 'keys', label: '按顺序插入的键', example: '10, 20, 5, 6, 30', tree: true, onlyExample: true,
    help: '最多 64 个安全整数，重复键忽略。每个结点 1 或 2 个关键字，满了就分裂并把中间关键字上提。', fields: [['key','当前键'],['currentNode','当前节点 ID'],['path','访问路径'],['queries','查询结果']] },
  'binary-heap': { title: '二叉堆（完全二叉树）', field: 'array', label: '初始数组', example: '3, 1, 6, 5, 2, 9', onlyExample: true,
    help: '最多 24 个安全整数，逗号分隔。按完全二叉树的下标关系看：下标 i 的孩子是 2i+1 与 2i+2。', fields: [['heapSize','堆规模'],['comparisons','比较次数'],['currentNode','当前结点下标'],['array','当前数组']] },
  'loser-tree': { title: '败者树（多路归并）', field: 'runs', label: '输入有序段（一行一段）', example: '2, 5, 9\n1, 6, 8\n3, 4, 7', onlyExample: true,
    help: '2～16 个有序段，每段内部非递减，合计最多 128 个安全整数。每轮只沿胜者那条路径比较，比较次数约为 log2(k)。', fields: [['round','轮次'],['winnerValue','当前最小值'],['positions','各段读取位置'],['output','已归并输出']] },
};
export function cAlgorithm(id) { return Object.hasOwn(configs,id) ? configs[id] : null; }
export const cAlgorithmIds = Object.keys(configs);
export function stateText(value) {
  if (value === null || value === undefined) return '—';
  if (Array.isArray(value)) return value.length ? value.map(item => Array.isArray(item) ? '[' + stateText(item) + ']' : stateText(item)).join('、') : '空';
  if (typeof value === 'object') {
    if (Object.hasOwn(value,'value')) return value.value + '（原下标 ' + value.index + '）';
    return JSON.stringify(value);
  }
  return String(value);
}
