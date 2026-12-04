# 正式工作台（成员02）

入口为 `frontend/index.html` 与 `/src/app.js`。执行 `npm start` 后打开 `/#workbench`。56 项内置算法共用同一个播放器，KMP 的 `next` 和 `nextval` 分设入口，共 57 个内置入口。

## 输入与运行

- 二分查找接受最多 100 个非递减安全整数，目标值必填。
- 冒泡排序接受最多 24 个安全整数，数组可乱序。
- 自定义代码入口暂时隐藏。菜单和旧链接共用 `algorithm-menu.js` 中的 `customCodeEnabled`，编译和回放实现保留在仓库中。

数组输入可使用中文或英文逗号。二分查找和冒泡排序的数组输入支持空数组、负数和重复值，其他算法以各自输入提示和校验为准。创建运行由 `services/api.js` 统一处理接口错误。

运行包含 `runId`、`sourceVersion`、`sourceLines` 和 `steps`。源码按 `step.lineId` 高亮，二分查找的 `mid=null` 显示为未计算。更改输入、切换算法或重新运行会清空旧播放并隔离迟到响应。「填入示例」填写当前算法的示例输入。

代码面板会随步骤平滑滚动，让高亮行尽量居中，到达源码顶部或底部时停在边界。快速切步以最新高亮行为准。KMP 的两种模式都会横向跟随长串的当前比较位置。系统启用「减少动态效果」时，两处直接定位。「本步解释」随步骤更新，长解释在动画面板内滚动。

## 03动画与唯一播放指针

复用03的createVizWindow（内部createVisualization）与createPlayback；窗口已从原03开发交付恢复并适配正式页面，不自己维护第二套stepIndex。按钮调用prev/next/play/pause/reset；界面移除速度选择，默认1秒/步，底层setSpeed保留，时间轴及起止跳步调用seek；reset停止并返回步骤0，保留当前输入和run。初始步骤由装配层显式同步给全部消费者。输入变化、换run、卸载均销毁旧实例。

键盘仅在动画区处理：左右单步、空格播放/暂停；视口Home自适应取景，时间轴独立处理左右/Home/End并停止冒泡，避免一次跳两步；输入、按钮、链接等控件保留原生按键行为，不重复推进。视口采用白底无背景网格，支持平移缩放、居中取景及窗口全屏；长数组先适配视口再按需放大。桌面/窄屏适配由window.css与宿主workbench.css承担；源码栏330px与动画并排，四变量同排，时间轴在播放按钮右侧，原工作台格子尺寸覆盖已移除。

## 05聊天

推荐问题随算法与当前步骤变化。每次发送时读取所选提示级别，默认第 2 档「理解更新规则」。同一次运行中的追问也可选择不同档位，重试复用原请求档位。

`createAgentChat(container,{embedded:true,onBeforeSend})`挂载原05的共享聊天逻辑；工作台直接调用setContext，隐藏手工运行/步骤输入。ui.js管理五页hash导航、可收起侧栏、「问一步」浮窗及独立学习笔记页。浮窗随「问一步」按钮移动，优先显示在按钮左侧，左侧空间不足时显示在右侧。拖动标题栏可单独调整当前窗口位置。

点击窗口外任意位置、缩小键或Escape均可收起；外部点击继续操作目标控件，不抢焦点。窗口内部点击和拖动不会收起。浮窗收起保留DOM、草稿、历史和进行中的请求，打开不暂停。点击发送先暂停播放。前端为同一运行保留独立conversationId，新问题生成turnId、重试复用原ID；换运行清空会话关联，服务端最多参考最近10轮并限制历史总长度。发送后直接用服务端页面状态/源码/历史调用模型，聊天不再检索知识或展示卡片出处；「学习笔记」按单元独立读取章节；浮窗已移除问答/知识卡选项卡。相同步骤/同一run的迟到回答标注原步骤；换run或输入失效时取消旧问答，旧结果不能写入新运行。独立chat.html仍可单独使用。

## 页面导航

五个视图为catalog/workbench/knowledge/practice/records，分别对应同名hash。切页只改变可见视图，不重建运行、问答或练习实例；同页导航不重复处理。顶部标题、侧栏aria-current与document.title同步；新页标题获得焦点。支持前进/后退及旧练习/知识锚点兼容。切页收起辅导窗；离开工作台暂停播放。笔记读取失败可重试；返回工作台保留源码、步骤和聊天。

## 07挂载与上下文

`createExercises` 装配八章 310 道练习与本机记录，使用 `subscribeStep` 同步工作台上下文。提交前暂停播放，`pagehide` 销毁订阅与异步请求。并查集的工作台入口归第五章，练习归第七章「查找与并查集」。KMP 的运行模式对应两个练习专题。 [练习说明](../exercises/README.md)

- 记录独立挂载点为`#records-mount`；与练习共享同一store，通过onPracticeRequested回到过程练习并选择题目。
- 07挂载点：`#exercise-mount`；外围标题与状态由02维护，07只修改挂载点内部。
- 从 `/src/app.js` 导入 `subscribeStep(listener)`。注册时立即收到当前context（含初始第0步），返回取消订阅函数；之后每次步骤/播放状态变化收到更新。
- context 为 `{runId,algorithm,stepIndex,step,total,playing,sourceVersion}` 或 `null`，其中 `step` 是只读快照。
- document同样广播 `workbench:step` CustomEvent，detail与context一致；动态订阅应优先用subscribeStep，以免漏掉初始状态。
- 输入失效/清空时广播null；07须取消旧异步工作、清理旧运行关联。固定题目context不等于当前run，不能伪称二者实时绑定。
- 挂载点data-run-id/data-step-index仅作当前关联标识，不是另一套权威状态；回收模块时取消订阅。

## 验证

```powershell
npm run check
node --test tests/workbench-input.test.mjs tests/knowledge-retrieval.test.mjs tests/agent-explain.test.mjs tests/agent-provider.test.mjs tests/agent-real-mode.test.mjs
# 本地已有Playwright与Edge，可选设置TEST_PLAYWRIGHT_MODULE
node tests/workbench.browser.mjs
node tests/agent-chat.browser.mjs
node tests/workbench-layout.browser.mjs
node tests/visualization-window.browser.mjs
node tests/workbench-explanation.browser.mjs
```

工作台浏览器验收包括实际启动入口、初始问答上下文、源码/变量/动画同步、键盘、播放/暂停/重置/末步、输入清空、错误提示、迟到响应与旧问答取消、桌面/手机布局。模型测试使用Mock/本地桩，不代表真实模型效果和08独立验收。

侧栏以同一块紫色背景跟随当前导航项滑动，展开与仅图标两种状态均适用。选中项及尺寸来自实际布局，前进后退、侧栏切换和屏幕尺寸变化时同步；首次加载直接定位，系统减少动态效果时不播放过渡。

课程目录从侧栏第一项和品牌入口打开，共有八章、71 个笔记入口。学习笔记按章节生成两级目录，点击标题定位到正文。只有一个小节的大点显示为单行入口。57 个内置工作台入口在对应笔记中提供 `#workbench?algorithm=<算法 ID>` 链接。KMP 的两种模式分别链接到各自的入口。打开同一算法的入口会保留当前运行。
