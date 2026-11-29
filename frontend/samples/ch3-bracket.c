/* 第 3 章 3.3.1 · 括号匹配（栈的应用）
 * 为了让"自定义代码"的整数子集能跑，把括号编码成整数：1=(  2=)  3=[  4=]
 * 输出 1 表示匹配成功，0 表示失败。
 * 待检查的括号序列直接按位写进 token，不另开数组：
 * 这样这段程序只有"栈"一个结构，可视化就是一张线性结构视图（与主菜单同一套）。 */
#include <stdio.h>

int main(void) {
  int stack[8];
  int top = 0;
  int ok = 1;
  int i = 0;
  int n = 4;

  while (i < n && ok == 1) {
    int token = 0;
    if (i == 0) token = 1;   /* ( */
    if (i == 1) token = 3;   /* [ */
    if (i == 2) token = 4;   /* ] */
    if (i == 3) token = 2;   /* ) */

    if (token == 1 || token == 3) {
      stack[top] = token;
      top = top + 1;
    } else {
      if (top == 0) {
        ok = 0;
      } else {
        int left = stack[top - 1];
        top = top - 1;
        if (token == 2 && left != 1) ok = 0;
        if (token == 4 && left != 3) ok = 0;
      }
    }
    i = i + 1;
  }
  if (top != 0) ok = 0;

  printf("match=%d\n", ok);
  return 0;
}
