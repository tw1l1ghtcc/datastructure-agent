/* 第 8 章 8.6.2 · TopK 与第 k 小：排序之外的选择（快速选择 QuickSelect）
 * 与笔记「TopK与第k小：排序之外的选择」一致：
 *   · 快速选择复用快速排序的**划分**（这里用挖坑法，和 8.3.2 的 PartitionHole 同一套）；
 *   · 划分后枢轴落在它最终的位置 p，只要比较 rank 与 p 就能把问题缩小到一边，
 *     平均 O(n)、最坏 O(n^2)，而且**不需要把整个数组排好**；
 *   · TopK 就是反复取第 1、2、…、k 小（每次只在右侧剩余段里选）。
 * 数组是普通 int，插桩可以完整看到每次划分的落点与区间收缩。 */
#include <stdio.h>
#include <stdbool.h>

// 挖坑法划分：返回枢轴的最终位置
int PartitionHole(int a[], int low, int high) {
    int pivot = a[low];
    int hole = low;
    int scan = high;
    while (hole < scan) {
        while (hole < scan && a[scan] >= pivot) {
            --scan;
        }
        if (hole < scan) {
            a[hole] = a[scan];
            ++hole;
        }
        while (hole < scan && a[hole] <= pivot) {
            ++hole;
        }
        if (hole < scan) {
            a[scan] = a[hole];
            --scan;
        }
    }
    a[hole] = pivot;
    return hole;
}

// 第 rank 小（rank 从 1 开始）：只往一边收缩，不排整段
bool QuickSelect(int a[], int n, int rank, int *out) {
    int low = 0;
    int high = n - 1;
    int target = rank - 1;
    int pivot = 0;
    if (rank < 1 || rank > n) {
        return false;
    }
    while (low <= high) {
        pivot = PartitionHole(a, low, high);
        if (pivot == target) {
            *out = a[pivot];
            return true;
        }
        if (target < pivot) {
            high = pivot - 1;
        } else {
            low = pivot + 1;
        }
    }
    return false;
}

// TopK：反复取第 i 小；每次只在上次落点右边继续选
void TopKSmallest(int a[], int n, int k) {
    int picked = 0;
    int rank = 0;
    int value = 0;
    for (rank = 1; rank <= k; ++rank) {
        picked = 0;
        if (!QuickSelect(a, n, rank, &picked)) {
            printf("第 %d 小取不出来\n", rank);
            continue;
        }
        value = picked;
        printf("第 %d 小 = %d\n", rank, value);
    }
}

int main(void) {
    int a[7] = {7, 2, 6, 3, 5, 1, 4};
    int b[7] = {7, 2, 6, 3, 5, 1, 4};
    int value = 0;
    int k = 0;
    bool ok = false;

    ok = QuickSelect(a, 7, 3, &value);
    printf("第 3 小：%s，值 %d\n", ok ? "找到" : "没找到", value);
    ok = QuickSelect(a, 7, 9, &value);
    printf("第 9 小（越界）：%s\n", ok ? "找到了" : "取不到");

    printf("Top 3：\n");
    TopKSmallest(b, 7, 3);

    // 全部取一遍就等于排好序（对比"排序"与"选择"的关系）
    for (k = 1; k <= 7; ++k) {
        ok = QuickSelect(b, 7, k, &value);
        printf("%d ", ok ? value : -1);
    }
    printf("\n");
    return 0;
}
