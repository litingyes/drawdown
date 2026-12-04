# Drawdown Theme DSL · V1.3 规范

- 版本：0.1
- 状态：已接受（与 `packages/theme`、`packages/compiler`、`packages/pipeline`、`packages/renderer` 实现一致）
- 对应决策：S-011、C-020、T-020、T-021
- 相关文档：[RFC 0006 · 主题与渲染](../rfc/0006-theme-renderer.md)、[V1 语法规范](grammar.md)、[V1 IR 规范](ir.md)、[V1.1 增量场景渲染规范](incremental-rendering.md)

本规范定义声明式主题：`theme "Name" { ... }` 块如何校验、合并与选择，以及它究竟允许改变什么。主题是投影输入，永远不进入 Typed IR。

## 1. 范围

目标：

- 让文档携带自己的视觉映射，而不触碰模型。
- 保持声明式：属性块里的 JSON 风格值，没有代码。
- V1.3 的主题只影响绘制：换主题不改变 View、Layout 或节点几何。
- 一个模型通过调用方选择产生多种渲染。
- 文档没有声明主题时，默认渲染逐字节不变。

非目标：

- 几何 token：字号、节点尺寸、间距、padding。
- 视图级主题选择（V1.3 没有 `view { theme: ... }`）。
- npm 扩展主题与主题清单（E-002 仍为 Deferred）。
- token 别名、语义 token 间接层或 CSS 表达式。
- Component / Slot / 富节点。

## 2. 语法

复用已有的 `ThemeDeclaration = "theme" String PropertyBlock` 语法；V1.3 不新增 token、关键字或语法产生式。

