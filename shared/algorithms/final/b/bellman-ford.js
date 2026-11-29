import { validateGraphInput } from './validate-util.js';

/**
 * Bellman-Ford 最短路径 —— B 包「图算法与并查集」新案例（002）
 *
 * 为什么选它：主菜单第六章有 Dijkstra（要求非负权），但"允许负权、并能检测负权回路"的
 * Bellman-Ford 没有。它正好补上"为什么负权不能用 Dijkstra"这个 408 常考点。
 *
 * 与项目的一致性：与第六章其它图算法同样的步骤契约（variables 带 currentNode/currentEdge/
 * visited 等），因此直接复用项目现有的图视图，不需要新渲染器。
 */
const SOURCE_VERSION = 'bellman-ford-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'void bellman_ford(int n, Edge edges[], int m, int start) {' },
  { lineId: 'set-dist', text: '  for (int i = 0; i < n; i++) { dist[i] = INF; prev[i] = -1; }' },
  { lineId: 'start-dist', text: '  dist[start] = 0;' },
  { lineId: 'round', text: '  for (int round = 1; round < n; round++) {' },
  { lineId: 'loop-edge', text: '    int changed = 0;' },
  { lineId: 'relax', text: '    for (int i = 0; i < m; i++) {' },
  { lineId: 'check-relax', text: '      if (dist[u] + w < dist[v]) {' },
  { lineId: 'update-dist', text: '        dist[v] = dist[u] + w; prev[v] = u; changed = 1;' },
  { lineId: 'round-end', text: '    }' },
  { lineId: 'early-stop', text: '    if (!changed) break;          /* 本轮没有更新，提前结束 */' },
  { lineId: 'check-cycle', text: '  for (each edge) if (dist[u] + w < dist[v]) return NEGATIVE_CYCLE;' },
  { lineId: 'done', text: '}' },
];

const INF = '∞';

export function generateBellmanFordSteps(input) {
  const validEdges = validateGraphInput(input, 'Bellman-Ford', true);
  const { nodes, start, directed } = input;
  const n = nodes.length;

  // 无向图把每条边展开成两个方向；有向图保持原样（负权只对"按方向"的边有意义）
  const edges = directed
    ? validEdges.map(({ u, v, w }) => ({ u, v, w }))
    : validEdges.flatMap(({ u, v, w }) => [{ u, v, w }, { u: v, v: u, w }]);

  const dist = new Map(nodes.map(node => [node, Infinity]));
  const previous = new Map(nodes.map(node => [node, null]));
  const steps = [];

  function distView() {
    const out = Object.create(null);
    for (const node of nodes) out[node] = dist.get(node) === Infinity ? INF : dist.get(node);
    return out;
  }
  function previousView() {
    const out = Object.create(null);
    for (const node of nodes) out[node] = previous.get(node);
    return out;
  }

  function record(event, lineId, description, extra = {}) {
    const done = event === 'end' || event === 'negative-cycle';
    const reached = nodes.filter(node => dist.get(node) !== Infinity);
    steps.push({
      schemaVersion: '1.0', algorithm: 'bellman-ford', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId,
      variables: {
        round: extra.round ?? null,
        currentEdge: extra.currentEdge ?? null,
        updated: extra.updated ?? false,
        dist: distView(),
        previous: previousView(),
        visited: reached,                    // 图视图用它把"已求得距离"的顶点标绿
        currentNode: extra.currentEdge ? extra.currentEdge[0] : null,
        negativeCycle: extra.negativeCycle ?? false,
      },
      description, done,
      result: done ? { dist: distView(), previous: previousView(), negativeCycle: Boolean(extra.negativeCycle) } : null,
    });
  }

  record('init', 'init', `初始化 Bellman-Ford：所有顶点距离为 ${INF}，共 ${nodes.length} 个顶点、${edges.length} 条有向边。`);
  dist.set(start, 0);
  record('start-dist', 'start-dist', `起点 ${start} 的距离设为 0。`);

  for (let round = 1; round <= n - 1; round += 1) {
    let changed = false;
    record('round-start', 'round', `第 ${round} 轮松弛（最多 ${n - 1} 轮）。`, { round });
    for (const { u, v, w } of edges) {
      const du = dist.get(u);
      if (du === Infinity) continue;                     // 起点的距离还没算出来，这条边暂时松不动
      const candidate = du + w;
      record('compare', 'check-relax', `检查边 ${u} → ${v}（权重 ${w}）：dist[${u}] + ${w} = ${candidate}，dist[${v}] = ${dist.get(v) === Infinity ? INF : dist.get(v)}。`, { round, currentEdge: [u, v, w] });
      if (candidate < dist.get(v)) {
        dist.set(v, candidate);
        previous.set(v, u);
        changed = true;
        record('update', 'update-dist', `松弛成功：dist[${v}] 更新为 ${candidate}，前驱设为 ${u}。`, { round, currentEdge: [u, v, w], updated: true });
      }
    }
    record('round-end', 'round-end', changed ? `第 ${round} 轮结束，本轮有更新。` : `第 ${round} 轮结束，本轮没有更新。`, { round });
    if (!changed) {
      record('early-stop', 'early-stop', '本轮没有任何松弛，后面的轮次不可能再更新，提前结束。', { round });
      break;
    }
  }

  // 第 n 轮还能松弛 ⇒ 存在负权回路
  const offender = edges.find(({ u, v, w }) => dist.get(u) !== Infinity && dist.get(u) + w < dist.get(v));
  if (offender) {
    const { u, v, w } = offender;
    record('negative-cycle', 'check-cycle', `第 ${n} 轮仍能松弛边 ${u} → ${v}（${w}），说明存在负权回路，最短路径无定义。`, { round: n, currentEdge: [u, v, w], negativeCycle: true });
    return { steps, result: { dist: distView(), previous: previousView(), negativeCycle: true }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
  }

  record('end', 'done', `全部轮次结束，共 ${nodes.length} 个顶点求得最短距离。`);
  return { steps, result: { dist: distView(), previous: previousView(), negativeCycle: false }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}
