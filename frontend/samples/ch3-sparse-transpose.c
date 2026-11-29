/* 第 3 章 3.4.4 · 稀疏矩阵的三元组转置
 * 用三个数组存三元组 (row, col, value)，按下标扫描实现转置。 */
#include <stdio.h>

int main(void) {
  int row[5];
  int col[5];
  int value[5];
  int count = 5;
  int trow[5];
  int tcol[5];
  int tvalue[5];
  int rows = 3;
  int cols = 4;
  int t = 0;
  int r = 0;

  row[0] = 0; col[0] = 1; value[0] = 5;
  row[1] = 1; col[1] = 0; value[1] = 7;
  row[2] = 2; col[2] = 3; value[2] = 9;
  row[3] = 0; col[3] = 2; value[3] = 4;
  row[4] = 2; col[4] = 1; value[4] = 6;

  /* 转置：按原矩阵的列（即结果的每一行）依次扫描 */
  while (r < cols) {
    int k = 0;
    while (k < count) {
      if (col[k] == r) {
        trow[t] = col[k];
        tcol[t] = row[k];
        tvalue[t] = value[k];
        t = t + 1;
      }
      k = k + 1;
    }
    r = r + 1;
  }

  printf("converted=%d\n", t);
  printf("last=%d,%d,%d\n", trow[count - 1], tcol[count - 1], tvalue[count - 1]);
  return 0;
}
