# 看懂每一步

面向数据结构课程和考研 408 的算法可视化学习工具。可以从章节笔记打开算法，逐步观察运行过程，在看不懂的地方提问，再通过练习和错题重做巩固。

## 项目功能

| 功能 | 可以做什么 |
| --- | --- |
| 课程目录与学习笔记 | 浏览八章、71 个知识单元，按小节定位内容，阅读带注释的 C/C++ 示例，打开对应的算法工作台。 |
| 算法工作台 | 支持 56 项内置算法，覆盖线性表、栈与队列、串匹配、树、图、查找、排序等内容。可以填入示例或自选数据，播放、单步前后看或拖动时间轴。动画、当前变量和源码高亮同步更新。KMP 的 `next` 和 `nextval` 分设入口，菜单共有 57 个入口。 |
| 本步解释与「问一步」 | 每步显示当前动作及原因。可以针对当前步骤提问和连续追问，按需选择「观察当前状态」「理解更新规则」或「完整解释」。执行步骤由程序生成，问答可接入 DeepSeek。 |
| 过程练习与错题 | 八章共 310 道练习，支持程序判分、逐级提示、同组下一题和错题重练。最近 200 次作答保存在当前浏览器，换设备、浏览器或访问地址时各自独立。 |

## 本地运行

需要 Git 和 **Node.js 22.9 或更高版本**。Windows PowerShell 中运行：

```powershell
git clone https://github.com/tw1l1ghtcc/datastructure-agent.git
Set-Location datastructure-agent
npm.cmd start
```

已下载项目时，在项目根目录运行最后一行即可。macOS 或 Linux 使用 `npm start`。启动后打开[学习首页](http://127.0.0.1:3000/)。算法工作台、笔记、练习和错题记录可以直接使用。若 3000 端口已占用，先运行 `$env:PORT = '3001'`，然后访问 [3001 端口](http://127.0.0.1:3001/)。

### 开启「问一步」

首次配置时复制 `.env.example` 为 `.env`，重启服务后即可体验 Mock 问答。要使用真实 DeepSeek，在本地 `.env` 中把 `AGENT_MOCK` 设为 `false`，填入自己的 `DEEPSEEK_API_KEY`，再重启。密钥只存放在本地后端配置中。 [模型配置与用量说明](backend/src/agent/README.md)

### 局域网演示

在演示电脑的项目根目录用以下命令启动，然后让同一局域网内的设备访问 `http://<演示电脑的局域网 IP>:3000/`。

```powershell
$env:HOST = '0.0.0.0'
$env:PORT = '3000'
$env:ENABLE_LOCAL_CUSTOM_CODE = 'false'
$env:AGENT_MOCK = 'true'
npm.cmd start
```

## 团队分工

| 成员 | 最终阶段主责 |
| --- | --- |
| 01 包学丰 | 项目统筹、公共接口协调、集成与验收 |
| 02 冯玄 | 统一动画、视图与播放交互 |
| 03 刘运昆 | PPT、团队博客、演示与课程材料 |
| 04 郑瀚 | A 包 · 比较排序 |
| 05 林为峰 | B 包 · 图算法与并查集 |
| 06 秦文贵 | C 包 · 多路归并、外部排序与多路查找树 |
| 07 吴圣洲 | D 包 · 查找、平衡树与哈希 |
| 08 蒋书瑞 | E 包 · 线性表与数组算法 |
| 09 王元豪 | F 包 · 字符串、栈与有向无环图应用 |
| 10 乔震宇 | G 包 · 二叉树、树与森林 |

成员对应关系、详细任务和交付记录见[最终任务登记表](docs/team/final/roster.md)、[最终任务清单](docs/team/final/README.md)和[最终进度表](docs/team/final/progress.md)。

<a name="09原型预览"></a>

项目资料：[演示脚本](docs/presentation/demo-script.md) · [墨刀交互原型](https://modao.cc/proto/3HJhnZvjtnx1qi8zOJuwJ2/sharing?view_mode=device&screen=rbpVZtVdCQxwcw14I&canvasId=rcVZvCWugvUqKI16) · [系统设计说明书](docs/design/看懂每一步_系统设计说明书.pdf) · [数据库设计说明书](docs/design/看懂每一步_数据库设计说明书.pdf)
