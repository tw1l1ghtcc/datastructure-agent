/* 第 2 章 2.3.4 · 循环单链表的判空（笔记这一段原样；LNode/NewLNode 照抄自 2.3.1） */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef int ElemType;

typedef struct LNode {
    ElemType data;
    struct LNode *next;
} LNode, *LinkList;

LNode *NewLNode(ElemType value) {
    LNode *p = (LNode *)malloc(sizeof(LNode));
    if (p == NULL) {
        return NULL;
    }
    p->data = value;
    p->next = NULL;
    return p;
}
typedef LNode *CLinkList;

bool InitCLinkList(CLinkList *L) {
    if (L == NULL) {
        return false;
    }
    *L = NewLNode(0);
    if (*L == NULL) {
        return false;
    }
    (*L)->next = *L;
    return true;
}

bool CListEmpty(CLinkList L) {
    return L != NULL && L->next == L;
}

int CListLength(CLinkList L) {
    if (L == NULL) {
        return 0;
    }
    int n = 0;
    for (LNode *p = L->next; p != L; p = p->next) {
        ++n;
    }
    return n;
}

/* ---- 驱动：空表判空 → 手接一个结点后不空 → 再回到空 ---- */
int main(void) {
    CLinkList L = NULL;
    LNode *s = NULL;
    if (!InitCLinkList(&L)) return 1;
    printf("empty=%d length=%d\n", CListEmpty(L) ? 1 : 0, CListLength(L));

    s = NewLNode(10);
    s->next = L;            // 头结点之后接一个数据结点
    L->next = s;
    printf("empty=%d length=%d\n", CListEmpty(L) ? 1 : 0, CListLength(L));

    L->next = L;            // 又变回空表
    printf("empty=%d length=%d\n", CListEmpty(L) ? 1 : 0, CListLength(L));
    return 0;
}
