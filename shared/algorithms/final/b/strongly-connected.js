import { validateGraphInput } from './validate-util.js';

/**
 * 强连通分量（Kosaraju 两遍 DFS）—— B 包「图算法与并查集」新案例（002）
 *
 * 为什么选它：主菜单第六章覆盖了遍历、最小生成树、最短路径、拓扑排序，但没有
 * "把有向图拆成强连通分量"这一类。Kosaraju 正好用两遍 DFS 把第六章的 DFS 讲深一层。
 *
 * 与项目的一致性：沿用第六章图算法的步骤契约（currentNode / visited / 栈 / 结果序列），
 * 直接复用项目现有图视图。
 */
const SOURCE_VERSION = 'scc-kosaraju-c-v1';
const SOURCE_LINES = [
  { lineId: 'init', text: 'void kosaraju(int n, Graph g, Graph gt) {' },
  { lineId: 'pass1', text: '  for (int v = 0; v < n; ++v) if (!seen[v]) dfs1(v);   /* 第一遍：按完成顺序记录 */' },
  { lineId: 'dfs1-enter', text: '    seen[v] = 1;' },
  { lineId: 'dfs1-go', text: '    for (each edge v -> w) if (!seen[w]) dfs1(w);' },
  { lineId: 'dfs1-leave', text: '    order[--top] = v;                                  /* 退出时入栈 */' },
  { lineId: 'pass2', text: '  for (int i = 0; i < n; ++i) if (!assigned[order[i]]) { dfs2(order[i], ++cid); }' },
  { lineId: 'dfs2-enter', text: '    assigned[v] = cid;' },
  { lineId: 'dfs2-go', text: '    for (each edge v -> w in 转置图) if (!assigned[w]) dfs2(w, cid);' },
  { lineId: 'done', text: '}' },
];

export function generateStronglyConnectedSteps(input) {
  const validEdges = validateGraphInput(input, '强连通分量', false);
  const { nodes } = input;
  const n = nodes.length;

  // 邻接表（原图）与转置图
  const adjacency = new Map(nodes.map(node => [node, []]));
  const transpose = new Map(nodes.map(node => [node, []]));
  for (const { u, v } of validEdges) {
    adjacency.get(u).push(v);
    transpose.get(v).push(u);
  }

  const seen = new Set();
  const order = [];              // 第一遍的完成顺序（先完成在后）
  const callStack = [];          // 当前递归栈（栈底到栈顶）
  const steps = [];

  function record(event, lineId, description, extra = {}) {
    const done = event === 'end';
    steps.push({
      schemaVersion: '1.0', algorithm: 'strongly-connected', stepIndex: steps.length,
      sourceVersion: SOURCE_VERSION, event, lineId,
      variables: {
        phase: extra.phase ?? 'dfs1',
        currentNode: extra.currentNode ?? null,
        currentEdge: extra.currentEdge ?? null,
        stack: [...callStack],
        finishOrder: [...order],
        components: (extra.components ?? []).map(component => [...component]),
        visited: [...seen],              // 图视图把"已访问"的顶点标绿
      },
      description, done,
      result: done ? { components: (extra.components ?? []).map(component => [...component]), finishOrder: [...order] } : null,
    });
  }

  record('init', 'init', `开始 Kosaraju：先对原图做一遍 DFS 求完成顺序，再在转置图上按完成顺序收集分量。共 ${nodes.length} 个顶点。`);

  // ---- 第一遍：原图 DFS，记录完成顺序 ----
  const visit1 = (startNode) => {
    const stack = [{ node: startNode, next: 0 }];
    seen.add(startNode);
    callStack.push(startNode);
    record('enter', 'dfs1-enter', `第一遍：进入顶点 ${startNode}。`, { phase: 'dfs1', currentNode: startNode });
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const neighbours = adjacency.get(frame.node);
      if (frame.next < neighbours.length) {
        const next = neighbours[frame.next];
        frame.next += 1;
        if (seen.has(next)) continue;
        seen.add(next);
        callStack.push(next);
        stack.push({ node: next, next: 0 });
        record('enter', 'dfs1-enter', `第一遍：沿 ${frame.node} → ${next} 进入顶点 ${next}。`, { phase: 'dfs1', currentNode: next, currentEdge: [frame.node, next] });
      } else {
        stack.pop();
        callStack.pop();
        order.push(frame.node);
        record('leave', 'dfs1-leave', `第一遍：顶点 ${frame.node} 的邻接点都访问完，记入完成顺序（当前顺序：${order.join('、')}）。`, { phase: 'dfs1', currentNode: stack.length ? stack[stack.length - 1].node : null });
      }
    }
  };

  for (const node of nodes) if (!seen.has(node)) visit1(node);

  record('pass1-done', 'pass1', `第一遍结束，完成顺序（按出栈先后）：${order.join('、')}。接下来在转置图上按"最后完成的最先出发"收集分量。`, { phase: 'transpose' });

  // ---- 第二遍：转置图 DFS，按完成顺序的逆序 ----
  const assigned = new Set();
  const components = [];
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const root = order[index];
    if (assigned.has(root)) continue;
    const component = [];
    const stack = [root];
    assigned.add(root);
    callStack.length = 0;
    callStack.push(root);
    record('component-start', 'pass2', `第二遍：从 ${root} 出发，在转置图上收集一个强连通分量。`, { phase: 'dfs2', currentNode: root, components });
    while (stack.length) {
      const node = stack.pop();
      component.push(node);
      record('assign', 'dfs2-enter', `把顶点 ${node} 归入当前分量（${component.join('、')}）。`, { phase: 'dfs2', currentNode: node, components });
      for (const next of transpose.get(node)) {
        if (assigned.has(next)) continue;
        assigned.add(next);
        stack.push(next);
        record('enter', 'dfs2-go', `转置图上 ${node} → ${next}，顶点 ${next} 属于同一分量。`, { phase: 'dfs2', currentNode: next, currentEdge: [node, next], components });
      }
    }
    components.push(component);
    record('component-end', 'pass2', `第 ${components.length} 个强连通分量：{${component.join('、')}}。`, { phase: 'dfs2', components });
  }

  const description = components.length
    ? `共找到 ${components.length} 个强连通分量：${components.map(component => '{' + component.join('、') + '}').join(' ')}。`
    : '图里没有顶点。';
  record('end', 'done', description, { phase: 'done', components });
  return { steps, result: { components: components.map(component => [...component]), finishOrder: [...order] }, sourceVersion: SOURCE_VERSION, sourceLines: SOURCE_LINES };
}
