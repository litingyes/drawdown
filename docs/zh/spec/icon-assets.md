# Drawdown 图标与图片资产 · V1.9 规范

- 版本：0.1
- 状态：已接受（与 `packages/icons`、`packages/theme`、`packages/layout`、`packages/renderer`、`packages/pipeline`、`packages/extensions` 实现一致）
- 相关文档：[RFC 0008 · 图标与媒体资产](../rfc/0008-icons.md)、[V1.4 主题 DSL](theme-dsl.md)、[V1 IR](ir.md)、[V1.8 扩展清单](extension-manifest.md)、[V1.1 增量场景渲染](incremental-rendering.md)

本规范定义节点如何携带图标或图片、主题如何呈现它们、它们如何参与布局，以及
如何进入 Scene 与 SVG。图标与图片是**内容引用**，不是绘制 token，也不携带
坐标或颜色。

## 1. 范围

目标：

- 节点用 `pack:name` 或图片 URL 命名资产，不新增 shape 关键字或语法产生式。
- 呈现留在主题里：底框形状、尺寸、标签位置、图片填充方式。
- 解析调用方、扩展清单或 CLI 提供的 Iconify JSON 包；渲染期不做网络请求。
- 渲染确定且安全：图标 body 走 allow-list，图片 URL 校验，非法输入降级为
  有文档的占位符。
- 没有图标的文档逐字节不变。

非目标：

- Mermaid 语法或导入器；不引入 `mermaid` 依赖。
- 标签文本内联图标（`fa:fa-user`）与富文本标签 span。
- 逐节点 `form` / `position` / `size`；这些是主题 token。
- group 图标、关系图标、图标嵌在类型形状里的组合。
- TreeView / Kanban / Mindmap 图类型及其文件扩展名映射。
- 渲染器内的异步图标包加载或网络访问。

## 2. 编写方式

`icon` 与 `image` 是节点已有属性块里的普通属性。语法、CST、formatter 与
parser 均不改。

```draw
graph "Cloud" {
  api: service "API" { icon: "drawdown:server" }
  db: database "DB" { icon: "drawdown:database" }
  shot: node "Preview" { image: "https://example.com/preview.png" }
  iconOnly: service "" { icon: "drawdown:server" }
  plain: service "Plain" { icon: "none" }
}
```

- `icon` 是 `none` 或 `pack:name` 字符串；最长 128。
- `image` 是图片 URL 字符串；最长 100000。
- `name: ""` 隐藏标签，节点只剩图标或图片。
- `icon: "none"` 抑制类型默认图标，保留普通类型形状。
- `image` 优先于 `icon`；两者同时声明报告 `W_ICON_INVALID`。

属性 schema 属于 `graph:node`（因此所有继承它的节点类型都获得）与
`graph:note`。Draft 把 schema 违规报告为 `W_PROPERTY_INVALID`，Strict 变为
错误。防御性的 pipeline 会忽略仍进入 Draft IR 的非字符串值，并在渲染期报告
`W_ICON_INVALID`。

## 3. 主题 token

### 3.1 类型样式

| Key            | 取值                                  | 默认                   | 作用                          |
| -------------- | ------------------------------------- | ---------------------- | ----------------------------- |
| `icon`         | `pack:name`、`none`、`null`           | 无                     | 类型默认图标；`null` 清除继承 |
| `iconForm`     | `none`、`square`、`circle`、`rounded` | `none`                 | 底框形状                      |
| `iconPosition` | `top`、`bottom`                       | `bottom`               | 标签在资产上方或下方          |
| `iconSize`     | 大于 0 的有限数                       | `geometry.iconSize`    | 字形方形边长                  |
| `imageWidth`   | 大于 0 的有限数                       | `geometry.imageWidth`  | 图片盒宽度                    |
| `imageHeight`  | 大于 0 的有限数                       | `geometry.imageHeight` | 图片盒高度                    |
| `imageFit`     | `contain`、`stretch`                  | `contain`              | `preserveAspectRatio` 策略    |

### 3.2 几何

