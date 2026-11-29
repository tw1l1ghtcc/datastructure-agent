/* 第 5 章 5.2.2 · 二叉树的顺序存储（位置编号与空位空洞）
 * InitSeqBiTree / SeqGet / SeqSet / SeqDeleteSubtree 与笔记这一段一致；
 * 唯一的改写：笔记把 data / used 放在 SeqBiTree 结构体里，这里改成两个平行数组传参
 * （带数组成员的结构体目前整体 dump 不了，改成平行数组才看得见每一格的变化）。
 * 驱动：按编号放结点（含空位）→ 读回双亲与孩子 → 删掉一棵子树看空洞。
 *
 * // @ds tree: data, used, base=1, n=16
 *   上一行是**结构标注**：告诉引擎这两个数组按完全二叉树存树 —— data 是值、used 标记哪些位置有结点。
 *   base=1 表示 1 号位当根（孩子是 2i / 2i+1），n=16 是数组实际格子数（插桩只采样前面若干格）。
 *   顺序存储在事件层就是两个普通数组，没有指针关系可查，所以这里显式声明；
 *   声明之后引擎会多画一张树形层。不声明就只画数组（引擎不猜结构）。
 */
#include <stdio.h>

enum { MAX_TREE_NODES = 15 };

void InitSeqBiTree(char data[], int used[]) {
    int i;
    for (i = 0; i <= MAX_TREE_NODES; ++i) {
        data[i] = '?';
        used[i] = 0;
    }
}

int SeqGet(char data[], int used[], int i, char *out) {
    if (out == NULL || i < 1 || i > MAX_TREE_NODES || !used[i]) {
        return 0;
    }
    *out = data[i];
    return 1;
}

int SeqSet(char data[], int used[], int i, char value) {
    if (i < 1 || i > MAX_TREE_NODES) {
        return 0;
    }
    // 除根外，所在位置的双亲必须存在。
    if (i > 1 && !used[i / 2]) {
        return 0;
    }
    data[i] = value;
    used[i] = 1;
    return 1;
}

void SeqDeleteSubtree(char data[], int used[], int i) {
    if (i < 1 || i > MAX_TREE_NODES || !used[i]) {
        return;
    }
    if (i <= MAX_TREE_NODES / 2) {
        SeqDeleteSubtree(data, used, 2 * i);
    }
    if (i <= (MAX_TREE_NODES - 1) / 2) {
        SeqDeleteSubtree(data, used, 2 * i + 1);
    }
    used[i] = 0;
}

/* ---- 驱动：1 号是根，2i / 2i+1 是左右孩子 ---- */
int main(void) {
    char data[MAX_TREE_NODES + 1];
    int used[MAX_TREE_NODES + 1];
    char left = 0;
    char right = 0;
    char parent = 0;

    InitSeqBiTree(data, used);

    SeqSet(data, used, 1, 'A');
    SeqSet(data, used, 2, 'B');
    SeqSet(data, used, 4, 'D');
    SeqSet(data, used, 5, 'E');
    SeqSet(data, used, 3, 'C');
    SeqSet(data, used, 7, 'G');

    SeqGet(data, used, 4, &left);
    SeqGet(data, used, 5, &right);
    SeqGet(data, used, 2, &parent);
    printf("B 的孩子 %c %c，双亲 %c\n", left, right, parent);

    SeqDeleteSubtree(data, used, 3);
    printf("删掉 C 这棵子树后 used[3]=%d used[7]=%d\n", used[3], used[7]);
    printf("空位与字符无关：data[3]=%d used[3]=%d\n", (int)data[3], used[3]);
    return 0;
}
