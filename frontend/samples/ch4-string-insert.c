/* 第 4 章 4.1.2 · 串插入与删除（笔记这一段原样） */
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
bool StrInsert(SString *S, int pos, const SString *T) {
    if (S == NULL || T == NULL || pos < 1 || pos > S->length + 1 ||
        S->length + T->length > MAX_STR_LEN) {
        return false;
    }
    SString temp;
    int k = 1;
    for (int i = 1; i < pos; ++i) {
        temp.ch[k++] = S->ch[i];
    }
    for (int j = 1; j <= T->length; ++j) {
        temp.ch[k++] = T->ch[j];
    }
    for (int i = pos; i <= S->length; ++i) {
        temp.ch[k++] = S->ch[i];
    }
    temp.length = k - 1;
    CopyValidChars(S, &temp);
    return true;
}

bool StrDelete(SString *S, int pos, int len) {
    if (S == NULL || len < 0 || pos < 1 || pos > S->length + 1 ||
        len > S->length - pos + 1) {
        return false;
    }
    for (int i = pos + len; i <= S->length; ++i) {
        S->ch[i - len] = S->ch[i];
    }
    S->length -= len;
    return true;
}

/* ---- 驱动：'ace' 位序 2 插 'bd' → 'abdce'，再删位序 2 长 2 → 'ace' ---- */
static void Show(const char *label, const SString *S) {
    int i;
    printf("%s='", label);
    for (i = 1; i <= S->length; ++i) printf("%c", S->ch[i]);
    printf("' length=%d\n", S->length);
}

int main(void) {
    SString S;
    SString T;
    S.length = 3;
    S.ch[1] = 'a'; S.ch[2] = 'c'; S.ch[3] = 'e';
    T.length = 2;
    T.ch[1] = 'b'; T.ch[2] = 'd';

    Show("S", &S);
    StrInsert(&S, 2, &T);
    Show("insert", &S);
    StrDelete(&S, 2, 2);
    Show("delete", &S);
    return 0;
}
