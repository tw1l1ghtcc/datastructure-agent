/**
 * samples.js -- 「自定义代码」的示例库
 *
 * 两类示例，覆盖两条链路：
 *   mode:'program'   整程序（含 main）→ 引擎真编译 + 插桩 → 折叠成 layers → plus 渲染器
 *   mode:'function'  只写函数体（void f(int a[], int n)）→ 自动补 main 夹具 → 数组步骤
 *
 * 网上样例的来源都写在 `source` 里，文件本体放在 `frontend/samples/`（**verbatim，未改动**），
 * 测试会用 sha256 钉住"没被改过"这件事。
 */

export const CUSTOM_SAMPLES = Object.freeze([
  {
    id: 'web-ll-iitg',
    title: '单链表全操作（IIT Guwahati CS1109 课程代码）',
    language: 'c',
    mode: 'program',
    path: '/samples/ll-iitg.c',
    source: 'https://fac.iitg.ac.in/asahu/cs1109-25e/DSCode/LL.c',
    note: '322 行整程序：插入/删除/查找/反转/最值，用到 struct、malloc、函数指针、bool。原样使用，未做任何改写。',
    /* 按 **LF 归一化** 后的内容算哈希：行尾随平台变（CRLF/LF）不算"内容被改过"，
       代码本身被改动才算。`.gitattributes` 里也给这个文件加了 -text，避免 git 转行尾。 */
    sha256: 'a1ac75dcb7b915f759cb8f6cb73b5a2f9a279bfac92b1866dfccbc80e70140aa',
    expect: { families: ['list'], minSteps: 50 },
  },
  {
    id: 'builtin-bubble',
    title: '函数体：冒泡排序（本仓自带，数组链路）',
    language: 'c',
    mode: 'function',
    note: '只写函数，输入数组用上方的「输入数组」框；自动补 main 夹具，按数组逐步回放。',
    code: [
      'void sort(int a[], int n) {',
      '  int i, j, tmp;',
      '  for (i = 0; i < n - 1; i++) {',
      '    for (j = 0; j < n - 1 - i; j++) {',
      '      if (a[j] > a[j + 1]) {',
      '        tmp = a[j];',
      '        a[j] = a[j + 1];',
      '        a[j + 1] = tmp;',
      '      }',
      '    }',
      '  }',
      '}',
    ].join('\n'),
    expect: { families: ['array'], minSteps: 10 },
  },
  /* ---- 笔记里**关键学习点**的代码段：一个样例只演示**一个**代码段，不把多个功能拼在一起 ---- */
  {
    id: 'ch2-sqlist-insert',
    title: '第 2 章 2.2.2 顺序表插入（移动方向）',
    language: 'cpp',
    mode: 'program',
    path: '/samples/ch2-sqlist-insert.cpp',
    note: 'SQ_CAPACITY / SqList 类型照抄自 2.2.1，本段的 SqInsert 原样；驱动只在中间与尾部各插一次。',
    expect: { families: ['array'], minSteps: 20 },
  },
  {
    id: 'ch2-dlist-insert-after',
    title: '第 2 章 2.3.3 双链表后插',
    language: 'c',
    mode: 'program',
    path: '/samples/ch2-dlist-insert-after.c',
    note: 'DInsertAfter 原样；驱动连插两个结点，并检查 prior 回指是否正确。',
    expect: { families: ['list'], minSteps: 15 },
  },
  {
    id: 'ch2-dlist-delete-node',
    title: '第 2 章 2.3.3 双链表删除已知结点',
    language: 'c',
    mode: 'program',
    path: '/samples/ch2-dlist-delete-node.c',
    note: 'DDeleteNode 原样；只给中间结点的指针直接删，不必再找前驱。',
    expect: { families: ['list'], minSteps: 15 },
  },
  {
    id: 'ch2-clist-empty',
    title: '第 2 章 2.3.4 循环单链表判空',
    language: 'c',
    mode: 'program',
    path: '/samples/ch2-clist-empty.c',
    note: 'InitCLinkList / CListEmpty / CListLength 原样（LNode、NewLNode 照抄自 2.3.1）；看尾结点指回头结点后长度与判空的变化。',
    expect: { families: ['list'], minSteps: 15 },
  },
  {
    id: 'ch4-substring',
    title: '第 4 章 4.1.2 连接与求子串',
    language: 'c',
    mode: 'program',
    path: '/samples/ch4-substring.c',
    note: 'SString 与 CopyValidChars 照抄自本章开头，StrConcat / SubString 原样；驱动只演示位序 2 取长 3 与两段连接。',
    expect: { families: ['array'], minSteps: 20 },
  },
  {
    id: 'ch4-string-insert',
    title: '第 4 章 4.1.2 串插入与删除',
    language: 'c',
    mode: 'program',
    path: '/samples/ch4-string-insert.c',
    note: 'StrInsert / StrDelete 原样；ace 插 bd 得 abdce，再删回 ace。',
    expect: { families: ['array'], minSteps: 20 },
  },
  {
    id: 'ch4-string-replace',
    title: '第 4 章 4.1.2 非重叠替换',
    language: 'c',
    mode: 'program',
    path: '/samples/ch4-string-replace.c',
    note: 'AppendChar / AppendString / ReplaceAll 原样（同一代码段内）；aaaa 换 aa→b 得 bb，aaa 得 ba。',
    expect: { families: ['array'], minSteps: 20 },
  },
  {
    id: 'ch4-heap-string',
    title: '第 4 章 4.1.3 堆分配串',
    language: 'c',
    mode: 'program',
    path: '/samples/ch4-heap-string.c',
    note: 'HString 与 Init/Destroy/HAssign/HConcat 原样（同一代码段）；每次赋值与连接都重新申请空间。',
    expect: { families: ['array'], minSteps: 20 },
  },
  /* ---- 第 3 章笔记里的代码：放进「自定义代码」直接运行分析 ---- */
  {
    id: 'ch3-bracket',
    title: '第 3 章 3.3.1 括号匹配（栈的应用）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch3-bracket.c',
    note: '把括号编码成整数（1=( 2=) 3=[ 4=]）以走整数子集；输出 match=1 表示匹配成功。',
    expect: { families: ['array'], minSteps: 10 },
  },
  {
    id: 'ch3-expression',
    title: '第 3 章 3.3.2 中缀转后缀 + 后缀求值',
    language: 'c',
    mode: 'program',
    path: '/samples/ch3-expression.c',
    note: '运算符栈与操作数栈配合；算 3+5*2，输出后缀长度与结果 13。',
    expect: { families: ['array'], minSteps: 20 },
  },
  {
    id: 'ch3-level-order',
    title: '第 3 章 3.3.4 队列在层次遍历中的应用',
    language: 'c',
    mode: 'program',
    path: '/samples/ch3-level-order.c',
    note: '数组存完全二叉树（下标 i 的孩子是 2i+1 / 2i+2），队列按层访问并打印访问顺序。',
    expect: { families: ['array'], minSteps: 10 },
  },
  {
    id: 'ch3-sparse-transpose',
    title: '第 3 章 3.4.4 稀疏矩阵三元组转置',
    language: 'c',
    mode: 'program',
    path: '/samples/ch3-sparse-transpose.c',
    note: '三个数组存 (row, col, value)，按原矩阵的列依次扫描完成转置。',
    expect: { families: ['array'], minSteps: 10 },
  },
  /* ---- 第 5 章树与二叉树笔记里的代码：没有现成演示项的，放进「自定义代码」直接运行 ---- */
  {
    id: 'ch5-sqtree-index',
    title: '第 5 章 5.2.2 二叉树的顺序存储（位置编号与空洞）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-sqtree-index.c',
    note: '2i 与 2i+1 定双亲孩子，used 标记区分空位与空字符；data / used 由结构体成员改成两个平行数组（带数组成员的结构体 dump 不了）。'
      + '源码里的 `// @ds tree: data, used, base=1, n=16` 让引擎按完全二叉树多画一张树形层（顺序存储在事件层只是两个普通数组）。',
    expect: { families: ['array', 'tree'], minSteps: 60 },
  },
  {
    id: 'ch5-bilink-build',
    title: '第 5 章 5.2.2 二叉链表与三叉链表（建树、查找、插删）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-bilink-build.c',
    note: '先序查找、改值、只在空孩子插叶、删整棵子树；结点指针写成 BiNode *（用指针别名声明变量时插桩版本编译不过）。',
    expect: { families: ['tree'], minSteps: 60 },
  },
  {
    id: 'ch5-iterative-traverse',
    title: '第 5 章 5.3.1 非递归遍历（显式栈：先序、中序、单栈后序）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-iterative-traverse.c',
    note: '树与栈都用整数数组：先序出栈即访问、中序一路向左压栈、后序靠"上一次访问的下标"判断左右是否都走完。',
    expect: { families: ['array'], minSteps: 120 },
  },
  {
    id: 'ch5-tree-stats',
    title: '第 5 章 5.3.1 求高、计数与结构比较',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-tree-stats.c',
    note: 'BiHeight / BiCount / BiLeaves / SameShape 原样；镜像那一支见主界面的「二叉树镜像」。',
    expect: { families: ['tree'], minSteps: 120 },
  },
  {
    id: 'ch5-complete-check',
    title: '第 5 章 5.3.1 完全二叉树的层序判定',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-complete-check.c',
    note: '层序入队，见过空位之后又冒出真结点就不是完全二叉树；树与队列都用整数数组。',
    expect: { families: ['array'], minSteps: 60 },
  },
  {
    id: 'ch5-lca',
    title: '第 5 章 5.3.1 祖先路径与最近公共祖先',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-lca.c',
    note: '先各自从根拉一条路径，再从根开始比到第一个分叉；路径里存的是下标而不是结点地址。',
    expect: { families: ['array'], minSteps: 80 },
  },
  {
    id: 'ch5-preorder-build',
    title: '第 5 章 5.3.1 带空标记的先序序列建树',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-preorder-build.c',
    note: '读到 -1 就退回，结点存在 value / left / right 三个平行数组里，pos 是"序列读到哪了"。',
    expect: { families: ['array'], minSteps: 80 },
  },
  {
    id: 'ch5-parent-array',
    title: '第 5 章 5.4.1 双亲表示法（查找方向与删除子树）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch5-parent-array.c',
    note: 'parent[i]=-1 根、-2 空位：找双亲 O(1)、找孩子扫全表，删除子树逐层标空位。',
    expect: { families: ['array'], minSteps: 40 },
  },
  /* ---- 第 6 章图笔记里的代码 ---- */
  {
    id: 'ch6-adjmatrix',
    title: '第 6 章 6.2.1 邻接矩阵（边操作、顶点增删与度）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch6-adjmatrix.c',
    note: '二维数组存边，无向图一条边写两个位置；删顶点把最后一行一列搬过来再缩 count。vex / edge 由结构体成员改成两个数组。'
      + '方阵 + 字符顶点名数组会被自动认成图（不需要声明），走主界面同一个图视图。',
    expect: { families: ['matrix', 'array', 'graph'], minSteps: 80 },
  },
  {
    id: 'ch6-adjlist',
    title: '第 6 章 6.2.2 邻接表（插边、查边、删边与出度）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch6-adjlist.c',
    note: '顶点表换成每个顶点一个链头变量（顶点数组里的指针成员 dump 不出来），边结点结构与释放逻辑不变。'
      + '源码里的 `// @ds graph: heads = hA, hB, hC, hD` 让引擎把四条边链合成一张图（顶点 = 链头，边 = 链里存的目标下标），'
      + '和主界面的图视图同一套画法；不声明就只会画出其中一条链。',
    expect: { families: ['list', 'graph'], minSteps: 40 },
  },
  {
    id: 'ch6-cycle-detect',
    title: '第 6 章 6.3.3 DFS 判环（有向图三色标记）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch6-cycle-detect.c',
    note: '0 未访问、1 在栈上、2 已完成；DFS 遇到颜色为 1 的邻居就说明回到了栈上，有环。'
      + '源码里的 `// @ds graph: edge` 让引擎按邻接矩阵折出图（顶点 0~3），走主界面同一个图视图。',
    expect: { families: ['matrix', 'array', 'graph'], minSteps: 60 },
  },
  {
    id: 'ch6-dag-relax',
    title: '第 6 章 6.4.4 DAG 上的最短 / 最长路径松弛',
    language: 'c',
    mode: 'program',
    path: '/samples/ch6-dag-relax.c',
    note: '先拓扑排序拿次序，再沿每条边松弛一次；longest=0 求最短、1 求最长，只支持 DAG。'
      + '源码里的 `// @ds graph: edge` 让引擎按邻接矩阵折出带权有向图（顶点 0~4，格子值即边权）。',
    expect: { families: ['matrix', 'array', 'graph'], minSteps: 200 },
  },
﻿  /* ---- 第 7 章查找笔记里的代码（主界面没有对应演示的两段：BST 删除、AVL 旋转与删除） ---- */
  {
    id: 'ch7-bst-delete',
    title: '第 7 章 7.3.1 二叉排序树的删除（三种结构情况）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch7-bst-delete.c',
    note: '叶子直接摘、单孩子顶替、双孩子用中序后继覆盖再删后继；驱动把三种情况和"键不存在"各走一遍。'
      + '结点指针写成 `BSTNode *`（`BSTree` 这类指针别名声明变量插桩编译不过），走第 5 章同一个树视图。',
    expect: { families: ['tree', 'array'], minSteps: 80 },
  },
  {
    id: 'ch7-avl',
    title: '第 7 章 7.3.2 平衡二叉树（四种旋转、高度维护、插入与删除再平衡）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch7-avl.c',
    note: 'LL / RR 用单旋、LR / RL 用双旋，每段各搭一棵小树；最后一段做"插入逐层更新高度"与'
      + '"删除后沿返回路径继续平衡"。高度是 int 成员，结点没有数组成员，所以能完整 dump 出树形。',
    expect: { families: ['tree', 'array'], minSteps: 200 },
  },
  /* ---- 第 8 章排序笔记里的代码（主界面没有对应演示的两段：间接排序查重、快速选择） ---- */
  {
    id: 'ch8-index-dedup',
    title: '第 8 章 8.6.2 间接排序与排序后的查重',
    language: 'c',
    mode: 'program',
    path: '/samples/ch8-index-dedup.c',
    note: '只排下标数组（原数组一个元素都不动），再用"有序后相同键相邻"扫一遍查重，报第一对和全部重复键。',
    expect: { families: ['array'], minSteps: 60 },
  },
  {
    id: 'ch8-quickselect',
    title: '第 8 章 8.6.2 第 k 小与 TopK（快速选择）',
    language: 'c',
    mode: 'program',
    path: '/samples/ch8-quickselect.c',
    note: '复用 8.3.2 的挖坑划分，但只往一边收缩：不排整段就能拿到第 k 小；TopK 就是反复取第 i 小。',
    expect: { families: ['array'], minSteps: 200 },
  },
]);

export function customSample(id) {
  return CUSTOM_SAMPLES.find((sample) => sample.id === id) || null;
}

/** 取示例源码：整程序示例从本地静态文件读（保持与网上原件逐字节一致），函数示例用内联文本 */
export async function loadCustomSample(id, fetchImpl = globalThis.fetch) {
  const sample = customSample(id);
  if (!sample) throw new Error('没有这个自定义代码示例：' + id);
  if (sample.mode === 'function') return { ...sample, code: sample.code };
  if (typeof fetchImpl !== 'function') throw new Error('示例需要浏览器环境读取源码文件。');
  const response = await fetchImpl(sample.path);
  if (!response || response.ok === false) throw new Error('读取示例源码失败：' + sample.path);
  const code = await response.text();
  return { ...sample, code };
}
