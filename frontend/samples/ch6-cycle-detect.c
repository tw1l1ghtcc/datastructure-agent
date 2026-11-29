/* 第 6 章 6.3.3 · DFS 判环（有向图的三色标记）
 * 与笔记「DFS判环中的有向与无向区别」一致：三色标记——0 没访问过、1 在当前递归栈上、2 已完成；
 * DFS 里遇到颜色为 1 的邻居，说明有一条回到栈上的边，就是回路。
 * 改写：图的存储用邻接矩阵（edge[][]），颜色用一维数组；有向图不跳"来时的边"，
 * 无向图才需要跳过父结点（本例只演示有向图）。
 *
 * // @ds graph: edge
 *   上一行是**结构标注**：这是纯数值下标的邻接矩阵（没有顶点名数组）。
 *   声明之后引擎按矩阵折出图（顶点 0~3，非零格 = 一条有向边），走主界面同一个图视图；
 *   不声明就只当矩阵显示。 */
#include <stdio.h>

enum { MAXV = 4 };

int CycleVisit(int edge[MAXV][MAXV], int color[], int u) {
    int v = 0;
    color[u] = 1;                 // 进栈：标灰
    for (v = 0; v < MAXV; ++v) {
        if (edge[u][v] == 0) {
            continue;
        }
        if (color[v] == 1) {
            return 1;             // 回到了栈上的结点 → 有环
        }
        if (color[v] == 0 && CycleVisit(edge, color, v)) {
            return 1;
        }
    }
    color[u] = 2;                 // 出栈：标黑
    return 0;
}

int HasCycle(int edge[MAXV][MAXV]) {
    int color[MAXV] = {0, 0, 0, 0};
    int u = 0;
    for (u = 0; u < MAXV; ++u) {
        if (color[u] == 0) {
            if (CycleVisit(edge, color, u)) {
                return 1;
            }
        }
    }
    return 0;
}

int main(void) {
    int edge[MAXV][MAXV];
    int vertex = 0;
    int target = 0;

    for (vertex = 0; vertex < MAXV; ++vertex) {
        for (target = 0; target < MAXV; ++target) {
            edge[vertex][target] = 0;
        }
    }
    edge[0][1] = 1;               // A → B
    edge[0][2] = 1;               // A → C
    edge[1][3] = 1;               // B → D
    edge[2][3] = 1;               // C → D

    printf("这张有向图有环？%d\n", HasCycle(edge));

    edge[3][0] = 1;               // D → A：把链首尾接上
    printf("补上 D→A 之后有环？%d\n", HasCycle(edge));
    return 0;
}
