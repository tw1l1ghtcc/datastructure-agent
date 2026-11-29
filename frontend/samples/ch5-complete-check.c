/* 第 5 章 5.3.1 · 完全二叉树的层序判定
 * 与笔记「完全二叉树的层序判定函数」同一思路：层序入队，遇到第一个空孩子之后，
 * 只要还出现"有孩子的结点"，就不是完全二叉树。
 * 改写：树用数组存（下标 i 的孩子是 2i+1 / 2i+2，-1 表示空位），队列换成整数数组，
 * 这样每一步都能看见队列与"是否已经见过空位"的标志。 */
#include <stdio.h>

enum { N = 8 };

int LeftOf(int i, int tree[], int n) {
    int k = 2 * i + 1;
    if (k >= n) {
        return -1;
    }
    return k;
}

int RightOf(int i, int tree[], int n) {
    int k = 2 * i + 2;
    if (k >= n) {
        return -1;
    }
    return k;
}

int IsComplete(int tree[], int n) {
    int queue[N];
    int head = 0;
    int tail = 0;
    int emptySeen = 0;
    int index = 0;
    int child = -1;
    queue[0] = 0;
    tail = 1;
    while (head < tail) {
        index = queue[head];
        head = head + 1;
        if (tree[index] < 0) {
            emptySeen = 1;
        } else {
            if (emptySeen) {
                return 0;          // 见过空位后又冒出真结点 → 不连续
            }
            child = LeftOf(index, tree, n);
            if (child >= 0) {
                queue[tail] = child;
                tail = tail + 1;
            }
            child = RightOf(index, tree, n);
            if (child >= 0) {
                queue[tail] = child;
                tail = tail + 1;
            }
        }
    }
    return 1;
}

int main(void) {
    int complete[N] = {1, 2, 3, 4, 5, -1, -1, -1};
    int notComplete[N] = {1, 2, 3, -1, 5, -1, -1, -1};
    int result = 0;

    result = IsComplete(complete, N);
    printf("第一棵是完全二叉树？%d\n", result);

    result = IsComplete(notComplete, N);
    printf("第二棵（4 号位置空着）是完全二叉树？%d\n", result);
    return 0;
}
