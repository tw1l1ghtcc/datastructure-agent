/* 第 4 章 4.1.3 · 堆分配串（笔记这一段原样：每次赋值/连接都重新申请空间） */
#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
#include <string.h>
#include <limits.h>

typedef struct {
    char *ch;
    int length;
} HString;

void InitHString(HString *S) {
    S->ch = NULL;
    S->length = 0;
}

void DestroyHString(HString *S) {
    free(S->ch);
    S->ch = NULL;
    S->length = 0;
}

bool HAssign(HString *S, const char *text) {
    if (S == NULL || text == NULL) {
        return false;
    }
    size_t n = strlen(text);
    if (n > INT_MAX) {
        return false;
    }
    char *buffer = (char *)malloc(n + 1);
    if (buffer == NULL) {
        return false;
    }
    for (size_t i = 0; i < n; ++i) {
        buffer[i] = text[i];
    }
    buffer[n] = '\0';
    // 完成读取后才释放旧空间，text 指向旧缓冲区时仍可工作。
    free(S->ch);
    S->ch = buffer;
    S->length = (int)n;
    return true;
}

bool HConcat(HString *result, const HString *A, const HString *B) {
    if (result == NULL || A == NULL || B == NULL) {
        return false;
    }
    if (A->length > INT_MAX - B->length) {
        return false;
    }
    int n = A->length + B->length;
    char *buffer = (char *)malloc((size_t)n + 1);
    if (buffer == NULL) {
        return false;
    }
    for (int i = 0; i < A->length; ++i) {
        buffer[i] = A->ch[i];
    }
    for (int i = 0; i < B->length; ++i) {
        buffer[A->length + i] = B->ch[i];
    }
    buffer[n] = '\0';
    // result 可以就是 A 或 B；复制完成后再释放。
    free(result->ch);
    result->ch = buffer;
    result->length = n;
    return true;
}

/* ---- 驱动：赋值两次，再连接一次（结果还可以就是 A 自己） ---- */
static void Show(const char *label, const HString *S) {
    int i;
    printf("%s='", label);
    for (i = 0; i < S->length; ++i) printf("%c", S->ch[i]);
    printf("' length=%d\n", S->length);
}

int main(void) {
    HString A = {NULL, 0};
    HString B = {NULL, 0};
    HString C = {NULL, 0};
    InitHString(&A);
    InitHString(&B);
    InitHString(&C);
    HAssign(&A, "ab");
    Show("A", &A);
    HAssign(&B, "cd");
    HConcat(&C, &A, &B);
    Show("A+B", &C);
    DestroyHString(&C);
    DestroyHString(&B);
    DestroyHString(&A);
    return 0;
}
