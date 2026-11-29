/* 第 4 章 4.1.2 · 连接与求子串（笔记这一段原样；SString 与 CopyValidChars 照抄自本章开头） */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdbool.h>
#include <limits.h>

enum { MAX_STR_LEN = 255 };

typedef struct {
    char ch[MAX_STR_LEN + 1];
    int length;
} SString;

void CopyValidChars(SString *dest, const SString *src) {
    for (int i = 1; i <= src->length; ++i) {
        dest->ch[i] = src->ch[i];
    }
    dest->length = src->length;
}

bool StrAssign(SString *S, const char *text) {
    if (S == NULL || text == NULL) {
        return false;
    }
    size_t n = strlen(text);
    if (n > MAX_STR_LEN) {
        return false;
    }
    SString temp;
    temp.length = (int)n;
    for (int i = 1; i <= temp.length; ++i) {
        temp.ch[i] = text[i - 1];
    }
    CopyValidChars(S, &temp);
    return true;
}

bool StrCopy(SString *dest, const SString *src) {
    if (dest == NULL || src == NULL) {
        return false;
    }
    CopyValidChars(dest, src);
    return true;
}

int StrCompare(const SString *S, const SString *T) {
    int n = (S->length < T->length) ? S->length : T->length;
    for (int i = 1; i <= n; ++i) {
        unsigned char a = (unsigned char)S->ch[i];
        unsigned char b = (unsigned char)T->ch[i];
        if (a < b) { return -1; }
        if (a > b) { return 1; }
    }
    if (S->length < T->length) { return -1; }
    if (S->length > T->length) { return 1; }
    return 0;
}
bool StrConcat(SString *result, const SString *A, const SString *B) {
    if (result == NULL || A == NULL || B == NULL ||
        A->length + B->length > MAX_STR_LEN) {
        return false;
    }
    SString temp;
    temp.length = A->length + B->length;
    for (int i = 1; i <= A->length; ++i) {
        temp.ch[i] = A->ch[i];
    }
    for (int j = 1; j <= B->length; ++j) {
        temp.ch[A->length + j] = B->ch[j];
    }
    CopyValidChars(result, &temp);
    return true;
}

bool SubString(SString *result, const SString *S, int pos, int len) {
    if (result == NULL || S == NULL || len < 0 ||
        pos < 1 || pos > S->length + 1 || len > S->length - pos + 1) {
        return false;
    }
    SString temp;
    temp.length = len;
    for (int j = 1; j <= len; ++j) {
        temp.ch[j] = S->ch[pos + j - 1];
    }
    CopyValidChars(result, &temp);
    return true;
}

/* ---- 驱动：'abcde' 从位序 2 取长 3（得 bcd，不是 cde），再把两段连起来 ---- */
static void Show(const char *label, const SString *S) {
    int i;
    printf("%s='", label);
    for (i = 1; i <= S->length; ++i) printf("%c", S->ch[i]);
    printf("' length=%d\n", S->length);
}

int main(void) {
    SString A;
    SString B;
    SString C;
    SString sub;
    int i;
    const char *text = "abcde";

    A.length = 5;
    for (i = 1; i <= 5; ++i) A.ch[i] = text[i - 1];
    SubString(&sub, &A, 2, 3);
    Show("sub(A,2,3)", &sub);

    B.length = 2;
    B.ch[1] = 'a'; B.ch[2] = 'b';
    C.length = 3;
    C.ch[1] = 'c'; C.ch[2] = 'd'; C.ch[3] = 'e';
    StrConcat(&sub, &B, &C);
    Show("B+C", &sub);
    return 0;
}
