/* 第 8 章 8.6.2 · 间接排序与排序后的查重
 * 与笔记「间接排序与排序后的查重函数」一致：
 *   ① 不动原数组，只排**下标数组**（index[i] 是"第 i 小元素在 a 里的位置"）——
 *      记录很大或不能搬动时用它，代价是多一个下标数组；
 *   ② 排好序以后，相同的键就挨在一起，扫一遍相邻两项就能查重（不算重，只报第一对）。
 * 排序用插入法，并且只在 `a[index[j]] > key` 时才后移 —— 相等不交换，所以是**稳定**的。
 * 数组下标与键都是普通 int，没有指针，插桩可以完整看到每次比较与搬动。 */
#include <stdio.h>
#include <stdbool.h>

// 按下标里的值做插入排序：稳定，只改 index[]，a[] 原样不动
void StableIndexSort(int a[], int index[], int n) {
    int i = 0;
    int j = 0;
    int slot = 0;
    int value = 0;
    for (i = 1; i < n; ++i) {
        slot = index[i];
        value = a[slot];
        j = i - 1;
        while (j >= 0 && a[index[j]] > value) {
            index[j + 1] = index[j];
            --j;
        }
        index[j + 1] = slot;
    }
}

// 排序后的查重：相邻两项键相等就是重复；返回第一对的位置（下标数组里的位置）
bool FindDuplicateAfterSort(int a[], int index[], int n, int *first, int *second) {
    int k = 0;
    for (k = 0; k + 1 < n; ++k) {
        if (a[index[k]] == a[index[k + 1]]) {
            *first = index[k];
            *second = index[k + 1];
            return true;
        }
    }
    return false;
}

// 再扫一遍，把重复的键值全部报出来（同一组重复只报一次）
void ReportAllDuplicates(int a[], int index[], int n) {
    int k = 0;
    int shown = 0;
    for (k = 0; k + 1 < n; ++k) {
        if (a[index[k]] != a[index[k + 1]]) {
            continue;
        }
        if (shown > 0 && a[index[k]] == shown) {
            continue;
        }
        shown = a[index[k]];
        printf("重复键 %d（原位置 %d 与 %d）\n", shown, index[k], index[k + 1]);
    }
}

int main(void) {
    int a[6] = {5, 3, 5, 1, 9, 3};
    int index[6] = {0, 1, 2, 3, 4, 5};
    int first = -1;
    int second = -1;
    int k = 0;
    bool found = false;

    StableIndexSort(a, index, 6);
    printf("用下标数组读出来的有序序列：");
    for (k = 0; k < 6; ++k) {
        printf("%d ", a[index[k]]);
    }
    printf("\n原数组没有动：");
    for (k = 0; k < 6; ++k) {
        printf("%d ", a[k]);
    }
    printf("\n");

    found = FindDuplicateAfterSort(a, index, 6, &first, &second);
    printf("查重结果：%s\n", found ? "有重复" : "无重复");
    if (found) {
        printf("第一对在原数组的位置 %d 与 %d，键都是 %d\n", first, second, a[first]);
    }
    ReportAllDuplicates(a, index, 6);
    return 0;
}
