/* 第 6 章 6.2.1 · 邻接矩阵：初始化、边操作、顶点增删与度计算
 * 与笔记「邻接矩阵的初始化与边操作」「矩阵顶点新增、改值与删除」一致：
 * 二维数组存边，0 表示无边、1 表示有边；无向图一条边要写两个对称位置，有向图只写一个；
 * 顶点数组的实际个数由 count 记账，删顶点时把最后一行一列搬过来再缩 count。
 * 改写：笔记的 MGraph 里 vex[] 与 edge[][] 是数组成员，这里展开成
 * 一个字符数组 vex 与一个二维数组 edge（带数组成员的结构体 dump 不了）。 */
#include <stdio.h>

enum { MAXV = 6 };

void InitMatrix(int edge[MAXV][MAXV]) {
    int i = 0;
    int j = 0;
    for (i = 0; i < MAXV; ++i) {
        for (j = 0; j < MAXV; ++j) {
            edge[i][j] = 0;
        }
    }
}

int AddEdge(int edge[MAXV][MAXV], int i, int j) {
    if (i < 0 || i >= MAXV || j < 0 || j >= MAXV || i == j) {
        return 0;
    }
    edge[i][j] = 1;
    edge[j][i] = 1;      // 无向图：一条边两个位置
    return 1;
}

int RemoveEdge(int edge[MAXV][MAXV], int i, int j) {
    if (i < 0 || i >= MAXV || j < 0 || j >= MAXV) {
        return 0;
    }
    edge[i][j] = 0;
    edge[j][i] = 0;
    return 1;
}

int HasEdge(int edge[MAXV][MAXV], int i, int j) {
    if (i < 0 || i >= MAXV || j < 0 || j >= MAXV) {
        return 0;
    }
    return edge[i][j];
}

// 无向图：度 = 这一行里非零的个数。
int Degree(int edge[MAXV][MAXV], int i) {
    int j = 0;
    int count = 0;
    if (i < 0 || i >= MAXV) {
        return 0;
    }
    for (j = 0; j < MAXV; ++j) {
        if (edge[i][j] != 0) {
            count = count + 1;
        }
    }
    return count;
}

// 新增顶点：放在 count 位置，与已有顶点的边由调用方继续 AddEdge。
int AddVertex(char vex[], int *count, char value) {
    if (*count >= MAXV) {
        return 0;
    }
    vex[*count] = value;
    *count = *count + 1;
    return 1;
}

// 删除顶点 i：把最后一行一列搬到 i，再缩 count（顺序被打乱，但 O(n) 完成）。
int DeleteVertex(char vex[], int edge[MAXV][MAXV], int *count, int i) {
    int k = 0;
    int last = 0;
    if (i < 0 || i >= *count) {
        return 0;
    }
    last = *count - 1;
    for (k = 0; k <= last; ++k) {
        edge[i][k] = edge[last][k];
        edge[k][i] = edge[k][last];
    }
    edge[i][i] = 0;
    vex[i] = vex[last];
    vex[last] = 0;
    *count = *count - 1;
    return 1;
}

int main(void) {
    char vex[MAXV];
    int edge[MAXV][MAXV];
    int count = 0;
    int sum = 0;
    int i = 0;
    int j = 0;

    InitMatrix(edge);
    AddVertex(vex, &count, 'A');
    AddVertex(vex, &count, 'B');
    AddVertex(vex, &count, 'C');
    AddVertex(vex, &count, 'D');
    AddVertex(vex, &count, 'E');

    AddEdge(edge, 0, 1);
    AddEdge(edge, 0, 2);
    AddEdge(edge, 1, 3);
    AddEdge(edge, 2, 4);
    AddEdge(edge, 3, 4);

    printf("顶点数 %d，%c 的度 %d，%c 的度 %d\n", count, vex[0], Degree(edge, 0), vex[3], Degree(edge, 3));
    printf("A、E 之间有边？%d\n", HasEdge(edge, 0, 4));

    RemoveEdge(edge, 3, 4);
    printf("删掉 D-E 之后：D 的度 %d，E 的度 %d\n", Degree(edge, 3), Degree(edge, 4));

    AddVertex(vex, &count, 'F');
    AddEdge(edge, 4, 5);
    printf("加上 F 并接 E-F 之后：顶点数 %d，F 的度 %d\n", count, Degree(edge, 5));

    DeleteVertex(vex, edge, &count, 1);
    printf("删掉下标 1 之后：顶点数 %d，最后的顶点变成 %c\n", count, vex[count - 1]);

    for (i = 0; i < count; ++i) {
        for (j = 0; j < count; ++j) {
            if (edge[i][j] != 0) {
                sum = sum + 1;
            }
        }
    }
    printf("剩下的连通位置共 %d 个，边数 %d\n", sum, sum / 2);
    return 0;
}
