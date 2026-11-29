/* 第 2 章 2.3.3 · 双链表后插（笔记这一段原样；DNode 类型照抄自本小节） */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>

typedef int ElemType;

typedef struct DNode {
    ElemType data;
    struct DNode *prior;
    struct DNode *next;
} DNode, *DLinkList;

bool InitDLinkList(DLinkList *L) {
    if (L == NULL) {
        return false;
    }
    *L = (DNode *)malloc(sizeof(DNode));
    if (*L == NULL) {
        return false;
    }
    (*L)->prior = NULL;
    (*L)->next = NULL;
    return true;
}
bool DInsertAfter(DNode *p, ElemType value) {
    if (p == NULL) {
        return false;
    }
    DNode *s = (DNode *)malloc(sizeof(DNode));
    if (s == NULL) {
        return false;
    }
    s->data = value;
    s->prior = p;
    s->next = p->next;
    if (p->next != NULL) {
        p->next->prior = s;
    }
    p->next = s;
    return true;
}

/* ---- 驱动：头结点后连插两个，看 prior/next 四条链接怎么接 ---- */
int main(void) {
    DNode head;
    DNode *p;
    head.data = 0;
    head.prior = NULL;
    head.next = NULL;
    DInsertAfter(&head, 10);
    DInsertAfter(head.next, 20);
    for (p = head.next; p != NULL; p = p->next) printf("%d ", p->data);
    printf("\n");
    printf("回指检查：head.next->prior==&head ? %d\n", head.next->prior == &head ? 1 : 0);
    printf("last->prior==10 号结点 ? %d\n", head.next->next->prior == head.next ? 1 : 0);
    return 0;
}
