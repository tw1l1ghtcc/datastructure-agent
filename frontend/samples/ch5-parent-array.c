/* 第 5 章 5.4.1 · 树的存储：双亲表示法（含删除子树与下标语义）
 * 与笔记「双亲表示法与查找方向」「双亲数组删除子树与下标重映射」同一做法：
 * 每个结点只记双亲下标，找双亲 O(1)，找孩子要把整个数组扫一遍。
 * 改写：笔记把 parent 放在 PTree 结构体里，这里直接用整数数组传参（带数组成员的结构体 dump 不了）。
 * 约定：parent[i] = -1 表示根，-2 表示这个位置已经空出来了。 */
#include <stdio.h>

enum { MAXN = 8 };

// 找双亲：根返回 -1，空位返回 -2。
int FindParent(int parent[], int i) {
    if (i < 0 || i >= MAXN) {
        return -2;
    }
    return parent[i];
}

// 找第一个孩子：没有就返回 -1。
int FirstChild(int parent[], int i) {
    int k = 0;
    for (k = 0; k < MAXN; ++k) {
        if (parent[k] == i) {
            return k;
        }
    }
    return -1;
}

// 删除以 root 为根的子树：把孩子所在的整棵子树逐层标成空位。
void DeleteSubtree(int parent[], int root) {
    int k = 0;
    if (root < 0 || root >= MAXN || parent[root] == -2) {
        return;
    }
    for (k = 0; k < MAXN; ++k) {
        if (parent[k] == root) {
            DeleteSubtree(parent, k);
        }
    }
    parent[root] = -2;
}

int main(void) {
    /* 0=A 根；1=B、2=C 是 A 的孩子；3=D、4=E 是 B 的孩子；5=F 是 C 的孩子 */
    int parent[MAXN] = {-1, 0, 0, 1, 1, 2, -2, -2};
    int i = 0;

    printf("E 的双亲下标 %d，B 的第一个孩子下标 %d\n", FindParent(parent, 4), FirstChild(parent, 1));

    DeleteSubtree(parent, 2);
    printf("删掉 C 这棵子树后：C=%d F=%d\n", parent[2], parent[5]);

    printf("父数组: ");
    for (i = 0; i < MAXN; ++i) {
        printf("%d ", parent[i]);
    }
    printf("\n");
    printf("根还有几个孩子？第一个是 %d\n", FirstChild(parent, 0));
    return 0;
}
