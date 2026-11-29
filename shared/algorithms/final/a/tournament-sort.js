/**
 * 树形选择排序（锦标赛排序 / 胜者树）—— A 包「比较排序」新案例（002）
 *
 * 为什么选它：主菜单第八章有选择排序，但没有"用树把候选者的比较结果留下来"的版本。
 * 胜者树把"选最小"从 n-1 次比较降到 log n 次，是 408 教材里树形选择排序的标准讲法。
 *
 * 与项目的一致性：
 *   · 步骤结构沿用第八章比较排序的契约（array + variables + event + lineId + result），
 *     所以直接复用数组视图，不新增渲染器；
 *   · 结果仍是"原地升序"：每轮把胜者换到已确定位置 pos，再把 pos 从胜者树里移除，
 *     因此 result 与其它排序一样是排好序的数组。
 */
const SOURCE_VERSION = 'tournament-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'int tree[MAXTREE];   /* 每个结点存"叶子下标"，-1 表示空位 */' },
  { lineId: 'build', text: 'void build(long long a[], int n, int size) {' },
  { lineId: 'leaf', text: '  for (int i = 0; i < n; ++i) tree[size + i] = i;' },
  { lineId: 'compare', text: '  for (int i = size - 1; i >= 1; --i) tree[i] = better(a, tree[2*i], tree[2*i+1]);' },
  { lineId: 'build-end', text: '}' },
  { lineId: 'select', text: 'int min = tree[1];                 /* 树根就是当前最小者 */' },
  { lineId: 'swap', text: 'swap(a, pos, min);                 /* 换到已确定位置 */' },
  { lineId: 'replay', text: 'void replay(int leaf) { for (int i = (size + leaf) / 2; i >= 1; i /= 2) tree[i] = better(a, tree[2*i], tree[2*i+1]); }' },
  { lineId: 'mark', text: 'tree[size + pos] = -1;             /* 已确定的叶子移出树 */' },
  { lineId: 'done', text: '}' },
];

export function generateTournamentSortSteps(input) {
  const array = [...input];
  const n = array.length;
  const steps = [];

  let size = 1;
  while (size < n) size *= 2;
  const tree = new Array(2 * size).fill(-1);

  // variables 约定（数组视图据此高亮）：
  //   left/right  本步比较的两个叶子下标（胜者树里的候选者）
  //   pick        本轮选出的最小元素下标
  //   settled     已确定的位置个数（下标 < settled 都已有序）
  //   level       当前在胜者树的第几层（文案用）
  const state = { round: 0, pos: 0, level: null, left: null, right: null, pick: null, settled: 0, compares: 0, size: n };

  function record(event, lineId, description) {
    const done = event === 'sorted';
    steps.push({
      schemaVersion: '1.0', algorithm: 'tournament-sort', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId, array: [...array],
      variables: { ...state }, description, done, result: done ? [...array] : null,
    });
  }

  function finish() {
    return { steps, result: array, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  // 胜者：值小的；相等取左（保证同输入同轨迹）；-1 表示空位
  const better = (left, right) => {
    if (left === -1) return right;
    if (right === -1) return left;
    return array[left] <= array[right] ? left : right;
  };

  record('init', 'init', `开始树形选择排序（胜者树），共 ${n} 个元素。`);
  if (n <= 1) {
    record('sorted', 'done', '数组为空或只有一个元素，已经有序。');
    return finish();
  }

  record('build-start', 'build', `建立胜者树：${n} 个元素占用 ${size} 个叶子位置（不足补空位）。`);
  for (let i = 0; i < n; i += 1) tree[size + i] = i;
  for (let i = size - 1; i >= 1; i -= 1) {
    const left = tree[2 * i];
    const right = tree[2 * i + 1];
    if (left === -1 && right === -1) { tree[i] = -1; continue; }
    state.left = left === -1 ? null : left;
    state.right = right === -1 ? null : right;
    tree[i] = better(left, right);
    state.compares += 1;
    record('compare', 'compare', `胜者树比较 A[${state.left === null ? '空' : state.left}] 与 A[${state.right === null ? '空' : state.right}]，胜者是 A[${tree[i]}]。`);
  }
  state.left = null;
  state.right = null;
  record('build-end', 'build-end', `胜者树建好，树根的 A[${tree[1]}] 就是最小元素。`);

  for (let pos = 0; pos < n; pos += 1) {
    const min = tree[1];
    state.pos = pos;
    state.pick = min;
    state.round = pos + 1;
    record('pick', 'select', `第 ${pos + 1} 轮：树根选出最小元素 A[${min}] = ${array[min]}。`);

    if (min !== pos) {
      [array[pos], array[min]] = [array[min], array[pos]];
      record('swap', 'swap', `把 A[${min}] 换到位置 ${pos}，位置 ${pos} 就此确定。`);
    }
    state.pick = null;

    // 位置 pos 已确定 → 叶子移出树；被换走的那个叶子值变了 → 两条路径都要重放
    tree[size + pos] = -1;
    const replay = leaf => {
      let i = Math.floor((size + leaf) / 2);
      while (i >= 1) {
        const left = tree[2 * i];
        const right = tree[2 * i + 1];
        const before = tree[i];
        tree[i] = better(left, right);
        if (before !== tree[i] && left !== -1 && right !== -1) {
          state.left = left;
          state.right = right;
          state.compares += 1;
          record('replay', 'replay', `沿路径重放：比较 A[${left}] 与 A[${right}]，胜者是 A[${tree[i]}]。`);
        }
        i = Math.floor(i / 2);
      }
    };
    replay(pos);
    if (min !== pos) replay(min);
    state.left = null;
    state.right = null;

    state.settled = pos + 1;
    record('mark', 'mark', `位置 ${pos} 的元素已确定，把该叶子从胜者树中移除。`);
  }

  state.left = null;
  state.right = null;
  record('sorted', 'done', `排序完成，选择过程中共比较 ${state.compares} 次。`);
  return finish();
}
