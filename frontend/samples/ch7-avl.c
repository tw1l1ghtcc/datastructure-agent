/* 第 7 章 7.3.2 · 平衡二叉树：四种旋转 + 高度维护 + 插入与删除的再平衡
 * 与笔记「LL、RR、LR、RL与旋转方向」「AVL的高度维护、旋转与统一再平衡」
 * 「AVL查找、插入与数据修改」「AVL删除与向上继续平衡」一致：
 *   平衡因子 = 左子树高 - 右子树高（取 -1/0/1 之外的值就要转）；
 *   LL → 一次右旋，RR → 一次左旋，LR → 先左旋孩子再一次右旋，RL → 先右旋孩子再一次左旋；
 *   插入/删除都沿递归返回的路**逐层更新高度并再平衡**。
 * 改写只有一处（不改语义）：结点指针写成 `AVLNode *`（不用 `AVLTree` 这类指针别名声明变量）。
 * 驱动分成五段：LL / RR / LR / RL 各搭一棵小树，最后一段做插入+删除的再平衡。 */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef struct AVLNode {
    int key;
    int height;
    struct AVLNode *left;
    struct AVLNode *right;
} AVLNode;

AVLNode *NewAVLNode(int key) {
    AVLNode *p = (AVLNode *)malloc(sizeof(AVLNode));
    if (p == NULL) {
        return NULL;
    }
    p->key = key;
    p->height = 1;
    p->left = NULL;
    p->right = NULL;
    return p;
}

// 空树高 0，叶子高 1
int AVLHeight(AVLNode *T) {
    if (T == NULL) {
        return 0;
    }
    return T->height;
}

// 取两个孩子中较高的那个再加一
void AVLUpdateHeight(AVLNode *T) {
    int leftHeight = 0;
    int rightHeight = 0;
    if (T == NULL) {
        return;
    }
    leftHeight = AVLHeight(T->left);
    rightHeight = AVLHeight(T->right);
    T->height = (leftHeight > rightHeight ? leftHeight : rightHeight) + 1;
}

int AVLBalanceFactor(AVLNode *T) {
    if (T == NULL) {
        return 0;
    }
    return AVLHeight(T->left) - AVLHeight(T->right);
}

// 右旋：左孩子 x 上位，T 变 x 的右孩子
AVLNode *AVLRotateRight(AVLNode *T) {
    AVLNode *x = T->left;
    T->left = x->right;
    x->right = T;
    AVLUpdateHeight(T);
    AVLUpdateHeight(x);
    return x;
}

// 左旋：右孩子 x 上位，T 变 x 的左孩子
AVLNode *AVLRotateLeft(AVLNode *T) {
    AVLNode *x = T->right;
    T->right = x->left;
    x->left = T;
    AVLUpdateHeight(T);
    AVLUpdateHeight(x);
    return x;
}

// 统一再平衡：先看自己往哪边偏，再看孩子往哪边偏，决定单旋还是双旋
AVLNode *AVLRebalance(AVLNode *T) {
    int balance = AVLBalanceFactor(T);
    if (balance > 1) {
        if (AVLBalanceFactor(T->left) < 0) {
            T->left = AVLRotateLeft(T->left);      // LR：先把孩子左旋
        }
        return AVLRotateRight(T);                  // LL / LR 都要再右旋
    }
    if (balance < -1) {
        if (AVLBalanceFactor(T->right) > 0) {
            T->right = AVLRotateRight(T->right);   // RL：先把孩子右旋
        }
        return AVLRotateLeft(T);                   // RR / RL 都要再左旋
    }
    return T;
}

AVLNode *AVLInsert(AVLNode *T, int key) {
    if (T == NULL) {
        return NewAVLNode(key);
    }
    if (key < T->key) {
        T->left = AVLInsert(T->left, key);
    } else if (key > T->key) {
        T->right = AVLInsert(T->right, key);
    } else {
        return T;                                  // 重复键忽略
    }
    AVLUpdateHeight(T);
    return AVLRebalance(T);
}