```draw
theme "Paper" {
  extends: "default"
  background: "#fffdf7"
  fontFamily: "Georgia, serif"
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
| `types.<type>`   | `shape`                                     | `rounded-rect` / `rect` / `person` / `cylinder` / `queue` / `external` / `note` / `diamond` 之一 |
| `types.<type>`   | `fill` / `stroke` / `textColor`             | 非空字符串                                                                                       |
| `types.<type>`   | `strokeWidth` / `radius`                    | 有限数 ≥ 0                                                                                       |
| `types.<type>`   | `dash`                                      | 有限数 ≥ 0 的数组                                                                                |
| `types.<type>`   | `fillOpacity`                               | 0 到 1 的有限数                                                                                  |
| `traits.<trait>` | `stroke` / `strokeWidth` / `dash`           | 同上                                                                                             |
| `edge`           | `stroke` / `labelColor` / `labelBackground` | 非空字符串                                                                                       |
| `edge`           | `strokeWidth` / `dash`                      | 同上                                                                                             |
| `group`          | `fill` / `stroke` / `titleColor`            | 非空字符串                                                                                       |
| `group`          | `strokeWidth` / `fillOpacity`               | 同上                                                                                             |

未知键报 `W_THEME_INVALID` 并忽略。非法值报 `W_THEME_INVALID`，只忽略该字段，主题其余部分仍然生效。

### 2.2 名称与键

- 主题名在文档内唯一。重名是 `E_DUPLICATE_THEME`，保留第一个声明。
- `default` 与 `blueprint` 是内置主题名，保留使用；用这两个名字声明主题会报 `E_DUPLICATE_THEME`。
- 主题可以出现在 graph 块内任何位置，包括 group 内。主题是文档级的，声明作用域不影响生效范围。
- `types` 与 `traits` 的键是对象键，因此只能是单个标识符。它们按 TYPE-001 规范化：`service` → `graph:service`。对象键不能包含 `.` 或 `:`，所以 V1.3 还无法写带命名空间的类型键；这会在扩展词汇表落地时解决。
- 未知 Type / Trait 键在 Draft 中是 `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`，在 Strict 中是错误。规范化后的键仍会保留，便于扩展注册后匹配。

### 2.3 几何 token 会被拒绝

`fontSize` 属于几何 token，会产生专门的 `W_THEME_INVALID` 并被忽略。节点尺寸、间距与 padding 在 V1.3 不属于 theme 块。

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
3. `edge` 与 `group` 按字段合并。
4. 类型样式先取基主题同一 Type 的样式；基主题没有该类型时取基主题的 `fallback`。随后显式字段覆盖对应字段；`dash` 整体替换数组。
5. Trait 强调先取基主题同一 Trait 的强调（没有则为空），再合并字段。
6. `fallback` 与 `fontSize` 从基继承，DSL 不能设置。
7. 类型样式没有显式 `shape` 时继承基样式的 shape；两边都没有时，Scene 构建器使用 registry 的 shape hint。
8. 未知基是 `W_THEME_INVALID`，该主题回退到 `default` 作为基。
9. 继承环是 `W_THEME_INVALID`。闭合环的那条边重置为 `default`，解析继续且保持确定性。
10. 解析是声明 spec 与内置主题的纯函数。重复调用深度相等，且不会修改内置主题。

`Theme.id` 是声明的主题名；内置主题的 id 就是其名字。

## 5. 只影响绘制

主题改变绘制，不改变结构或几何：

- `background`、`fontFamily`、`strokeWidth`、`radius`、`dash`、`fillOpacity`、颜色与 `shape` 都不改变节点矩形、边折线、分组框或画布尺寸。
- 因此换主题会复用 View 与 Layout，只改变 Scene 与 SVG。
- 唯一有意的视觉覆盖是 shape：`buildScene` 使用 `style.shape ?? node.shape ?? "rounded-rect"`。Layout 仍携带 registry 的 shape hint 作为元数据，Scene 才是渲染权威。
- 没有声明主题的文档在本次功能前后的渲染完全一致。

## 6. 诊断

| 码                  | Draft   | Strict | 原因                                                                  |
| ------------------- | ------- | ------ | --------------------------------------------------------------------- |
| `E_DUPLICATE_THEME` | error   | error  | 重名；使用内置保留名                                                  |
| `W_THEME_INVALID`   | warning | error  | 非法键/值、未知基、继承环、空名、不支持的 shape、`fontSize`、重复属性 |
| `W_UNKNOWN_TYPE`    | warning | error  | `types` 键不是已注册 Type                                             |
| `W_UNKNOWN_TRAIT`   | warning | error  | `traits` 键不是已注册 Trait                                           |

`W_THEME_NOT_APPLIED` 已退役。诊断指向主题声明或导致问题的属性条目；嵌套样式 span 暂不追踪。消息确定性，不以句号结尾。

Draft 下忽略非法值，主题其余部分生效；Strict 下同一个码升级为 error，文档无效且不渲染。

## 7. 安全与确定性

主题提供的字符串都是绘制值。SVG 后端会转义它写出的每个属性值（`fill`、`stroke`、文字颜色、背景、箭头颜色、字体族）。主题值不能引入新属性、元素或脚本。渲染器仍是纯函数 `scene → string`。

相同源码、registry 与主题选择产生相同 Theme、Scene 与 SVG。没有时间、随机数或依赖 locale 的格式化。数字由 Scene 与 SVG 层统一保留两位小数。

## 8. 增量不变量

- 主题语句是语义单元。编辑它会改变该单元的 topology key，因此 cached / patched 编译路径不会携带旧主题 spec；assembled / full 会重新计算。
- `PipelineSession` 在每次 update 时解析当前主题。文档主题编辑通过 `patchScene` 更新 Scene；由于只影响绘制，View 与 Layout 会复用，几何 key 不变。
- 选中主题消失时，会话报 `no-theme`，清空表现层，绝不返回旧 Scene；主题重新声明后以 full 恢复。
- 传给会话的 `Theme` 对象是固定的，文档主题编辑不会替换它。
- 每次会话结果都等于同一主题选项下的冷 `compile → present` 链。

## 9. 限制

- 只影响绘制；没有字号、间距、padding 或节点尺寸 token。
- 没有视图级主题选择，也没有 `ViewState` 持久化。
- 没有扩展主题；只有文档声明与内置主题。
- `types` / `traits` 的键是标识符，暂时写不出带命名空间的键。
- 颜色不按 CSS 语法校验；任何非空字符串都可接受，安全由 SVG 属性转义保证。
- 分组框始终使用 `group` 段；`graph:group` 类型样式不会用于分组框。

## 10. 实现状态

| 项                                        | 状态                                              |
| ----------------------------------------- | ------------------------------------------------- |
| `theme` 块收集与校验                      | 已实现（`@drawdown/theme`、`@drawdown/compiler`） |
| 内置 `default` 与 `blueprint` 主题        | 已实现                                            |
| 局部覆盖、继承与环处理                    | 已实现                                            |
| 类型 / Trait / 边 / 分组样式与 shape 覆盖 | 已实现                                            |
| 按名称、id 或 `Theme` 对象选择            | 已实现（`present`、`PipelineSession`）            |
| CLI `--theme` 与 Playground 选择          | 已实现                                            |
| 只影响绘制的几何保证                      | 已实现并有测试                                    |
| SVG 属性转义                              | 已实现                                            |
| 视图级主题、几何 token、扩展主题          | 暂缓                                              |
