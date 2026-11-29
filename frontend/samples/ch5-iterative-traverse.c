/* 第 5 章 5.3.1 · 非递归遍历（显式栈：先序、中序、单栈后序）
 * 笔记这三段的思路一致，只是把"栈里放结点指针"换成"栈里放下标"：
 * 树用数组存（下标 i 的孩子是 2i+1 / 2i+2，-1 表示空位），栈也是整数数组，
 * 这样每一步都能看见"栈里现在有谁、访问到哪个下标"。
 * 驱动：先序 → 中序 → 后序，各跑一遍同一棵树。 */
#include <stdio.h>

enum { N = 7 };

int Left(int i, int tree[], int n) {
    int k = 2 * i + 1;
    if (k >= n || tree[k] < 0) {
        return -1;
    }
    return k;
}

int Right(int i, int tree[], int n) {
    int k = 2 * i + 2;
    if (k >= n || tree[k] < 0) {
        return -1;
    }
    return k;
}

int main(void) {
    int tree[N] = {1, 2, 3, 4, 5, 6, 7};
    int stack[N + 1];
    int top = -1;
    int order[N];
    int count = 0;
    int cur = 0;
    int index = 0;
    int done = 0;
    int last = -1;
    int child = -1;

    /* ---- 先序：根入栈 → 出栈即访问 → 右孩子先入、左孩子后入 ---- */
    top = 0;
    stack[0] = 0;
    while (top >= 0) {
        index = stack[top];
        top = top - 1;
        order[count] = tree[index];
        count = count + 1;
        child = Right(index, tree, N);
        if (child >= 0) {
            top = top + 1;
            stack[top] = child;
        }
        child = Left(index, tree, N);
        if (child >= 0) {
            top = top + 1;
            stack[top] = child;
        }
    }
    printf("先序共 %d 个结点，栈最后清空 top=%d\n", count, top);

    /* ---- 中序：一路向左压栈，弹栈访问，再转向右子树 ---- */
    top = -1;
    count = 0;
    cur = 0;
    while (cur >= 0 || top >= 0) {
        while (cur >= 0) {
            top = top + 1;
            stack[top] = cur;
            cur = Left(cur, tree, N);
        }
        cur = stack[top];
        top = top - 1;
        order[count] = tree[cur];
        count = count + 1;
        cur = Right(cur, tree, N);
    }
    printf("中序共 %d 个结点，栈最后清空 top=%d\n", count, top);

    /* ---- 后序：单栈 + 上一次访问的下标，左右都访问过才输出根 ---- */
    top = -1;
    count = 0;
    cur = 0;
    last = -1;
    done = 0;
    while (done == 0) {
        if (cur >= 0) {
            top = top + 1;
            stack[top] = cur;
            cur = Left(cur, tree, N);
        } else if (top >= 0) {
            index = stack[top];
            child = Right(index, tree, N);
            if (child >= 0 && last != child) {
                cur = child;
            } else {
                order[count] = tree[index];
                count = count + 1;
                last = index;
                top = top - 1;
            }
        } else {
            done = 1;
        }
    }
    printf("后序共 %d 个结点，最后访问的下标是 %d\n", count, last);
    return 0;
}
