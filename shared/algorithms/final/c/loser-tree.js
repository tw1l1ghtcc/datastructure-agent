/**
 * 败者树（k 路归并的选择树）—— C 包「多路归并与多路查找树」新案例（002）
 *
 * 为什么选它：第八章已有"多路平衡归并"（讲怎么归并），但没讲"k 个有序段里每轮如何只花
 * log k 次比较挑出最小值"。败者树正是外部排序里解决这件事的标准结构，也是 408 常考点。
 *
 * 约定（易错点写清楚）：
 *   · 叶子是 k 个有序段（选手），内部结点只保存这一场的败者；
 *   · 某结点的胜者由"败者是哪个孩子"反推：左孩子胜者 L、右孩子胜者 R，
 *     若 loserAt[node] === L，则胜者是 R，反之亦然；
 *   · 每输出一个元素，只沿胜者那条路径 recompute，比较次数 = log2(k)，不必重建整棵树。
 *
 * 步骤变量给整棵树的形状（供统一结构视图画多路树）：id 用 N<slot> / L<run>，
 * 与 B 树同一套 {id, keys, children, leaf} 描述，所以复用多关键字矩形节点。
 */

const SOURCE_VERSION = 'loser-tree-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'int loserAt[MAXNODE];   /* 内部结点只记这场比较的败者 */' },
  { lineId: 'build', text: 'for (int s = k - 1; s >= 0; --s) adjust(s);   /* 自底向上建树 */' },
  { lineId: 'adjust', text: 'void adjust(int run) {' },
  { lineId: 'compare', text: '  for (int node = (size + run) / 2; node >= 1; node /= 2)' },
  { lineId: 'recompute', text: '    loserAt[node] = loser(winnerOf(2*node), winnerOf(2*node+1));' },
  { lineId: 'select', text: 'int w = winnerOf(1);        /* 根结点的胜者就是当前最小值所在段 */' },
  { lineId: 'output', text: 'output[n++] = runs[w][pos[w]++];' },
  { lineId: 'replay', text: 'adjust(w);                  /* 只重放胜者那条路径 */' },
  { lineId: 'done', text: '}' },
];

const isInt = value => Number.isSafeInteger(value);

function validate(input) {
  const { runs } = input ?? {};
  if (!Array.isArray(runs) || runs.length < 2 || runs.length > 16) throw new TypeError('runs 必须是 2 到 16 个有序段。');
  let total = 0;
  for (const run of runs) {
    if (!Array.isArray(run)) throw new TypeError('每个段必须是安全整数数组。');
    if (!run.every(isInt)) throw new TypeError('段里的元素必须都是安全整数。');
    for (let i = 1; i < run.length; i += 1) if (run[i] < run[i - 1]) throw new TypeError('每个段内部必须非递减有序。');
    total += run.length;
  }
  if (total > 128) throw new TypeError('所有段合计最多 128 个元素。');
  return { runs };
}

export const DEFAULT_INPUT = { runs: [[2, 5, 9], [1, 6, 8], [3, 4, 7]] };

