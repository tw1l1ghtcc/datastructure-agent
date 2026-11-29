import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isWorkbenchAlgorithm } from '../frontend/src/features/workbench/workbench-algorithms.js';
import { customSample } from '../frontend/src/features/custom-code/samples.js';

/**
 * 学习笔记里的「在工作台运行这段代码」链接
 *
 * 规矩（用户 2026-11-26）：**笔记里有什么代码，才跳转** —— 学习笔记的代码块只能链到
 * 真实存在的目标：主菜单算法（含示例库 `plus:` 案例）或已登记的自定义代码样例；
 * 不许为了放链接去自造样例。
 *
 * 第 5、6 章：先看主界面/示例库里有没有现成或相似的演示项（树遍历、线索化、哈夫曼、
 * 并查集、图的遍历/MST/最短路/拓扑、表达式 DAG、关键路径），没有的才落成自定义代码样例
 * （ch5-* / ch6-*），这些样例必须在自定义代码里真能编译运行，见 tests/custom-samples.test.mjs。
 *
 * 第 7、8 章（本轮）：查找类（顺序/折半/分块/BST/AVL/红黑/B 树/B+ 树/哈希）与十种内排序
 * 在主界面，基数/计数排序、二叉堆、败者树在示例库，多路归并/置换-选择/最佳归并树在示例库章节
 * —— 全都有现成目标，先链它们；只有主界面**不演示的操作**才落成自定义样例：
 *   ch7-bst-delete（BST 删除）、ch7-avl（AVL 删除与再平衡）、
 *   ch8-index-dedup（间接排序查重）、ch8-quickselect（第 k 小 / TopK）。
 *
 * 本机跑不了 `npm run build:notes`（没有 katex/marked），笔记 HTML 是手改同步的，
 * 所以这里把两件事一起锁死：
 *   ① 每条 `#workbench?…` 都必须能通过构建期同一套校验（算法白名单 + 样例存在）；
 *   ② md 与生成 HTML 的链接必须一一对应（手改同步不许漂）。
 */

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const NOTES_MD = ROOT + 'content/notes/';
const NOTES_HTML = ROOT + 'frontend/assets/notes/';

