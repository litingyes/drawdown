<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 主题与渲染

主题是语义到视觉的映射，不是一组 CSS 变量。它回答：`service`、`critical` 或一条 `directed-edge` 应该变成什么形状、填充、描边和文字颜色？

渲染器再把 Layout 变成 Scene Graph：一个与渲染后端无关的矩形、路径、文字列表，带稳定 id 与可访问性属性。SVG 后端把这个 Scene 序列化。

## 类型变成形状

<ThemeCompare id="theme-shapes" :example="data.examples['theme-shapes']" />

内置主题把每种 graph 类型映射到形状与样式。映射只影响绘制，不影响几何——所以上面两张图的节点位置和画布尺寸完全相同。

| 类型          | 形状     | 填充 / 描边角色 |
| ------------- | -------- | --------------- |
| `person`      | 人形     | 暖色强调        |
| `application` | 圆角矩形 | 蓝色强调        |
| `service`     | 圆角矩形 | 浅蓝            |
| `database`    | 圆柱     | 绿色            |
| `queue`       | 队列     | 紫色            |
| `external`    | 虚线矩形 | 中性、虚线      |
| `note`        | 便签     | 琥珀色          |
| `group`       | 组框     | 浅背景 + 边框   |

`diamond` 是 Scene 支持的形状。声明主题可以把任意类型映射到它，见下一节。

## 声明主题

`theme` 块是叠加在内置或已声明基底上的局部覆盖层。文档中第一个声明的主题默认生效，不再产生警告。

<ExampleCard id="theme-custom" :example="data.examples['theme-custom']" />

示例声明了两个主题。`Paper` 设置背景、字体族、`service` 类型样式、把 `queue` 映射成菱形的类型样式、Trait 强调、边与分组绘制。`Night` 继承 `Paper` 并覆盖深色部分，因此不必重复共享调色板。

键就是普通的属性值，所以主题是数据而不是代码：

```draw
theme "Night" {
  extends: "Paper"
  background: "#0f172a"
  types: {
    service: { fill: "#1e293b", stroke: "#38bdf8", textColor: "#e2e8f0" }
  }
  edge: { stroke: "#64748b", labelColor: "#cbd5e1", labelBackground: "#0f172a" }
}
```

完整键表、继承与校验规则见 [V1.3 主题 DSL 规范](/zh/spec/theme-dsl)。

## 选择主题

同一份源码与布局可以用另一个已声明主题渲染。第二张卡片使用 `Night`；文档中除了选中的主题之外没有任何变化。

<ExampleCard id="theme-custom-night" :example="data.examples['theme-custom-night']" />

选择优先级：显式 `Theme` 对象 → 显式名称或 id → 首个声明主题 → 内置 `default`。CLI 用法：

```bash
pnpm exec drawdown build platform.draw --theme Night
pnpm exec drawdown build platform.draw --theme blueprint
```

在 Playground 中，Theme 控件列出 `auto`、内置主题和所有声明主题。选择保存在 `theme` 查询参数里，因此带主题的示例可以直接分享：

```text
/zh/playground?example=theme-custom&theme=Night
```

未知名称是调用方错误，不是编译错误：`present` 返回 `unknown-theme`，会话报 `no-theme` 且不返回旧 Scene，CLI 不写文件并以非零码退出，Playground 回落到 `auto`。

## Trait 增加强调

Trait 是语义；是否改变绘制由主题决定。内置主题有三种强调：

<ExampleCard id="theme-traits" :example="data.examples['theme-traits']" />

- `critical`：更粗的红色描边。
- `deprecated`：虚线描边。
- `externally-visible`：青绿色描边。

解析顺序是先类型样式，再 Trait 强调。它们都不会改变节点尺寸或位置。声明主题可以用 `traits: { ... }` 覆盖或新增强调。

## Scene Graph 与可访问性

Scene 对象同时带渲染 id（如 `node:api`）与语义 id（如 `api`）。SVG 后端会输出：

```html
<rect data-semantic-id="api" role="img" aria-label="Order API" ... />
```

顶层 SVG 还有 `<title>`、`<desc>`、`role="img"` 和来自 graph 标题的 `aria-label`。标签与属性在进入文档前会做 XML 转义。主题提供的绘制值走同样的转义，因此主题不能注入属性或脚本。

Scene 也是增量渲染的单位。未变化的对象在更新之间保持身份；patch 列出新增、更新、移除的 scene id。SVG 后端每次仍会序列化整个 Scene；见[增量会话](/zh/examples/incremental)。

## 校验

非法主题值不会打断 Draft 编辑。该字段报 `W_THEME_INVALID` 并被忽略，主题其余部分继续生效。Strict 把同一个码升级为 error，文档变成 invalid。重名与保留名 `default` / `blueprint` 是 `E_DUPLICATE_THEME` 错误。示例见[编译器页面](/zh/examples/compiler)。

## 还没有实现

V1.3 的主题只影响绘制。`fontSize`、节点尺寸、间距等几何 token 会被拒绝；字号、间距与 padding 仍在[路线图](/zh/roadmap)上。主题不能按视图选择，不能从 npm 扩展加载，也不能引入 Component / Slot。

Component / Slot、Canvas/HTML 后端、PNG/PDF 导出、键盘导航都还在后续。V1 的生产路径是内置主题 + SVG 后端。

## 可以试什么

在 [Playground 的声明主题示例](/zh/playground?example=theme-custom)里：

1. 改 `Paper` 的背景。画布变了；Layout tab 没变。
2. 在 `auto`、`Night` 与 `blueprint` 之间切换。布局不变，绘制变化。
3. 加第三个主题并写 `extends: "Night"`。文本一合法，它就出现在 Theme 控件里。
4. 删掉一个 `fill`，观察基底类型样式透出来。
5. 重命名主题但保持选择。在名称恢复之前，会话报 `no-theme`。
6. 写 `fontSize: 20` 并打开 Strict。Draft 警告并忽略；Strict 拒绝文档。
7. 给颜色值加 `<`，查看 SVG。值会被转义。
