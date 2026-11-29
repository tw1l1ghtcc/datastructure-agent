/* 第 7 章 7.3.1 · 二叉排序树的删除（三种结构情况）
 * 与笔记「BST删除的三种结构情况」一致：
 *   ① 被删结点是叶子          → 直接摘掉；
 *   ② 只有一个孩子            → 让孩子顶替自己；
 *   ③ 左右孩子都有            → 用**中序后继**（右子树里的最小键）覆盖键值，再到右子树里删掉那个后继。
 * 改写只有一处（不改语义）：结点指针写成 `BSTNode *`，不用 `BSTree` 这类指针别名声明变量 ——
 * 用指针别名声明变量时插桩版本编译不过，结点的增删就看不见了。 */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef struct BSTNode {
    int key;
    struct BSTNode *left;
    struct BSTNode *right;
} BSTNode;

BSTNode *NewBSTNode(int key) {
    BSTNode *p = (BSTNode *)malloc(sizeof(BSTNode));
    if (p == NULL) {
        return NULL;
    }
    p->key = key;
    p->left = NULL;
    p->right = NULL;
    return p;
}

// 插入：重复键忽略（返回子树根）。比较方向决定新结点落在哪一侧。
BSTNode *BSTInsert(BSTNode *T, int key) {
    if (T == NULL) {
        return NewBSTNode(key);
    }
    if (key < T->key) {
        T->left = BSTInsert(T->left, key);
    } else if (key > T->key) {
        T->right = BSTInsert(T->right, key);
    }
    return T;
}

// 查找：命中返回结点，没找到返回 NULL。
BSTNode *BSTSearch(BSTNode *T, int key) {
    if (T == NULL || T->key == key) {
        return T;
    }
    if (key < T->key) {
        return BSTSearch(T->left, key);
    }
    return BSTSearch(T->right, key);
}

// 删除：返回新的子树根；deleted 报告到底删没删（键不存在时不删）。
BSTNode *BSTDeleteRec(BSTNode *T, int key, bool *deleted) {
    BSTNode *child = NULL;
    BSTNode *succ = NULL;
    if (T == NULL) {
        return NULL;
    }
    if (key < T->key) {
        T->left = BSTDeleteRec(T->left, key, deleted);
        return T;
    }
    if (key > T->key) {
        T->right = BSTDeleteRec(T->right, key, deleted);
        return T;
    }
    // 情况①/②：至多一个孩子 —— 让孩子顶替自己（左空取右、右空取左）
    if (T->left == NULL) {
        child = T->right;
        free(T);
        *deleted = true;
        return child;
    }
    if (T->right == NULL) {
        child = T->left;
        free(T);
        *deleted = true;
        return child;
    }
    // 情况③：两个孩子 —— 中序后继覆盖键值，再去右子树删掉那个后继
    succ = T->right;
    while (succ->left != NULL) {
        succ = succ->left;
    }
    T->key = succ->key;
    T->right = BSTDeleteRec(T->right, succ->key, deleted);
    return T;
}

int main(void) {
    BSTNode *root = NULL;
    BSTNode *hit = NULL;
    bool deleted = false;
    int keys[7] = {50, 30, 70, 20, 40, 60, 80};
    int i = 0;

    for (i = 0; i < 7; ++i) {
        root = BSTInsert(root, keys[i]);
    }
    hit = BSTSearch(root, 40);
    printf("查找 40：%s\n", hit == NULL ? "没找到" : "命中");

    // 情况①：删叶子 20
    deleted = false;
    root = BSTDeleteRec(root, 20, &deleted);
    printf("删叶子 20：%s\n", deleted ? "删掉了" : "键不存在");

    // 情况②：删只有一个孩子的 30（此时 30 的右孩子是 40）
    deleted = false;
    root = BSTDeleteRec(root, 30, &deleted);
    printf("删单孩子 30：%s，根仍为 %d\n", deleted ? "删掉了" : "键不存在", root->key);

    // 情况③：删有两个孩子的根 50（用中序后继 60 覆盖）
    deleted = false;
    root = BSTDeleteRec(root, 50, &deleted);
    printf("删双孩子 50：%s，新根 %d\n", deleted ? "删掉了" : "键不存在", root->key);

    // 键不存在：不该改结构
    deleted = false;
    root = BSTDeleteRec(root, 999, &deleted);
    printf("删不存在的 999：%s\n", deleted ? "删掉了" : "键不存在");
    return 0;
}
