# Drawdown Theme DSL · V1.4 规范

- 版本：0.1
- 状态：已接受（与 `packages/theme`、`packages/compiler`、`packages/pipeline`、`packages/renderer` 实现一致）
- 对应决策：S-011、C-020、T-020、T-021、T-022
- 相关文档：[RFC 0006 · 主题与渲染](../rfc/0006-theme-renderer.md)、[V1 语法规范](grammar.md)、[V1 IR 规范](ir.md)、[V1.1 增量场景渲染规范](incremental-rendering.md)

本规范定义声明式主题：`theme "Name" { ... }` 块如何校验、合并与选择，以及它究竟允许改变什么。主题是投影输入，永远不进入 Typed IR。

## 1. 范围

目标：

- 让文档携带自己的视觉映射，而不触碰模型。
- 保持声明式：属性块里的 JSON 风格值，没有代码。
- 绘制与几何是两个独立 token 集。绘制 token 永远不改变几何；在内置默认基底上没有声明几何的主题因此只改变 Scene 与 SVG。
- 布局相关的几何在布局之前解析，纯文字尺寸在渲染器中解析。
- 一个模型通过调用方选择产生多种渲染。
- 文档没有声明主题，或主题解析到默认几何时，默认渲染逐字节不变。

非目标：

- 视图级主题或几何选择（V1.4 没有 `view { theme: ... }`）。
- 元素级几何覆盖、拖拽或 `ViewState`。
- 扩展主题通过声明式清单加载（V1.8）；需要代码的主题清单仍 Deferred。
- token 别名、语义 token 间接层或 CSS 表达式。
- Component / Slot / 富节点。

## 2. 语法

复用已有的 `ThemeDeclaration = "theme" String PropertyBlock` 语法；V1.4 不新增 token、关键字或语法产生式。几何就是一个普通的对象值：

```draw
theme "Paper" {
  extends: "default"
  background: "#fffdf7"
  fontFamily: "Georgia, serif"
  geometry: {
    fontSize: 12,
    labelFontSize: 11,
    nodeGap: 32,
    layerGap: 72,
    padding: 24,
    groupPadding: 16,
    groupTitleHeight: 22,
    minNodeWidth: 96,
    nodeHeight: 40
  }
  types: {
    service: {
      shape: "rounded-rect",
      fill: "#eef2ff",
      stroke: "#4338ca",
      textColor: "#1e1b4b",
      strokeWidth: 1.5,
      radius: 6,
      dash: [4, 3],
      fillOpacity: 0.9
    },
    queue: { shape: "diamond" }
  }
  traits: {
    critical: { stroke: "#b91c1c", strokeWidth: 2.5 }
  }
  edge: {
    stroke: "#94a3b8",
    strokeWidth: 1.5,
    dash: [4, 3],
    labelColor: "#334155",
    labelBackground: "#fffdf7"
  }
  group: {
    fill: "#f5f5f4",
    fillOpacity: 0.75,
    stroke: "#cbd5e1",
    strokeWidth: 1.5,
    titleColor: "#57534e"
  }
}
```

属性块内的条目用换行、`;` 或 `,` 分隔。嵌套对象值遵循对象语法，成员之间用逗号分隔。

### 2.1 键

| 位置             | 键                                          | 值                                                                                               |
| ---------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 顶层             | `extends`                                   | 非空字符串：内置或已声明主题名                                                                   |
| 顶层             | `background`                                | 非空字符串                                                                                       |
| 顶层             | `fontFamily`                                | 非空字符串                                                                                       |
| 顶层             | `geometry`                                  | 几何 token 对象（见 2.2）                                                                        |
| `types.<type>`   | `shape`                                     | `rounded-rect` / `rect` / `person` / `cylinder` / `queue` / `external` / `note` / `diamond` 之一 |
| `types.<type>`   | `fill` / `stroke` / `textColor`             | 非空字符串                                                                                       |
| `types.<type>`   | `strokeWidth` / `radius`                    | 有限数 ≥ 0                                                                                       |
| `types.<type>`   | `dash`                                      | 有限数 ≥ 0 的数组                                                                                |
| `types.<type>`   | `fillOpacity`                               | 0 到 1 的有限数                                                                                  |
| `types.<type>`   | `icon`                                      | `none`、`pack:name` 字符串，或 `null`（清除继承的图标）                                          |
| `types.<type>`   | `iconForm`                                  | `none`、`square`、`circle` 或 `rounded`                                                          |
| `types.<type>`   | `iconPosition`                              | `top` 或 `bottom`                                                                                |
| `types.<type>`   | `iconSize`、`imageWidth`、`imageHeight`     | 大于 0 的有限数                                                                                  |
| `types.<type>`   | `imageFit`                                  | `contain` 或 `stretch`                                                                           |
| `traits.<trait>` | `stroke` / `strokeWidth` / `dash`           | 同上                                                                                             |
| `edge`           | `stroke` / `labelColor` / `labelBackground` | 非空字符串                                                                                       |
| `edge`           | `strokeWidth` / `dash`                      | 同上                                                                                             |
| `group`          | `fill` / `stroke` / `titleColor`            | 非空字符串                                                                                       |
| `group`          | `strokeWidth` / `fillOpacity`               | 同上                                                                                             |

