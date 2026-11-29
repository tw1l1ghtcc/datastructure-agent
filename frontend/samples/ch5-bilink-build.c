/* 第 5 章 5.2.2 · 二叉链表与三叉链表（建树、查找、改值、插叶、删子树）
 * BiNode / NewBiNode / DestroyBiTree / TriNode 与笔记 5.2.2 这一段一致；
 * FindBiNode / UpdateBiValue / InsertBiLeaf / DeleteBiChildSubtree 与「查找、修改与插删」一致。
 * 改写只有两处（不改语义）：结点指针写成 `BiNode *`，malloc 的强制转换也写 `(BiNode *)` ——
 * 用 `BiTree` 这类指针别名声明变量时，插桩版本编译不过，看不到结点变化。 */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef struct BiNode {
    char data;
    struct BiNode *lchild;
    struct BiNode *rchild;
} BiNode, *BiTree;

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

void DestroyBiTree(BiNode **T) {
    if (T == NULL || *T == NULL) {
        return;
    }
    DestroyBiTree(&(*T)->lchild);
    DestroyBiTree(&(*T)->rchild);
    free(*T);
    *T = NULL;
}

typedef struct TriNode {
    char data;
    struct TriNode *lchild;
    struct TriNode *rchild;
    struct TriNode *parent;
} TriNode;

// 先序找到第一个值为 value 的结点，允许值重复。
BiNode *FindBiNode(BiNode *T, char value) {
    if (T == NULL || T->data == value) {
        return T;
    }
    BiNode *p = FindBiNode(T->lchild, value);
    if (p != NULL) {
        return p;
    }
    return FindBiNode(T->rchild, value);
}

bool UpdateBiValue(BiNode *p, char value) {
    if (p == NULL) {
        return false;
    }
    p->data = value;
    return true;
}

// 只在指定空孩子位置插入新叶，不挤走原子树。
bool InsertBiLeaf(BiNode *parent, bool asLeft, char value) {
    BiNode **slot = NULL;
    BiNode *p = NULL;
    if (parent == NULL) {
        return false;
    }
    slot = asLeft ? &parent->lchild : &parent->rchild;
    if (*slot != NULL) {
        return false;
    }
    p = NewBiNode(value);
    if (p == NULL) {
        return false;
    }
    *slot = p;
    return true;
}

bool DeleteBiChildSubtree(BiNode *parent, bool leftSide) {
    BiNode **slot = NULL;
    if (parent == NULL) {
        return false;
    }
    slot = leftSide ? &parent->lchild : &parent->rchild;
    DestroyBiTree(slot);
    return true;
}

/* ---- 驱动：先搭 A(B(D),C)，再按顺序查找 → 改值 → 插叶 → 删子树 ---- */
int main(void) {
    BiNode *root = NewBiNode('A');
    BiNode *b = NewBiNode('B');
    BiNode *c = NewBiNode('C');
    BiNode *d = NewBiNode('D');
    BiNode *hit = NULL;

    if (root == NULL || b == NULL || c == NULL || d == NULL) {
        return 1;
    }
    root->lchild = b;
    root->rchild = c;
    b->lchild = d;

    hit = FindBiNode(root, 'D');
    if (hit == NULL) {
        printf("没找到 D\n");
    } else {
        printf("找到 %c\n", hit->data);
    }

    UpdateBiValue(hit, 'X');
    printf("改值后 B 的左孩子是 %c\n", b->lchild->data);

    InsertBiLeaf(b, false, 'E');
    printf("插叶后 B 的右孩子是 %c\n", b->rchild->data);

    DeleteBiChildSubtree(root, false);
    printf("删掉右子树后 root->rchild 为空？%d\n", root->rchild == NULL ? 1 : 0);

    DestroyBiTree(&root);
    printf("销毁整棵树后 root 为空？%d\n", root == NULL ? 1 : 0);
    return 0;
}
