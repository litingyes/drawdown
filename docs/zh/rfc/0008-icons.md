# RFC 0008 · 图标与媒体资产

- 状态：已接受（V1.9 实现核心切片；Mermaid 兼容数据留在可选扩展包）
- 阶段：第八轮设计对话
- 对应决策：T-023、T-024、T-025
- 实现：`packages/icons`、`packages/theme`、`packages/layout`、`packages/renderer`、`packages/pipeline`、`packages/extensions`、`packages/cli`、`packages/plugin-icons`

## 1. 问题

Mermaid 的图标在实践中很有用：架构图几乎就是图标图；flowchart 可以把节点变成
图标或图片；mindmap/kanban 节点也能带图标。但 Mermaid 把图标放进各图类型自己的
语法，与 shape 关键字混在一起，并通过全局注册解析图标包。

Drawdown 需要这个能力，但不能把 Mermaid 语法、全局注册或 Mermaid 依赖带进 core。
因此要回答的是：

> Mermaid 提供了哪些基础图标能力？用怎样最小的 drawdown 原生模型保留它们，
> 同时让呈现留在主题里、Mermaid 专属数据留在插件里？

## 2. Mermaid 当前支持什么

以下内容依据 Mermaid 当前文档与 v12 源码（`packages/plugin-icons`、flowchart
`render/assets.ts`、architecture `render/assets.ts`、mindmap/kanban/treeView
的图标辅助代码）核对。

### 2.1 图标包

