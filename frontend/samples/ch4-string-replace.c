/* 第 4 章 4.1.2 · 非重叠替换（笔记这一段原样，含块内的 AppendChar/AppendString） */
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
bool AppendChar(SString *S, char ch) {
    if (S->length == MAX_STR_LEN) {
        return false;
    }
    S->ch[++S->length] = ch;
    return true;
}

bool AppendString(SString *S, const SString *T) {
    if (S->length + T->length > MAX_STR_LEN) {
        return false;
    }
    int n = T->length; // 先记录原长度，也允许把 S 追加到自身。
    for (int j = 1; j <= n; ++j) {
        S->ch[++S->length] = T->ch[j];
    }
    return true;
}

bool ReplaceAll(SString *result, const SString *S,
                const SString *T, const SString *V) {
    if (result == NULL || S == NULL || T == NULL || V == NULL ||
        T->length == 0) {
        return false;
    }
    SString temp;
    temp.length = 0;
    int pos = 1;
    while (pos <= S->length) {
        bool matched = T->length <= S->length - pos + 1;
        for (int j = 1; matched && j <= T->length; ++j) {
            if (S->ch[pos + j - 1] != T->ch[j]) {
                matched = false;
            }
        }
        if (matched) {
            if (!AppendString(&temp, V)) { return false; }
            pos += T->length;
        } else {
            if (!AppendChar(&temp, S->ch[pos])) { return false; }
            ++pos;
        }
    }
    CopyValidChars(result, &temp);
    return true;
}

/* ---- 驱动：'aaaa' 里把 'aa' 换成 'b' → 'bb'；'aaa' 则是 'ba' ---- */
static void Show(const char *label, const SString *S) {
    int i;
    printf("%s='", label);
    for (i = 1; i <= S->length; ++i) printf("%c", S->ch[i]);
    printf("' length=%d\n", S->length);
}
static void Fill(SString *S, const char *text) {
    int i;
    S->length = 0;
    for (i = 0; text[i] != 0; ++i) { S->ch[i + 1] = text[i]; S->length += 1; }
}

int main(void) {
    SString S;
    SString T;
    SString V;
    SString out;
    Fill(&S, "aaaa");
    Fill(&T, "aa");
    Fill(&V, "b");
    if (ReplaceAll(&out, &S, &T, &V)) Show("aaaa -aa-> b", &out);

    Fill(&S, "aaa");
    if (ReplaceAll(&out, &S, &T, &V)) Show("aaa -aa-> b", &out);
    return 0;
}
