/* 第 3 章 3.3.2 · 中缀转后缀，再用后缀求值（两个栈的应用）
 * 编码：正数＝操作数；-1=+  -2=-  -3=*  -4=/  -5=(  -6=)
 * 这里算 3 + 5 * 2，期望后缀 3 5 2 * +，结果 13。 */
int prec(int op) {
  if (op == -1 || op == -2) return 1;
  if (op == -3 || op == -4) return 2;
  return 0;
}

#include <stdio.h>

int main(void) {
  int infix[5];
  int n = 5;
  int ops[8];
  int top = 0;
  int post[8];
  int pn = 0;
  int values[8];
  int vn = 0;
  int i = 0;
  int j = 0;

  infix[0] = 3;
  infix[1] = -1;   /* + */
  infix[2] = 5;
  infix[3] = -3;   /* * */
  infix[4] = 2;

  /* 第一遍：中缀 → 后缀（运算符栈） */
  while (i < n) {
    int token = infix[i];
    if (token > 0) {
      post[pn] = token;
      pn = pn + 1;
    } else if (token == -5) {
      ops[top] = token;
      top = top + 1;
    } else if (token == -6) {
      while (top > 0 && ops[top - 1] != -5) {
        post[pn] = ops[top - 1];
        pn = pn + 1;
        top = top - 1;
      }
      if (top > 0) top = top - 1;
    } else {
      while (top > 0 && ops[top - 1] != -5 && prec(ops[top - 1]) >= prec(token)) {
        post[pn] = ops[top - 1];
        pn = pn + 1;
        top = top - 1;
      }
      ops[top] = token;
      top = top + 1;
    }
    i = i + 1;
  }
  while (top > 0) {
    post[pn] = ops[top - 1];
    pn = pn + 1;
    top = top - 1;
  }

  /* 第二遍：后缀求值（操作数栈） */
  j = 0;
  while (j < pn) {
    int token = post[j];
    if (token > 0) {
      values[vn] = token;
      vn = vn + 1;
    } else {
      int b = values[vn - 1];
      int a = values[vn - 2];
      vn = vn - 2;
      if (token == -1) values[vn] = a + b;
      else if (token == -2) values[vn] = a - b;
      else if (token == -3) values[vn] = a * b;
      else values[vn] = a / b;
      vn = vn + 1;
    }
    j = j + 1;
  }

  printf("postfix_len=%d\n", pn);
  printf("value=%d\n", values[0]);
  return 0;
}