AVLNode *AVLFind(AVLNode *T, int key) {
    if (T == NULL || T->key == key) {
        return T;
    }
    if (key < T->key) {
        return AVLFind(T->left, key);
    }
    return AVLFind(T->right, key);
}

// 删除：三种结构情况同 BST，删除后沿返回路径更新高度并再平衡
AVLNode *AVLDeleteRec(AVLNode *T, int key, bool *deleted) {
    AVLNode *child = NULL;
    AVLNode *succ = NULL;
    if (T == NULL) {
        return NULL;
    }
    if (key < T->key) {
        T->left = AVLDeleteRec(T->left, key, deleted);
    } else if (key > T->key) {
        T->right = AVLDeleteRec(T->right, key, deleted);
    } else {
        *deleted = true;
        if (T->left == NULL) {
            child = T->right;
            free(T);
            return child;
        }
        if (T->right == NULL) {
            child = T->left;
            free(T);
            return child;
        }
        succ = T->right;
        while (succ->left != NULL) {
            succ = succ->left;
        }
        T->key = succ->key;
        T->right = AVLDeleteRec(T->right, succ->key, deleted);
    }
    AVLUpdateHeight(T);
    return AVLRebalance(T);
}

// 中序打印，用来确认树还是有序的
void AVLPrintInOrder(AVLNode *T) {
    if (T == NULL) {
        return;
    }
    AVLPrintInOrder(T->left);
    printf("%d ", T->key);
    AVLPrintInOrder(T->right);
}

int main(void) {
    AVLNode *ll = NULL;
    AVLNode *rr = NULL;
    AVLNode *lr = NULL;
    AVLNode *rl = NULL;
    AVLNode *root = NULL;
    AVLNode *hit = NULL;
    bool deleted = false;
    int i = 0;
    int keys[7] = {50, 30, 70, 20, 40, 60, 80};

    // LL：左孩子的左子树太高 → 一次右旋（30 上位）
    ll = AVLInsert(ll, 30);
    ll = AVLInsert(ll, 20);
    ll = AVLInsert(ll, 10);
    printf("LL 之后根是 %d，高度 %d\n", ll->key, ll->height);

    // RR：右孩子的右子树太高 → 一次左旋（20 上位）
    rr = AVLInsert(rr, 10);
    rr = AVLInsert(rr, 20);
    rr = AVLInsert(rr, 30);
    printf("RR 之后根是 %d，高度 %d\n", rr->key, rr->height);

    // LR：左孩子的右子树太高 → 先左旋孩子再一次右旋（20 上位）
    lr = AVLInsert(lr, 30);
    lr = AVLInsert(lr, 10);
    lr = AVLInsert(lr, 20);
    printf("LR 之后根是 %d，高度 %d\n", lr->key, lr->height);

    // RL：右孩子的左子树太高 → 先右旋孩子再一次左旋（20 上位）
    rl = AVLInsert(rl, 10);
    rl = AVLInsert(rl, 30);
    rl = AVLInsert(rl, 20);
    printf("RL 之后根是 %d，高度 %d\n", rl->key, rl->height);

    // 插入到挨个位置都要检查高度；这一段用来观察"逐层更新高度"和再平衡
    for (i = 0; i < 7; ++i) {
        root = AVLInsert(root, keys[i]);
    }
    hit = AVLFind(root, 60);
    printf("查找 60：%s，根 %d 高度 %d\n", hit == NULL ? "没找到" : "命中", root->key, root->height);

    // 删叶子：删完沿路径检查平衡因子
    deleted = false;
    root = AVLDeleteRec(root, 20, &deleted);
    printf("删叶子 20：%s，根 %d\n", deleted ? "删掉了" : "键不存在", root->key);

    // 删有两个孩子的根：用中序后继覆盖，再删后继，然后逐层再平衡
    deleted = false;
    root = AVLDeleteRec(root, root->key, &deleted);
    printf("删根 %d：%s，新根 %d 高度 %d\n", 50, deleted ? "删掉了" : "键不存在", root->key, root->height);

    printf("中序：");
    AVLPrintInOrder(root);
    printf("\n");
    return 0;
}
