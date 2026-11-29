/* 第 5 章 5.3.1 · 祖先路径与最近公共祖先
 * 与笔记「祖先路径与最近公共祖先」同一做法：先各自从根拉一条路径，再从根开始比到第一个分叉。
 * 改写：路径里存的是数组下标（树用数组存，-1 表示空位），不是结点地址 —— 这样每一步看得见路径。 */
#include <stdio.h>

enum { N = 7 };

int LeftOf(int i, int tree[], int n) {
    int k = 2 * i + 1;
    if (k >= n || tree[k] < 0) {
        return -1;
    }
    return k;
}

int RightOf(int i, int tree[], int n) {
    int k = 2 * i + 2;
    if (k >= n || tree[k] < 0) {
        return -1;
    }
    return k;
}

// path 从根起记录下标，调用前 *length=0；返回是否找到 target。
int FindPath(int tree[], int n, int index, int target, int path[], int *length) {
    int child = -1;
    if (index < 0 || tree[index] < 0) {
        return 0;
    }
    path[*length] = index;
    *length = *length + 1;
    if (tree[index] == target) {
        return 1;
    }
    child = LeftOf(index, tree, n);
    if (FindPath(tree, n, child, target, path, length)) {
        return 1;
    }
    child = RightOf(index, tree, n);
    if (FindPath(tree, n, child, target, path, length)) {
        return 1;
    }
    *length = *length - 1;      // 这一支没找到：把本结点从路径里退掉
    return 0;
}

int LowestCommon(int tree[], int n, int x, int y) {
    int pathX[N];
    int pathY[N];
    int lenX = 0;
    int lenY = 0;
    int i = 0;
    int common = -1;
    if (!FindPath(tree, n, 0, x, pathX, &lenX)) {
        return -1;
    }
    if (!FindPath(tree, n, 0, y, pathY, &lenY)) {
        return -1;
    }
    while (i < lenX && i < lenY && pathX[i] == pathY[i]) {
        common = pathX[i];
        i = i + 1;
    }
    return common;
}

int main(void) {
    int tree[N] = {1, 2, 3, 4, 5, 6, 7};
    int pathX[N];
    int pathY[N];
    int lenX = 0;
    int lenY = 0;
    int common = 0;

    FindPath(tree, N, 0, 5, pathX, &lenX);
    FindPath(tree, N, 0, 7, pathY, &lenY);
    printf("到 5 的路径长度 %d，到 7 的路径长度 %d\n", lenX, lenY);

    common = LowestCommon(tree, N, 5, 7);
    printf("5 与 7 的最近公共祖先是下标 %d，值 %d\n", common, tree[common]);

    common = LowestCommon(tree, N, 4, 5);
    printf("4 与 5 的最近公共祖先是下标 %d，值 %d\n", common, tree[common]);

    common = LowestCommon(tree, N, 1, 6);
    printf("1 与 6 的最近公共祖先是下标 %d，值 %d\n", common, tree[common]);
    return 0;
}
