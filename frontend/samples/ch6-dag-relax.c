/* 第 6 章 6.4.4 · DAG 上的最短 / 最长路径松弛
 * 与笔记「DAG的最短或最长路径松弛」一致：先按拓扑序拿到次序，再沿着每条边做一次松弛；
 * 只支持 DAG（有环就没有拓扑序）。改写：邻接矩阵存权（0 表示无边），
 * 入度、拓扑序、dist 都用整数数组，便于逐步看值怎么变。
 *
 * // @ds graph: edge
 *   上一行是**结构标注**：这是纯数值下标的邻接矩阵（没有顶点名数组）。
 *   声明之后引擎按矩阵折出带权有向图（顶点 0~4，格子里的值就是边权），走主界面同一个图视图。 */
#include <stdio.h>

enum { MAXV = 5 };

int TopoOrder(int edge[MAXV][MAXV], int order[]) {
    int indegree[MAXV];
    int queue[MAXV];
    int head = 0;
    int tail = 0;
    int u = 0;
    int v = 0;
    int count = 0;
    for (u = 0; u < MAXV; ++u) {
        indegree[u] = 0;
    }
    for (u = 0; u < MAXV; ++u) {
        for (v = 0; v < MAXV; ++v) {
            if (edge[u][v] != 0) {
                indegree[v] = indegree[v] + 1;
            }
        }
    }
    for (u = 0; u < MAXV; ++u) {
        if (indegree[u] == 0) {
            queue[tail] = u;
            tail = tail + 1;
        }
    }
    while (head < tail) {
        u = queue[head];
        head = head + 1;
        order[count] = u;
        count = count + 1;
        for (v = 0; v < MAXV; ++v) {
            if (edge[u][v] == 0) {
                continue;
            }
            indegree[v] = indegree[v] - 1;
            if (indegree[v] == 0) {
                queue[tail] = v;
                tail = tail + 1;
            }
        }
    }
    return count;                 // 排出来的个数不足就是有环
}

// longest=0 求最短，1 求最长；只支持 DAG。
int DagRelax(int edge[MAXV][MAXV], int source, int longest, int dist[]) {
    int order[MAXV];
    int count = 0;
    int k = 0;
    int u = 0;
    int v = 0;
    int w = 0;
    int candidate = 0;
    count = TopoOrder(edge, order);
    if (count < MAXV) {
        return 0;
    }
    for (v = 0; v < MAXV; ++v) {
        if (longest) {
            dist[v] = -1;         // 最长路：先给一个"不可达"的小值
        } else {
            dist[v] = 9999;       // 最短路：先给一个足够大的值
        }
    }
    dist[source] = 0;
    for (k = 0; k < count; ++k) {
        u = order[k];
        if (dist[u] == 9999 || dist[u] == -1) {
            continue;
        }
        for (v = 0; v < MAXV; ++v) {
            w = edge[u][v];
            if (w == 0) {
                continue;
            }
            if (longest) {
                candidate = dist[u] + w;
                if (candidate > dist[v]) {
                    dist[v] = candidate;
                }
            } else {
                candidate = dist[u] + w;
                if (candidate < dist[v]) {
                    dist[v] = candidate;
                }
            }
        }
    }
    return 1;
}

int main(void) {
    int edge[MAXV][MAXV];
    int dist[MAXV];
    int order[MAXV];
    int count = 0;
    int i = 0;
    int j = 0;

    for (i = 0; i < MAXV; ++i) {
        for (j = 0; j < MAXV; ++j) {
            edge[i][j] = 0;
        }
    }
    edge[0][1] = 3;               // A → B (3)
    edge[0][2] = 2;               // A → C (2)
    edge[1][3] = 4;               // B → D (4)
    edge[2][3] = 7;               // C → D (7)
    edge[3][4] = 1;               // D → E (1)

    count = TopoOrder(edge, order);
    printf("拓扑序里的顶点个数 %d\n", count);

    DagRelax(edge, 0, 1, dist);
    printf("从 A 出发的最长路：%d %d %d %d %d\n", dist[0], dist[1], dist[2], dist[3], dist[4]);

    DagRelax(edge, 0, 0, dist);
    printf("从 A 出发的最短路：%d %d %d %d %d\n", dist[0], dist[1], dist[2], dist[3], dist[4]);
    return 0;
}