| Token          | 默认 | 校验 | 作用                     |
| -------------- | ---- | ---- | ------------------------ |
| `iconSize`     | 48   | > 0  | 字形方形边长             |
| `iconPadding`  | 6    | ≥ 0  | 底框内每侧留给字形的空间 |
| `iconLabelGap` | 6    | ≥ 0  | 资产盒与标签带之间的间距 |
| `imageWidth`   | 80   | > 0  | 默认图片盒宽度           |
| `imageHeight`  | 80   | > 0  | 默认图片盒高度           |

图标与图片 token **会影响布局**。声明它们的主题不是纯 paint 主题：尺寸、形态
或标签有无变化会重算 Layout；只改 `reference`、`href`、`position` 或 `fit`
会复用 Layout 并 patch Scene。

### 3.3 解析优先级

对每个可见节点：

1. 非 `none` 的 `image` 属性 → 图片节点（同时有 icon 属性则报告冲突）；
2. 非 `none` 的 `icon` 属性 → 图标节点；
3. `icon: "none"` → 无资产，普通形状；
4. 解析后主题的类型 `icon`（非 `null`、非 `none`）→ 图标节点；
5. 否则 → 普通节点。

呈现参数从类型样式取，再回落到主题几何：`iconForm ?? "none"`、
`iconPosition ?? "bottom"`、`iconSize ?? geometry.iconSize`、
`imageWidth/Height ?? geometry.*`、`imageFit ?? "contain"`。

## 4. 布局

图标请求字形边长 `s`、内边距 `p`、标签带
`labelH = max(round(fontSize * 1.5), 18)`：

```
frame = form === "none" ? s
      : form === "circle" ? round(s * sqrt(2) + 2p)
      : round(s + 2p)
boxW = boxH = frame
```

图片：`boxW = imageWidth`、`boxH = imageHeight`。

有非空标签时：

```
nodeW = max(boxW, round(measureText(label, fontSize) + 8))
nodeH = boxH + iconLabelGap + labelH
```

没有标签时节点就是资产盒。资产节点绕过 `minNodeWidth` 与 `nodeHeight`；
普通节点保持 V1 几何。`position` 不改变盒子：`bottom` 标签在下，`top` 在上。

边连接到节点矩形。圆形底框使用其外接正方形；边暂不跟随圆弧。

## 5. Scene 与 SVG

Scene 对象：

- `node:<id>` —— 底框（square/rounded 为 `rect`，circle 为 `ellipse`），仅在
  `form !== "none"` 时出现。
- `icon:<id>` —— 字形，位于底框内的字形方形；携带解析后的 `IconGlyph`，
  文字颜色作为 `color`。
- `image:<id>` —— 有效图片，带 `href` 与 `preserveAspectRatio`
  （`contain` 用 `xMidYMid meet`，`stretch` 用 `none`）。
- `image-placeholder:<id>` —— URL 被拒绝时的虚线矩形。
- `label:<id>` —— 标签文本带；空标签时不出现。

字形是 `{ viewBox, nodes, simplified }`。节点只能是 `g`、`path`、`rect`、
`circle`、`ellipse`、`line`、`polyline`、`polygon`、`text`、`tspan` 之一，
属性经过校验。SVG 后端按属性名排序写出，并把 viewBox 缩放进行字形方形。
有底框的字形标 `aria-hidden`；无底框的字形携带节点可访问标签。

## 6. 安全

图标 body 是不可信数据。转换器：

- 只保留允许的元素与属性；
- 丢弃 `defs`、渐变、pattern、mask、`clipPath`、`symbol`、`use`、`image`、
  `style`、`foreignObject`、脚本、动画与链接；
- 把 `url(…)` 绘制改为 `currentColor`，并把图标标记为 simplified；
- 校验 path 数据、点列表、transform、颜色、数字属性与枚举；
- 限制 body 100 KB、深度 16、打开元素 256、节点数 2000。