未知键报 `W_THEME_INVALID` 并忽略。非法值报 `W_THEME_INVALID`，只忽略该字段，主题其余部分仍然生效。

### 2.2 几何 token

`geometry` 接受以下可选数字：

| Token              | 默认值 | 校验 | 作用                                 |
| ------------------ | ------ | ---- | ------------------------------------ |
| `fontSize`         | 13     | > 0  | 节点标签字号；同时用于节点宽度测量   |
| `labelFontSize`    | 12     | > 0  | 边标签与分组标题字号；标签框随之缩放 |
| `nodeGap`          | 56     | ≥ 0  | 同一层内节点间距（交叉轴）           |
| `layerGap`         | 120    | ≥ 0  | 层间距（布局轴）                     |
| `padding`          | 40     | ≥ 0  | 画布四周内边距                       |
| `groupPadding`     | 24     | ≥ 0  | 分组框围绕成员的内边距               |
| `groupTitleHeight` | 26     | ≥ 0  | 分组框内容上方预留的标题带高度       |
| `minNodeWidth`     | 120    | > 0  | 节点宽度下限                         |
| `nodeHeight`       | 48     | > 0  | 固定的单行节点高度                   |
| `iconSize`         | 48     | > 0  | 图标字形方形边长                     |
| `iconPadding`      | 6      | ≥ 0  | 底框内每侧留给字形的空间             |
| `iconLabelGap`     | 6      | ≥ 0  | 资产盒与标签带之间的间距             |
| `imageWidth`       | 80     | > 0  | 默认图片盒宽度                       |
| `imageHeight`      | 80     | > 0  | 默认图片盒高度                       |

节点宽度为 `max(minNodeWidth, round(measureText(label, fontSize) + 36))`，高度为 `nodeHeight`。标签框按 `labelFontSize / 12` 缩放，因此默认值会逐字节复现 V1.3 的几何。

带 icon/image 属性或类型图标的节点是**资产节点**：绕过 `minNodeWidth` 与
`nodeHeight`，使用资产盒加标签带。精确公式见
[图标资产规范](icon-assets.md)。

标签不换行，所以 `nodeHeight` 是固定值。较大的 `fontSize` 应该配合更大的 `nodeHeight` 与 `groupTitleHeight`；可读组合由主题负责，数值不会被截断。

### 2.3 名称与键

- 主题名在文档内唯一。重名是 `E_DUPLICATE_THEME`，保留第一个声明。
- `default` 与 `blueprint` 是内置主题名，保留使用；用这两个名字声明主题会报 `E_DUPLICATE_THEME`。
- 主题可以出现在 graph 块内任何位置，包括 group 内。主题是文档级的，声明作用域不影响生效范围。
- `types` 与 `traits` 的键是对象键，因此只能是单个标识符。它们按 TYPE-001 规范化：`service` → `graph:service`。对象键不能包含 `.` 或 `:`，所以文档主题还无法写带命名空间的类型键；V1.8 的扩展主题 JSON 可以直接写，文档主题的语法支持仍待后续。
- 未知 Type / Trait 键在 Draft 中是 `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`，在 Strict 中是错误。规范化后的键仍会保留，便于扩展注册后匹配。

### 2.4 顶层几何 token 会被拒绝

几何只有一种写法：`geometry` 对象。主题根上的 `fontSize` 会产生专门的 `W_THEME_INVALID`，并指向 `geometry`；其他顶层几何名按未知键处理。这样绘制与几何两个集合在语法上就是分开的。

