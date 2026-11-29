/* 第 2 章 2.3.3 · 双链表删除已知结点（笔记这一段原样） */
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
bool DDeleteNode(DNode *p, ElemType *value) {
    if (p == NULL || p->prior == NULL || value == NULL) {
        return false;
    }
    *value = p->data;
    p->prior->next = p->next;
    if (p->next != NULL) {
        p->next->prior = p->prior;
    }
    free(p);
    return true;
}

/* ---- 驱动：手工接 10 ⇄ 20 ⇄ 30，再删中间那个 ---- */
int main(void) {
    DNode *a = (DNode *)malloc(sizeof(DNode));
    DNode *b = (DNode *)malloc(sizeof(DNode));
    DNode *c = (DNode *)malloc(sizeof(DNode));
    DNode *p;
    ElemType value = 0;
    a->data = 10; a->prior = NULL; a->next = b;
    b->data = 20; b->prior = a;    b->next = c;
    c->data = 30; c->prior = b;    c->next = NULL;

    DDeleteNode(b, &value);          /* 已知 b，不必再找前驱 */
    printf("removed=%d\n", value);
    for (p = a; p != NULL; p = p->next) printf("%d ", p->data);
    printf("\n");
    printf("10->next 现在指 30 ? %d\n", a->next == c ? 1 : 0);
    printf("30->prior 现在指 10 ? %d\n", c->prior == a ? 1 : 0);
    return 0;
}
