/* 第 6 章 6.2.2 · 邻接表：插边、查边、删边与出度
 * 与笔记「邻接表的初始化、插边与边查改」「邻接表删除与资源释放」一致：
 * 顶点表里存每条边链的链头，边结点用 malloc 申请，头插法把新边挂到链头后面。
 * 改写：笔记的顶点表是 `VNode vertices[MVNum]` 数组，这里换成每个顶点一个链头变量
 * （顶点数组里的指针成员 dump 不出来），边的结点结构与释放逻辑不变。
 *
 * // @ds graph: heads = hA, hB, hC, hD
 *   上一行是**结构标注**：告诉引擎"这四个链头是同一张邻接表的四个顶点"。
 *   不声明的话，四条边链会被当成互不相干的链表，画面里只画得出其中一条；
 *   声明之后按"顶点 = 链头、边 = 链里存的目标下标"合成一张图，走主界面同一个图视图。 */
#include <stdio.h>
#include <stdlib.h>

typedef struct ArcNode {
    int adjvex;
    struct ArcNode *next;
} ArcNode;

ArcNode *NewArc(int v) {
    ArcNode *p = (ArcNode *)malloc(sizeof(ArcNode));
    if (p == NULL) {
        return NULL;
    }
    p->adjvex = v;
    p->next = NULL;
    return p;
}

// 头插：新边接在链头，返回新的链头。
ArcNode *InsertArc(ArcNode *head, int v) {
    ArcNode *p = NewArc(v);
    if (p == NULL) {
        return head;
    }
    p->next = head;
    return p;
}

int HasArc(ArcNode *head, int v) {
    ArcNode *p = head;
    while (p != NULL) {
        if (p->adjvex == v) {
            return 1;
        }
        p = p->next;
    }
    return 0;
}

// 删掉第一条 v 边；链头可能被改，所以返回新的链头。
ArcNode *DeleteArc(ArcNode *head, int v) {
    ArcNode *p = head;
    ArcNode *prev = NULL;
    while (p != NULL && p->adjvex != v) {
        prev = p;
        p = p->next;
    }
    if (p == NULL) {
        return head;
    }
    if (prev == NULL) {
        head = p->next;
    } else {
        prev->next = p->next;
    }
    free(p);
    return head;
}

int OutDegree(ArcNode *head) {
    ArcNode *p = head;
    int count = 0;
    while (p != NULL) {
        count = count + 1;
        p = p->next;
    }
    return count;
}

void FreeArcs(ArcNode *head) {
    ArcNode *p = head;
    ArcNode *next = NULL;
    while (p != NULL) {
        next = p->next;
        free(p);
        p = next;
    }
}

/* ---- 驱动：4 个顶点 A B C D，按有向边建邻接表 ---- */
int main(void) {
    ArcNode *hA = NULL;
    ArcNode *hB = NULL;
    ArcNode *hC = NULL;
    ArcNode *hD = NULL;

    hA = InsertArc(hA, 1);      // A → B
    hA = InsertArc(hA, 2);      // A → C
    hB = InsertArc(hB, 3);      // B → D
    hC = InsertArc(hC, 3);      // C → D

    printf("A 的出度 %d，B 的出度 %d\n", OutDegree(hA), OutDegree(hB));
    printf("B 有到 D 的边？%d，B 有到 C 的边？%d\n", HasArc(hB, 3), HasArc(hB, 2));

    hA = DeleteArc(hA, 2);
    printf("删掉 A→C 之后，A 的出度 %d\n", OutDegree(hA));

    FreeArcs(hA);
    FreeArcs(hB);
    FreeArcs(hC);
    FreeArcs(hD);
    printf("释放后 hA 为空？%d\n", hA == NULL ? 1 : 0);
    return 0;
}
