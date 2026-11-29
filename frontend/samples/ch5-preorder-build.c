/* 第 5 章 5.3.1 · 带空标记的先序序列建树
 * 与笔记「带空标记的先序序列建树」同一做法：读到空标记就退回，读到元素就新建结点，
 * 再递归建左、右子树。改写：结点存在三个平行数组里（value / left / right），
 * pos 是"序列读到哪了"的下标；序列里 -1 表示空标记。
 * 驱动：先序序列 1 2 4 -1 -1 5 -1 -1 3 -1 6 -1 -1 建树，再先序/中序输出核对。 */
#include <stdio.h>

enum { MAXN = 14 };

int Build(int seq[], int size, int *pos, int value[], int left[], int right[]) {
    int self = 0;
    if (*pos >= size) {
        return -1;
    }
    if (seq[*pos] < 0) {
        *pos = *pos + 1;
        return -1;
    }
    self = *pos;
    value[self] = seq[self];
    *pos = *pos + 1;
    left[self] = Build(seq, size, pos, value, left, right);
    right[self] = Build(seq, size, pos, value, left, right);
    return self;
}

void PrePrint(int index, int value[], int left[], int right[]) {
    if (index < 0) {
        return;
    }
    printf("%d ", value[index]);
    PrePrint(left[index], value, left, right);
    PrePrint(right[index], value, left, right);
}

void InPrint(int index, int value[], int left[], int right[]) {
    if (index < 0) {
        return;
    }
    InPrint(left[index], value, left, right);
    printf("%d ", value[index]);
    InPrint(right[index], value, left, right);
}

int main(void) {
    int seq[14] = {1, 2, 4, -1, -1, 5, -1, -1, 3, -1, 6, -1, -1, -1};
    int value[MAXN];
    int left[MAXN];
    int right[MAXN];
    int pos = 0;
    int root = 0;
    int i = 0;

    for (i = 0; i < MAXN; ++i) {
        value[i] = 0;
        left[i] = -1;
        right[i] = -1;
    }

    root = Build(seq, 14, &pos, value, left, right);
    printf("建树读掉序列 %d 个位置，根的下标是 %d\n", pos, root);

    printf("先序输出: ");
    PrePrint(root, value, left, right);
    printf("\n");
    printf("中序输出: ");
    InPrint(root, value, left, right);
    printf("\n");
    return 0;
}
