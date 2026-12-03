<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 主题与渲染

主题是语义到视觉的映射，不是一组 CSS 变量。它回答：`service`、`critical`、`directed-edge` 应该变成什么形状、填充、描边和文字颜色？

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

`diamond` 是 Scene 支持的形状，但内置主题还没有把任何类型映射到它。等 Theme DSL 生效后，自定义主题可以这样做。

## Trait 增加强调

Trait 是语义；是否改变绘制由主题决定。内置主题有三种强调：

<ExampleCard id="theme-traits" :example="data.examples['theme-traits']" />

- `critical`：更粗的红色描边。
- `deprecated`：虚线描边。
- `externally-visible`：青绿色描边。

解析顺序是先类型样式，再 Trait 强调。它们都不会改变节点尺寸或位置。

## Scene Graph 与可访问性

Scene 对象同时带渲染 id（如 `node:api`）与语义 id（如 `api`）。SVG 后端会输出：

```html
<rect data-semantic-id="api" role="img" aria-label="Order API" ... />
```

顶层 SVG 还有 `<title>`、`<desc>`、`role="img"` 和来自 graph 标题的 `aria-label`。标签与属性在进入文档前会做 XML 转义。

Scene 也是增量渲染的单位。未变化的对象在更新之间保持身份；patch 列出新增、更新、移除的 scene id。SVG 后端每次仍会序列化整个 Scene；见[增量会话](/zh/examples/incremental)。

## 还没有实现

自定义 Theme DSL 可以解析、会保留，但**不会生效**。`theme` 块会报 `W_THEME_NOT_APPLIED`，不改变渲染。本页的 Blueprint 是文档定义的一个普通 `Theme` 对象，不是语言功能。

Component / Slot、Canvas/HTML 后端、PNG/PDF 导出、键盘导航都还在后续。V1 的生产路径只有内置主题 + SVG 后端。

## 可以试什么

在 [Playground 的形状示例](/zh/playground?example=theme-shapes)里：

1. 在 Default 与 Blueprint 之间切换主题。SVG 变了，Layout tab 没变。
2. 给节点加 `with critical`。描边强调变了，几何不变。
3. 切到 SVG tab，搜索 `data-semantic-id`。每个节点和边都有。
4. 在标签里加 `<` 或 `&`。SVG 文本会被转义，而不是注入。