图片 URL 必须是绝对地址。允许 `https:`、`http:`（除非关闭外链）与
`data:image/png|jpeg|gif|webp;base64,…`。拒绝 `javascript:`、`vbscript:`、
`file:`、SVG data URL、相对路径、控制字符与超长 URL。渲染器不拉取图片，只
嵌入 URL。CLI `--no-external-images` 拒绝 http(s)，保留内嵌 data 图片。

## 7. 诊断

| Code                   | 级别                  | 原因                                             |
| ---------------------- | --------------------- | ------------------------------------------------ |
| `W_PROPERTY_INVALID`   | warning / Strict 错误 | `icon` 或 `image` 违反属性 schema                |
| `W_ICON_INVALID`       | warning               | 非字符串属性值、icon 与 image 并存、主题引用非法 |
| `W_ICON_UNKNOWN`       | warning               | 没有包或图标可解析；绘制问号字形                 |
| `W_ICON_SIMPLIFIED`    | warning               | 转换器丢弃或改写了绘制内容                       |
| `W_IMAGE_INVALID`      | warning               | URL 被拒绝或外链被关闭                           |
| `E_EXTENSION_INVALID`  | error                 | 扩展图标包文件非法                               |
| `E_EXTENSION_CONFLICT` | error                 | 扩展注册了重复的包名                             |

渲染 warning 非致命，在同一渲染内按 code + message 去重，并尽量携带元素的
源码 span。`present` 与 `PipelineSession` 以 `warnings` 返回它们。

## 8. 图标包与扩展

- `parseIconPack` 校验 `IconifyJSON`；解析 icons、aliases、包/图标尺寸、
  旋转与翻转。名字只按自有属性查找。
- `createIconRegistry(packs)` 是同步的。渲染路径没有异步 loader，调用方先
  预加载图标包。
- CLI 接受可重复的 `--icon-pack <name>=<path>`；重复包名是错误。
- 扩展清单可声明 `provides.iconPacks: [{ name, path }]`。路径必须留在包内；
  重复包名或非法包会让扩展事务失败。
- `@drawdown/plugin-icons` 是可选声明式包，附带 `drawdown` 基础包与 `icons`
  主题。任何 core 包都不依赖它。

## 9. 确定性与增量不变量

- 相同 source、registry、packs 与主题产生相同 Layout、Scene 与 SVG。渲染器
  不读时间、随机数或网络。
- 几何键包含五个几何 token 与资产的几何子集：`kind`、`form`、图标尺寸或
  图片宽高。不包含 `reference`、`href`、`position`、`fit`。
- 重排时从当前 intent 重新生成 `LayoutNodeAsset`；复用的布局不会携带旧资产盒。
- `reference` 或 `href` 编辑复用 Layout 并 patch Scene；`iconForm`、尺寸或
  标签有无变化会重算 Layout。
- 图标与图标包在一个 `PipelineSession` 生命周期内固定。

## 10. 限制与实现状态

- 不做 group 图标、关系图标、内联标签图标、逐节点呈现覆盖、异步 loader 或
  Mermaid 导入。
- 圆形底框的边连接按外接矩形计算，尚未跟随圆弧。
- 渐变较多的图标包会以简化形式绘制，warning 会指出图标。
- 无法解析的图标仍保留声明尺寸，因此图标包是否可用不会改变 Layout。

| 项目                                      | 状态                        |
| ----------------------------------------- | --------------------------- |
| 节点 `icon` / `image` 属性与 schema       | 已实现                      |
| Iconify JSON 解析与清洗                   | 已实现（`@drawdown/icons`） |
| 主题 icon token 与资产几何                | 已实现                      |
| 布局资产盒与几何键                        | 已实现                      |
| Scene icon/image 对象与 SVG 后端          | 已实现                      |
| 渲染 warning 与源码 span                  | 已实现                      |
| CLI `--icon-pack`、`--no-external-images` | 已实现                      |
| 扩展 `provides.iconPacks`                 | 已实现                      |
| `@drawdown/plugin-icons` 基础包与主题     | 已实现                      |
| 内联标签图标、group 图标、Mermaid 导入    | Deferred                    |