## 3. 选择

调用方通过 `resolveTheme(themes, option)` 解析主题：

1. 显式 `Theme` 对象（调用方或会话固定）；
2. 显式字符串：内置名、声明主题名，或生成 id（`theme-1`、`theme-2`…）；
3. 未提供：首个声明主题；
4. 文档没有声明主题：内置 `default`。

选择优先级与 direction、view 选择相互独立。调用方可以通过 `present`、`PipelineSession`、CLI `--theme` 或 Playground 控件传入。

显式选择未知主题是调用方错误，不是编译诊断：

- `present` 返回 `{ status: "unknown-theme", selector }`；
- `PipelineSession` 报 `themeError: { code: "unknown-theme", selector }` 与 `mode: "no-theme"`，并清空 View、Layout、Scene；
- CLI 以非零码退出，不写输出；
- Playground 回落到 `auto`。

编译状态无效的文档不渲染，也不会应用主题。

## 4. 解析与继承

声明主题是局部覆盖层，按以下顺序解析：

```
内置基底  →  声明基链（根到叶）  →  当前主题
```

规则：

1. `extends` 默认是 `default`。基可以是内置主题或另一个声明主题，允许前向引用。
2. `background` 与 `fontFamily` 存在时替换基值。
3. `geometry` 沿基链按字段合并。缺失的 token 保留基值；内置 `default` 的几何是最终兜底。
4. `edge` 与 `group` 按字段合并。
5. 类型样式先取基主题同一 Type 的样式；基主题没有该类型时取基主题的 `fallback`。随后显式字段覆盖对应字段；`dash` 整体替换数组。
6. Trait 强调先取基主题同一 Trait 的强调（没有则为空），再合并字段。
7. `fallback` 从基继承，DSL 不能设置。
8. 类型样式没有显式 `shape` 时继承基样式的 shape；两边都没有时，Scene 构建器使用 registry 的 shape hint。
9. 未知基是 `W_THEME_INVALID`，该主题回退到 `default` 作为基。
10. 继承环是 `W_THEME_INVALID`。闭合环的那条边重置为 `default`，解析继续且保持确定性。
11. 解析是声明 spec 与内置主题的纯函数。重复调用深度相等，且不会修改内置主题。

`Theme.id` 是声明的主题名；内置主题的 id 就是其名字。解析后的 `Theme` 总是带完整的 `geometry`；声明的 `ThemeSpec` 带的是局部几何。V1.4 用 `Theme.geometry.fontSize` 取代了扁平的 `Theme.fontSize`。

## 5. 绘制与几何契约

主题有两个独立 token 集：

- **绘制**：`background`、`fontFamily`、类型颜色、`strokeWidth`、`radius`、`dash`、`fillOpacity`、边与分组绘制，以及 `shape`。
- **几何**：`geometry` 下的全部 token（见 2.2）。

规则：

- 绘制 token 不改变节点矩形、边折线、分组框或画布尺寸。解析几何未变化的主题因此复用 View 与 Layout，只改变 Scene 与 SVG。
- 布局几何 token（`fontSize`、`nodeGap`、`layerGap`、`padding`、`groupPadding`、`groupTitleHeight`、`minNodeWidth`、`nodeHeight`）在布局之前解析为 `LayoutIntent`。任一解析值变化都会重算 Layout；View 不变。
- `labelFontSize` 只作用于 Scene。它改变文字与标签框，但永远不进入 View、Layout 或几何 key。
- 没有声明几何 token 的主题继承基的几何。基是内置默认值时它保持几何中性；基是几何主题时，它会沿用该基的布局，除非显式覆盖某个 token。
- 唯一有意的视觉覆盖仍在 Scene：`buildScene` 使用 `style.shape ?? node.shape ?? "rounded-rect"`。Layout 仍携带 registry 的 shape hint 作为元数据，Scene 才是渲染权威。
- 几何优先级：传给布局层的显式 `LayoutOptions` 字段 > 解析后的主题几何 > 内置默认值 `DEFAULT_INTENT`。direction 不是主题 token；调用方覆盖仍然优先于所选视图。
- 文档没有声明主题，或主题解析到默认几何时，渲染与本次功能之前完全一致。

## 6. 诊断