Mermaid 使用 Iconify JSON。`registerIconPacks()` 接受同步包
（`{ name, icons }`）或懒加载器（`{ name, loader }`）；`name` 覆盖包自身的
`prefix`。图标包通常全局注册，只在图中用到时才加载。包有 `pending`、`ready`、
`failed` 三种状态；无法解析的图标绘制回退字形（architecture/treeView 是 `?`
方块，flowchart 可能只画框或什么都不画），并通过 warning 报告。参见
[Registering icon packs](https://mermaid.js.org/config/icons.html)。

### 2.2 Flowchart 的 icon 与 image 形状

`icon` 形状接受 `icon`、`form`（`square`、`circle`、`rounded`）、`label`、
`pos`（`t`、`b`）与 `h`（默认 48）。有底框时字形周围留空间；标签在上或在下；
边连接到框。`image` 形状接受 `img`、`label`、`pos`、`w`、`h`、`constraint`
（`on` 使用 `preserveAspectRatio="xMidYMid meet"`，`off` 使用 `none`）；默认
80×80。较早的内联写法 `fa:fa-twitter` 是文本 span，需要站点提供 Font Awesome
CSS；注册 `fa`、`fab`、`fas`、`far`、`fal`、`fad` 包可以替代 CSS。参见
[Flowcharts](https://mermaid.js.org/syntax/flowchart.html)。

Mermaid v11.3 还新增了 30+ 流程形状（`cyl`、`hex`、`tri`、`stadium` 等）。
那属于形状库工作，不属于图标能力，本 RFC 不覆盖。

### 2.3 Architecture 图标

group 与 service 用 `(icon-name)` 声明图标、`[title]` 声明标题；junction 没有
图标。内置七种图标（`database`、`server`、`disk`、`internet`、`cloud`、
`blank`、`unknown`）；其他名字是 Iconify 包名，回退包为
`mermaid-architecture`。`iconSize` 控制方形尺寸；无法解析时画 `?` 方块。
参见 [Architecture](https://mermaid.js.org/syntax/architecture.html)。

### 2.4 Mindmap、kanban 与 treeView

- Mindmap 用 `::icon(fa fa-book)` 或 `::icon(mdi mdi-skull-outline)` 装饰行；
  规范化为 `pack:name`，画在标签外。参见
  [Mindmap](https://mermaid.js.org/syntax/mindmap.html)。
- Kanban 的列与卡片接受同样的 `::icon(…)` 装饰；v12 还支持 `@{ icon }` 形状数据。
- TreeView 有内置 `file`/`folder` 字形、显式 `icon(name)`、
  `filenameIcons`/`extensionIcons` 映射、`defaultIconPack`、`icon(none)`，以及
  作用于 `currentColor` 的 `iconColor`。默认 `showIcons` 关闭。参见
  [TreeView](https://mermaid.js.org/syntax/treeView.html)。

### 2.5 渲染与安全

Mermaid 的图标插件把图标 body 转成 allow-list 内的 SVG 节点。
`defs`、渐变、pattern、mask、`clipPath`、`symbol`、`use`、`image`、`style`、
`foreignObject`、脚本和动画会被丢弃；`url(…)` 绘制变为 `currentColor`；发生
改写时报告 `ICON_SIMPLIFIED`。图片 URL 会经过安全检查。warning 使用
`ICON_NOT_RENDERED` 等稳定 code，占位符是确定性的。

## 3. Drawdown 保留什么、改变什么

| 能力           | Mermaid                               | Drawdown V1.9                                         |
| -------------- | ------------------------------------- | ----------------------------------------------------- |
| 图标数据格式   | Iconify JSON                          | Iconify JSON（`@drawdown/icons`），无第三方运行时依赖 |
| 图标包注册     | 全局 `registerIconPacks`，同步/懒加载 | 调用方提供同步包（CLI/扩展/API）；渲染路径无异步      |
| 逐节点图标     | 各图类型自己的语法                    | `icon` 节点属性；原生属性块，不新增语法               |
| 逐节点图片     | flowchart `img` 形状                  | `image` 节点属性                                      |
| 底框形态       | 逐节点 `form`                         | 主题 `iconForm`（按类型）                             |
| 标签位置       | 逐节点 `pos`                          | 主题 `iconPosition`（按类型）                         |
| 图标尺寸       | 逐节点 `h`、architecture `iconSize`   | 主题 `iconSize`（按类型）与 `geometry.iconSize`       |
| 图片尺寸/填充  | 逐节点 `w`/`h`/`constraint`           | 主题 `imageWidth/Height/Fit`                          |
| 类型 → 图标    | architecture 内置/包                  | 主题 `types.<type>.icon`                              |
| 缺失图标       | `?` 方块或什么都不画                  | 内置问号字形 + `W_ICON_UNKNOWN`                       |
| 图标 body 安全 | allow-list 转换                       | allow-list 转换 + 限制（`W_ICON_SIMPLIFIED`）         |
| 内联标签图标   | `fa:fa-user` 文本 span                | V1.9 不做                                             |
| Group 图标     | architecture `group(icon)`            | V1.9 不做（group 声明没有属性块）                     |
| TreeView 映射  | 文件名/扩展名映射                     | V1.9 不做（drawdown 没有 tree 图类型）                |
| 图语法         | Mermaid                               | 仅 drawdown；不解析、不依赖 Mermaid                   |

有意的取舍是：**更少的逐节点旋钮，更强的分层**。Mermaid 的 `form`、`pos`、
`h` 是呈现；在 drawdown 里它们属于主题。节点的 `icon`/`image` 是内容，所以
留在模型里，可以被语义操作编辑。类型图标属于主题。

## 4. 决策

- **T-023** —— `icon` 与 `image` 是节点属性里的内容引用，不是绘制 token；
  只携带引用或 URL，不携带坐标、颜色或尺寸。
- **T-024** —— 图标包是调用方或扩展提供的 Iconify JSON 数据。core 实现格式；
  Mermaid 专属约定、基础架构风格包与 `icons` 主题放在
  `@drawdown/plugin-icons`，任何 core 包都不依赖它。
- **T-025** —— 图标/图片呈现 token 会影响布局。设置它们的主题不是纯 paint
  主题；几何键只包含会改变尺寸的资产字段。

## 5. 实现状态

| 项目                                                            | 状态                               |
| --------------------------------------------------------------- | ---------------------------------- |
| Iconify JSON 解析、别名、翻转/旋转                              | 已实现                             |
| 图标 body allow-list、限制与 simplified warning                 | 已实现                             |
| 图片 URL 策略                                                   | 已实现                             |
| 节点 `icon` / `image` 属性与 schema                             | 已实现                             |
| 主题 `icon`、`iconForm`、`iconPosition`、`iconSize`、图片 token | 已实现                             |
| 布局资产盒、几何键与 resume                                     | 已实现                             |
| Scene icon/image 对象与 SVG 渲染                                | 已实现                             |
| `present` / `PipelineSession` warning                           | 已实现                             |
| CLI 图标包与 `--no-external-images`                             | 已实现                             |
| 扩展 `provides.iconPacks`                                       | 已实现                             |
| 基础 `drawdown` 包与 `icons` 主题                               | 已实现（`@drawdown/plugin-icons`） |
| 内联标签图标、group 图标、异步 loader、Mermaid 导入             | Deferred                           |

## 6. 非目标

- 解析或导入 Mermaid 语法。
- 在本次图标/图片切片之外建设通用 Asset Registry。
- 逐节点呈现覆盖、View/Element 样式覆盖或 ViewState。
- 把图标包变成 core 依赖，或在渲染期抓取。
- 复刻 Mermaid 的所有形状或图表类型。