const linksInHTML = (html) => [...html.matchAll(/href="#workbench\?([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const linksInMD = (md) => [...md.matchAll(/\]\(#workbench\?([^)]+)\)/g)].map((m) => m[1]);

const validQuery = (query) => {
  const params = new URLSearchParams(query);
  const algorithm = params.get('algorithm');
  const sample = params.get('sample');
  const sampleOk = !sample || (algorithm === 'custom-array' && Boolean(customSample(sample)));
  return Boolean(isWorkbenchAlgorithm(algorithm)) && sampleOk;
};

test('每条「在工作台运行」链接都指向真实目标（算法白名单 + 自定义样例存在）', async () => {
  const files = (await readdir(NOTES_HTML)).filter((name) => name.endsWith('.html'));
  assert.ok(files.length >= 8, '笔记单元偏少：' + files.length);
  const broken = [];
  let total = 0;
  for (const file of files) {
    const html = await readFile(NOTES_HTML + file, 'utf8');
    for (const query of linksInHTML(html)) {
      total += 1;
      if (!validQuery(query)) broken.push(file + ' → ' + query);
    }
  }
  assert.ok(total >= 18, '链接偏少（第二章/第四章/第三章都该有）：' + total);
  assert.deepEqual(broken, [], '有链到不存在目标的链接：\n' + broken.join('\n'));
});

test('第二至第八章的笔记都挂了「运行这段代码」链接，而且链的是已有案例', async () => {
  const expectations = {
    'linear-list': {
      /* 只给关键学习点挂链接：示例库 5 条 + 自制单功能样例 4 条 */
      min: 9,
      must: [
        'algorithm=plus:e/array-list-reverse',        // 顺序表逆置
        'algorithm=plus:e/array-list-delete-range',   // 顺序表区间删除
        'algorithm=plus:e/singly-linked-list-insert', // 单链表插入
        'algorithm=plus:e/singly-linked-list-delete', // 单链表删除
        'algorithm=plus:e/singly-linked-list-reverse',// 单链表逆置
        'algorithm=plus:e/kth-from-end',              // 倒数第 k 个
        'sample=ch2-sqlist-insert',                   // 顺序表插入（移动方向）
        'sample=ch2-dlist-insert-after',              // 双链表后插
        'sample=ch2-dlist-delete-node',               // 双链表删除已知结点
        'sample=ch2-clist-empty',                     // 循环单链表判空
      ],
    },
    'string': {
      /* 示例库 5 条 + 自制单功能样例 4 条 */
      min: 9,
      must: [
        'algorithm=plus:f/naive-string-match',        // BF
        'algorithm=plus:f/kmp',                       // next / KMP / nextval
        'sample=ch4-substring',                       // 连接与求子串
        'sample=ch4-string-insert',                   // 串插入与删除
        'sample=ch4-string-replace',                  // 非重叠替换
        'sample=ch4-heap-string',                     // 堆分配串
      ],
    },
    'tree': {
      /* 第 5 章：现有的树遍历/线索化/哈夫曼/并查集直接链主界面，其余链自制样例 */
      min: 25,
      must: [
        'algorithm=binary-tree-preorder',             // 递归遍历
        'algorithm=binary-tree-inorder',
        'algorithm=binary-tree-postorder',
        'algorithm=binary-tree-level-order',          // 层序遍历
        'algorithm=binary-tree-mirror',               // 镜像（示例库）
        'algorithm=binary-tree-reconstruction',       // 重建
        'algorithm=threaded-binary-tree',             // 线索二叉树
        'algorithm=tree-forest-conversion',           // 树、森林与二叉树转换
        'algorithm=tree-forest-traversal',            // 树与森林的遍历
        'algorithm=huffman-coding',                   // 哈夫曼
        'algorithm=union-find',                       // 并查集
        'sample=ch5-sqtree-index',                    // 顺序存储
        'sample=ch5-bilink-build',                    // 二叉链表/三叉链表
        'sample=ch5-iterative-traverse',              // 非递归遍历
        'sample=ch5-tree-stats',                      // 求高与计数
        'sample=ch5-complete-check',                  // 完全二叉树判定
        'sample=ch5-lca',                             // 最近公共祖先
        'sample=ch5-preorder-build',                  // 带空标记先序建树
        'sample=ch5-parent-array',                    // 双亲表示法
      ],
    },
    'graph': {
      /* 第 6 章：遍历/最小生成树/最短路/拓扑链主界面，存储结构与判环等链自制样例 */
      min: 18,
      must: [
        'algorithm=bfs',
        'algorithm=dfs',
        'algorithm=prim',
        'algorithm=kruskal',
        'algorithm=dijkstra',
        'algorithm=floyd',
        'algorithm=topological-sort',
        'algorithm=strongly-connected',               // 强连通（示例库）
        'algorithm=plus:f/expression-dag',            // 表达式 DAG
        'algorithm=plus:f/critical-path',             // 关键路径
        'sample=ch6-adjmatrix',                       // 邻接矩阵
        'sample=ch6-adjlist',                         // 邻接表
        'sample=ch6-cycle-detect',                    // DFS 判环
        'sample=ch6-dag-relax',                       // DAG 松弛
      ],
    },
    'search': {
      /* 第 7 章：查找类算法主界面全都有（顺序/折半/分块/BST/AVL/红黑/B树/B+树/哈希），
         开头「无序表逐项查找」「哨兵查找」两条已删（连续三条都链同一个顺序查找太重复，用户 2026-11-30），
         只有"BST 删除"和"AVL 删除"这两个工作台不演示的操作落成自制样例。
         红黑树删除、B 树删除这两段**故意不挂链接**：主界面根本不演示删除，点过去只会看到插入/分裂，
         差异太大反而不如让人安心读代码（用户 2026-11-30：差异太大就直接不要了）。 */
      min: 18,
      must: [
        'algorithm=linear-search',                    // 顺序查找（逐项 / 哨兵 / 有序表提前失败）
        'algorithm=binary-search',                    // 折半查找与下界
        'algorithm=block-search',                     // 分块查找
        'algorithm=binary-search-tree',               // 二叉排序树（查找/插入）
        'sample=ch7-bst-delete',                      // BST 删除三种结构情况（工作台不支持删除）
        'algorithm=avl-tree',                         // AVL 旋转与插入
        'sample=ch7-avl',                             // AVL 删除与向上继续平衡
        'algorithm=red-black-tree',                   // 红黑树
        'algorithm=b-tree',                           // B 树
        'algorithm=b-plus-tree',                      // B+ 树
        'algorithm=hash-linear-probing',              // 线性探测
        'algorithm=hash-chaining',                    // 链地址法
      ],
    },
    'sort': {
      /* 第 8 章：十种内排序主界面都有，基数/计数在示例库（plus:e/…），
         开头「直接插入」「折半插入」两条已按用户要求删掉（与第 7 章统一：链接从中段开始挂），
         多路归并/败者树/置换-选择/最佳归并树在示例库章节，
         只有"间接排序+查重"和"第 k 小（快速选择）"没有演示项，落成自制样例。
         三路划分（主界面只演示单枢轴两路划分）与归并趟数（纯算术公式，没有对应结构）不挂链接。 */
      min: 15,
      must: [
        'algorithm=quick-sort',
        'algorithm=shell-sort',
        'algorithm=bubble-sort',
        'algorithm=quick-sort',                       // 划分 / 只递归短区间 / 三路划分
        'algorithm=selection-sort',
        'algorithm=heap-sort',                        // 下滤与线性建堆
        'algorithm=binary-heap',                      // 大根堆插删改（示例库）
        'algorithm=merge-sort',                       // 两路归并与自底向上
        'algorithm=plus:e/radix-sort',                // 基数排序（示例库）
        'algorithm=plus:e/counting-sort',             // 计数排序（示例库）
        'sample=ch8-index-dedup',                     // 间接排序与查重（工作台没有）
        'sample=ch8-quickselect',                     // 第 k 小 / TopK（工作台没有）
        'algorithm=multiway-merge',                   // 归并趟数与多文件归并
        'algorithm=loser-tree',                       // 败者树（示例库）
        'algorithm=replacement-selection',            // 置换-选择
        'algorithm=optimal-merge-tree',               // 最佳归并树
      ],
    },
  };
  for (const [unit, rule] of Object.entries(expectations)) {
    const html = await readFile(NOTES_HTML + unit + '.html', 'utf8');
    const links = linksInHTML(html);
    assert.ok(links.length >= rule.min, unit + ' 的运行链接偏少：' + links.length);
    /* 按**参数边界**比：`sample=ch2-slist` 不能靠 `sample=ch2-slist-build` 蒙过去 */
    const has = (needle) => links.some((link) => new RegExp('(?:^|[&?])' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:&|$)').test(link));
    for (const needle of rule.must) assert.ok(has(needle), unit + ' 缺少链接：' + needle);
  }
});

test('md 与生成 HTML 的链接一一对应（构建跑不了时手改也得同步）', async () => {
  const units = ['linear-list', 'string', 'stack-queue-array', 'tree', 'graph', 'search', 'sort'];
  for (const unit of units) {
    const md = await readFile(NOTES_MD + unit + '.md', 'utf8');
    const html = await readFile(NOTES_HTML + unit + '.html', 'utf8');
    const fromMD = linksInMD(md).map((query) => query.trim());
    const fromHTML = linksInHTML(html);
    assert.deepEqual(fromHTML.slice().sort(), fromMD.slice().sort(),
      unit + '：md 与 HTML 的链接对不上\nmd  : ' + fromMD.join(' | ') + '\nhtml: ' + fromHTML.join(' | '));
  }
});
