/* 第 2 章 2.2.2 · 顺序表插入（笔记这一段原样；SQ_CAPACITY 与 SqList 类型也照抄自 2.2.1） */
#include <stdio.h>
#include <stdbool.h>

typedef int ElemType;

const int SQ_CAPACITY = 100;

typedef struct {
    ElemType data[SQ_CAPACITY];
    int length;
} SqList;

void InitSqList(SqList *L) {
    L->length = 0;
}

int SqLength(const SqList *L) {
    return L->length;
}

bool SqEmpty(const SqList *L) {
    return L->length == 0;
}

void SqClear(SqList *L) {
    L->length = 0;
}
bool SqInsert(SqList *L, int i, ElemType value) {
    if (L == NULL || i < 1 || i > L->length + 1) {
        return false;
    }
    if (L->length == SQ_CAPACITY) {
        return false;
    }
    // 从后向前移动，防止覆盖尚未搬走的元素。
    for (int j = L->length; j >= i; --j) {
        L->data[j] = L->data[j - 1];
    }
    L->data[i - 1] = value;
    ++L->length;
    return true;
}

/* ---- 驱动：只在尾部/中间各插一次，看右移方向 ---- */
int main(void) {
    SqList L;
    int i;
    L.length = 0;
    SqInsert(&L, 1, 10);
    SqInsert(&L, 2, 20);
    SqInsert(&L, 3, 30);
    SqInsert(&L, 2, 15);        /* (10,15,20,30)：从后向前右移 */
    SqInsert(&L, 5, 40);        /* 尾部插入：不移动 */
    for (i = 0; i < L.length; ++i) printf("%d ", L.data[i]);
    printf("\nlength=%d\n", L.length);
    return 0;
}