export function generateLoserTreeSteps(input) {
  const { runs } = validate(input);
  const k = runs.length;
  let size = 1;
  while (size < k) size *= 2;

  const pos = new Array(k).fill(0);
  const loserAt = new Array(size).fill(-1);
  const output = [];
  const steps = [];
  let comparisons = 0;

  const keyOf = run => (run < 0 || run >= k || pos[run] >= runs[run].length ? Infinity : runs[run][pos[run]]);
  const better = (a, b) => (keyOf(a) < keyOf(b) ? a : keyOf(b) < keyOf(a) ? b : (a <= b ? a : b));
  const playerText = run => (run < 0 || run >= k ? '空位' : '第 ' + (run + 1) + ' 段');
  const valueText = run => (keyOf(run) === Infinity ? '无穷' : String(keyOf(run)));

  const winnerOf = node => {
    if (node >= size) {
      const run = node - size;
      return run < k ? run : -1;
    }
    const left = winnerOf(2 * node);
    const right = winnerOf(2 * node + 1);
    if (left === -1) return right;
    if (right === -1) return left;
    return loserAt[node] === left ? right : left;
  };

  const recompute = node => {
    const left = winnerOf(2 * node);
    const right = winnerOf(2 * node + 1);
    if (left === -1 || right === -1) { loserAt[node] = -1; return; }
    const winner = better(left, right);
    loserAt[node] = winner === left ? right : left;
    comparisons += 1;
  };

  const adjust = run => {
    let node = Math.floor((size + run) / 2);
    while (node >= 1) {
      recompute(node);
      node = Math.floor(node / 2);
    }
  };

  function treeShape() {
    const nodes = [];
    for (let slot = 1; slot < size; slot += 1) {
      const loser = loserAt[slot];
      const children = [];
      for (const child of [2 * slot, 2 * slot + 1]) {
        if (child < size) children.push('N' + child);
        else if (child - size < k) children.push('L' + (child - size));
      }
      nodes.push({
        id: 'N' + slot,
        // 还没有败者时给空数组：空节点怎么显示由视图统一决定（结构视图统一渲染成 ∅），
        // 生成器不自己造"空"字，避免同一项目里出现两种空表示。
        keys: loser === -1 ? [] : [valueText(loser)],
        children,
        leaf: false,
        tag: loser === -1 ? null : '败者 段' + (loser + 1),
      });
    }
    for (let run = 0; run < k; run += 1) {
      nodes.push({ id: 'L' + run, keys: [valueText(run)], children: [], leaf: true, tag: '段' + (run + 1) });
    }
    return nodes;
  }

  function record(event, lineId, description, extra = {}) {
    const done = event === 'done';
    steps.push({
      schemaVersion: '1.0', algorithm: 'loser-tree', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId,
      variables: {
        root: 'N1',
        nodes: treeShape(),
        currentNode: extra.currentNode ?? null,
        path: extra.path ?? [],
        round: extra.round ?? null,
        winner: winnerOf(1),
        winnerValue: valueText(winnerOf(1)),
        output: [...output],
        positions: Object.fromEntries(runs.map((_, run) => [String(run), pos[run]])),
        comparisons,
      },
      description, done,
      result: done ? { output: [...output], comparisons } : null,
    });
  }

  record('init', 'init', `初始化败者树：${k} 个有序段、共 ${runs.reduce((sum, run) => sum + run.length, 0)} 个元素，叶子补齐到 ${size} 个。`);

  for (let run = k - 1; run >= 0; run -= 1) adjust(run);
  record('build', 'build', `自底向上建树完成：胜者是${playerText(winnerOf(1))}，当前最小值为 ${valueText(winnerOf(1))}。`, { currentNode: 'N1', path: ['N1'] });

  let round = 0;
  while (winnerOf(1) !== -1 && keyOf(winnerOf(1)) !== Infinity) {
    round += 1;
    const winner = winnerOf(1);
    const value = runs[winner][pos[winner]];
    output.push(value);
    pos[winner] += 1;
    record('select', 'select', `第 ${round} 轮：胜者是${playerText(winner)}，输出最小值 ${value}（该段读取指针移到 ${pos[winner]}）。`, { round, currentNode: 'N1', path: ['N1'] });
    adjust(winner);
    record('replay', 'replay', `只重放${playerText(winner)}这条路径，新胜者是${playerText(winnerOf(1))}（当前最小 ${valueText(winnerOf(1))}）。累计比较 ${comparisons} 次。`, { round, currentNode: 'N1', path: ['N1'] });
  }

  // 每轮只需 log2(size) 次比较；线性扫描每轮要 k-1 次。k 小的时候两者相当（k=3 都是 2 次），
  // 建树还有一次性成本，所以这里只说事实，不夸大成"总是更少"。
  const perRound = Math.ceil(Math.log2(size));
  record('done', 'done', `归并完成：输出 ${output.length} 个元素，共比较 ${comparisons} 次。每轮沿一条路径约 ${perRound} 次比较，线性扫描每轮要 ${k - 1} 次——k 越大差距越明显。`);
  return { steps, result: { output: [...output], comparisons }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}