| 码                  | Draft   | Strict | 原因                                                                                                          |
| ------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| `E_DUPLICATE_THEME` | error   | error  | 重名；使用内置保留名                                                                                          |
| `W_THEME_INVALID`   | warning | error  | 非法键/值、未知基、继承环、空名、不支持的 shape、顶层几何 token、非对象几何、非法或未知的几何 token、重复属性 |
| `W_UNKNOWN_TYPE`    | warning | error  | `types` 键不是已注册 Type                                                                                     |
| `W_UNKNOWN_TRAIT`   | warning | error  | `traits` 键不是已注册 Trait                                                                                   |

诊断指向主题声明或导致问题的属性条目；嵌套样式 span 暂不追踪。消息确定性，不以句号结尾。

Draft 下忽略非法值，主题其余部分生效；Strict 下同一个码升级为 error，文档无效且不渲染。

## 7. 安全与确定性

主题提供的字符串都是绘制值。SVG 后端会转义它写出的每个属性值（`fill`、`stroke`、文字颜色、背景、箭头颜色、字体族）。主题值不能引入新属性、元素或脚本。几何值是校验过的有限数字，在进入 Layout Intent 之前就已被约束，因此也不能注入标记。渲染器仍是纯函数 `scene → string`。

相同源码、registry 与主题选择产生相同 Theme、Layout、Scene 与 SVG。没有时间、随机数或依赖 locale 的格式化。数字由 Layout、Scene 与 SVG 层统一保留两位小数。

## 8. 增量不变量

- 主题语句是语义单元。编辑它会改变该单元的 topology key，因此 cached / patched 编译路径不会携带旧主题 spec；assembled / full 会重新计算。
- `PipelineSession` 在每次 update 时解析当前主题。解析几何未变化的绘制编辑通过 `patchScene` 更新 Scene；由于绘制 token 不进入几何 key，View 与 Layout 会复用。
- 任一解析后的布局几何 token 变化都会重算 Layout，然后再打补丁 Scene。View 仍可能复用。
- 只修改 `labelFontSize` 时，Layout 复用，Scene 打补丁。
- 选中主题消失时，会话报 `no-theme`，清空表现层，绝不返回旧 Scene；主题重新声明后以 full 恢复。
- 传给会话的 `Theme` 对象是固定的，文档主题编辑不会替换它。
- 每次会话结果都等于同一主题选项下的冷 `compile → present` 链。

## 9. 限制

- 没有视图级主题或几何选择，也没有 `ViewState` 持久化。
- 节点标签不换行。`nodeHeight` 是固定值，较大的 `fontSize` 需要手动配合更大的 `nodeHeight` 与 `groupTitleHeight`。资产节点改用标签带，不用 `nodeHeight`。
- 图标/图片呈现按类型，不按节点；group 图标、内联标签图标与元素覆盖仍 Deferred。
- 没有节点内边距、按类型尺寸或按边标签尺寸的 token。
- 扩展主题通过声明式清单可用（V1.8）。文档主题不能 extends 扩展主题；文档主题键是标识符，因此 `aws:lambda` 这类命名空间类型只能写在扩展主题 JSON 里。
- 颜色不按 CSS 语法校验；任何非空字符串都可接受，安全由 SVG 属性转义保证。
- 分组框始终使用 `group` 段；`graph:group` 类型样式不会用于分组框。

## 10. 实现状态

| 项                                        | 状态                                              |
| ----------------------------------------- | ------------------------------------------------- |
| `theme` 块收集与校验                      | 已实现（`@drawdown/theme`、`@drawdown/compiler`） |
| 内置 `default` 与 `blueprint` 主题        | 已实现                                            |
| 局部覆盖、继承与环处理                    | 已实现                                            |
| 类型 / Trait / 边 / 分组样式与 shape 覆盖 | 已实现                                            |
| 布局前解析几何 token                      | 已实现（`@drawdown/theme`、`@drawdown/pipeline`） |
| 几何感知的 Scene 文字与标签框             | 已实现（`@drawdown/renderer`）                    |
| 按名称、id 或 `Theme` 对象选择            | 已实现（`present`、`PipelineSession`）            |
| CLI `--theme` 与 Playground 选择          | 已实现                                            |
| 绘制不改变几何的保证                      | 已实现并有测试                                    |
| SVG 属性转义                              | 已实现                                            |
| 视图级主题、ViewState                     | 暂缓                                              |
| 声明式扩展主题                            | 可用（V1.8）；文档主题不能 extends 扩展主题       |
