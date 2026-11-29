/* 第 3 章 3.3.4 · 队列在层次遍历中的应用
 * 这里用"数组存完全二叉树"的最简形态：下标 i 的孩子是 2i+1 与 2i+2。
 * 用队列（数组 + 头尾指针）按层访问，输出访问顺序。 */
#include <stdio.h>

int main(void) {
  int tree[7];
  int n = 7;
  int queue[8];
  int head = 0;
  int tail = 0;

  tree[0] = 1;
  tree[1] = 2;
  tree[2] = 3;
  tree[3] = 4;
  tree[4] = 5;
  tree[5] = 6;
  tree[6] = 7;

  queue[tail] = 0;
  tail = tail + 1;

  while (head < tail) {
    int index = queue[head];
    head = head + 1;
    printf("%d ", tree[index]);

    int left = index * 2 + 1;
    int right = index * 2 + 2;
    if (left < n) {
      queue[tail] = left;
      tail = tail + 1;
    }
    if (right < n) {
      queue[tail] = right;
      tail = tail + 1;
    }
  }
  printf("\n");
  return 0;
}
