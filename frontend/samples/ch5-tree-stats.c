/* 第 5 章 5.3.1 · 求高、计数与结构比较
 * BiHeight / BiCount / BiLeaves / SameShape 与笔记「求高、计数、镜像与结构比较」这一段同构
 * （镜像那一支见主界面的「二叉树镜像」，这里放的是求高与计数）。
 * 结点指针写成 `BiNode *`（指针别名声明变量时插桩版本编译不过）。 */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef struct BiNode {
    char data;
    struct BiNode *lchild;
    struct BiNode *rchild;
} BiNode;

BiNode *NewBiNode(char value) {
    BiNode *p = (BiNode *)malloc(sizeof(BiNode));
    if (p == NULL) {
        return NULL;
    }
    p->data = value;
    p->lchild = NULL;
    p->rchild = NULL;
    return p;
}

int BiHeight(BiNode *T) {
    int left = 0;
    int right = 0;
    if (T == NULL) {
        return 0;
    }
    left = BiHeight(T->lchild);
    right = BiHeight(T->rchild);
    if (left > right) {
        return left + 1;
    }
    return right + 1;
}

int BiCount(BiNode *T) {
    if (T == NULL) {
        return 0;
    }
    return 1 + BiCount(T->lchild) + BiCount(T->rchild);
}

int BiLeaves(BiNode *T) {
    if (T == NULL) {
        return 0;
    }
    if (T->lchild == NULL && T->rchild == NULL) {
        return 1;
    }
    return BiLeaves(T->lchild) + BiLeaves(T->rchild);
}

// 只比形状：对应位置要么都空，要么都有结点。
bool SameShape(BiNode *A, BiNode *B) {
    if (A == NULL && B == NULL) {
        return true;
    }
    if (A == NULL || B == NULL) {
        return false;
    }
    return SameShape(A->lchild, B->lchild) && SameShape(A->rchild, B->rchild);
}

/* ---- 驱动：两棵形状相同的树（值不同），比高度、结点数、叶数与形状 ---- */
int main(void) {
    BiNode *a = NewBiNode('A');
    BiNode *al = NewBiNode('B');
    BiNode *ar = NewBiNode('C');
    BiNode *all = NewBiNode('D');
    BiNode *b = NewBiNode('P');
    BiNode *bl = NewBiNode('Q');
    BiNode *br = NewBiNode('R');
    BiNode *bll = NewBiNode('S');

    if (a == NULL || al == NULL || ar == NULL || all == NULL ||
        b == NULL || bl == NULL || br == NULL || bll == NULL) {
        return 1;
    }
    a->lchild = al;
    a->rchild = ar;
    al->lchild = all;

    b->lchild = bl;
    b->rchild = br;
    bl->lchild = bll;

    printf("第一棵：高度 %d，结点 %d，叶子 %d\n", BiHeight(a), BiCount(a), BiLeaves(a));
    printf("第二棵：高度 %d，结点 %d，叶子 %d\n", BiHeight(b), BiCount(b), BiLeaves(b));
    printf("两棵形状相同？%d\n", SameShape(a, b) ? 1 : 0);

    ar->rchild = NewBiNode('E');
    printf("给第一棵补一个右孩子后，形状仍然相同？%d\n", SameShape(a, b) ? 1 : 0);
    printf("补完后第一棵高度 %d，结点 %d\n", BiHeight(a), BiCount(a));
    return 0;
}
