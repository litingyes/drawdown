# RFC 0006 · 主题与渲染

- 状态：Accepted（V1 实现内置主题 + SVG；V1.3 增加声明式 Theme DSL；V1.4 增加可选几何 token）
- 阶段：设计对话第六阶段
- 对应决策：T-001 … T-022
- 实现：`packages/theme/src/*`、`packages/renderer/src/*`

## 1. Theme 是语义视觉映射

Theme 不是一组颜色变量，而是回答：

> 语义类型 `service`、Trait `critical`、关系类型 `directed-edge` 应该呈现成什么视觉对象？

因此 Theme 包含：

- Design Token（原始值）
- Semantic Mapping（类型 → 组件/形状/样式）
- Shape Registry
- 样式继承与变体
- 组件插槽（Component Slots）
- 几何 Token（圆角、间距、字号）
- 与 Renderer 无关的视觉描述

同一个模型套不同主题，可以输出技术文档、演示文稿、白板草图三种视觉，而模型身份不变。

## 2. Token 系统

Token 分四类：

| 类型      | 示例                        | 用途     |
| --------- | --------------------------- | -------- |
| Primitive | `#3b82f6`、`13`             | 原始值   |
| Semantic  | `color.accent`、`font.body` | 语义别名 |
| Component | `card.radius`               | 组件内部 |
| Geometry  | `node.minWidth`             | 布局可用 |

Token 独立于 CSS：CSS 只是 SVG/HTML 后端的输出载体，不是真理来源。

## 3. 样式解析

确定性优先级（从低到高）：

1. Renderer Defaults
2. Base Theme
3. Type Mapping
4. Trait Rules
5. Variant Rules
6. View Overrides
7. Element Overrides

运行时状态（hover / selected / focused）是独立的 State Overlay：

- 只修改绘制样式；
- 不修改尺寸与 padding；
- 否则每次选中都会触发布局重算。

V1 实现 1–4。V1.3 在内置主题之上增加声明式主题覆盖：类型绘制、Trait 强调、边与分组绘制、形状映射。V1.4 增加显式 `geometry` 对象，用于字号、间距、内边距与节点尺寸；布局相关 token 在布局前解析。仍然没有 View/Element Override 与状态覆盖；完整契约见[主题 DSL 规范](../spec/theme-dsl.md)。

## 4. 几何样式与绘制样式分离

必须分开：

- 几何样式：尺寸、内边距、字号、圆角——影响布局。
- 绘制样式：填充、描边、阴影、透明度——不影响布局。

这条约束保证「换主题不重排、选中不变形」。

V1.4 在 DSL 中把这条分离显式化：`geometry` 承载 `fontSize`、`labelFontSize`、`nodeGap`、`layerGap`、`padding`、`groupPadding`、`groupTitleHeight`、`minNodeWidth` 与 `nodeHeight`，只有这些 token 能移动 Layout；`shape`、`radius`、`strokeWidth`、`dash` 与颜色仍是纯绘制，因此既有文档的几何保持不变。

## 5. Shape Registry

形状是可扩展资源，不是枚举：

- 内置：`rounded-rect`、`rect`、`person`、`cylinder`、`queue`、`external`、`note`、`diamond`。
- 内置 `default` 主题使用其中 6 种；声明主题可以把任意节点类型映射到 8 种中的任意一种。基底主题与声明主题都没有设置 shape 时，使用 registry 的 shape hint。
- Shape Definition 描述路径/组件契约与几何契约（最小尺寸、文本区域）。
- Component 不等同于 Shape：Component 是带插槽与语义的视觉组件，Shape 是几何原语。

V1 没有 Component / Slot；节点文本直接居中绘制。

## 6. Scene Graph

Renderer-independent 的视觉中间表示：

```ts
interface SceneObject {
  id: string; // scene id
  kind:
    | "group"
    | "rect"
    | "ellipse"
    | "cylinder"
    | "diamond"
    | "note"
    | "path"
    | "text";
  bounds: Rect;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  text?: string;
  textColor?: string;
  fontSize?: number;
  points?: Point[];
  marker?: "end" | "both" | "none";
  semanticId?: string;
  a11y?: { role: string; label: string };
}
```

- Scene ID 与 Semantic ID 分开：`node:api` 是 scene object，`api` 是 semantic id。
- Scene 不包含业务语义，只包含绘制所需信息。
- 增量渲染通过 Scene Patch + 稳定 Scene ID 实现：Scene 确定性构建，未变化的对象保持上一版身份，补丁报告新增、更新、删除的 id 与最终 z-order。SVG 后端仍整体序列化 Scene。见[增量场景渲染规范](../spec/incremental-rendering.md)。

## 7. Renderer 后端

| 后端         | 定位                     | 状态        |
| ------------ | ------------------------ | ----------- |
| SVG          | 文档、导出、可访问性优先 | V1 唯一实现 |
| Canvas       | 大规模交互、性能         | Deferred    |
| HTML Overlay | 富文本、表单、交互组件   | Deferred    |

推荐 Hybrid Rendering：静态图形用 Canvas/SVG，富交互节点用 HTML Overlay。V1 从 SVG-first 开始。

Renderer 不拥有业务状态；`render(scene) → string` 是纯函数，保证确定性。

## 8. 可访问性

可访问性进入 Scene Graph，而不是最后补救：

- 每个对象可携带 `a11y.role` 与 `a11y.label`。
- 渲染器输出 `role`、`aria-label`、`data-semantic-id`。
- 顶层 SVG 有 `<title>` 与 `<desc>`。
- 未来的键盘导航、焦点管理、屏幕阅读器顺序属于交互运行时。

## 9. 导出与确定性

- 导出是独立 API：SVG、PNG/WebP、PDF、JSON。
- SVG 是 V1 的导出格式。
- 确定性渲染要求：相同输入 + 相同主题 → 字节一致；不使用时间、随机数、locale 相关格式。
- 数值统一四舍五入到 2 位小数。

## 10. V1 实现状态

| 项目                                                 | 状态                                            |
| ---------------------------------------------------- | ----------------------------------------------- |
| 内置 `default` 与 `blueprint` 主题                   | 已实现                                          |
| 类型 → 形状/颜色映射                                 | 已实现                                          |
| Trait 强调（critical/deprecated/externally-visible） | 已实现（改描边/虚线）                           |
| Scene Graph + semanticId + a11y                      | 已实现                                          |
| 增量 Scene Patch + 稳定 Scene ID                     | 已实现（`patchScene`、`PipelineSession.scene`） |
| SVG Renderer                                         | 已实现（含箭头 marker、分组、标签背景）         |
| 声明式 Theme DSL、继承与选择                         | 已实现（V1.3，[规范](../spec/theme-dsl.md)）    |
| 主题几何 token（字号、间距、节点尺寸）               | 已实现（V1.4，[规范](../spec/theme-dsl.md)）    |
| 图标 / 图片资产节点（V1.9）                          | 已实现（节点属性 + 类型 token；见 RFC 0008）    |
| Component / Slot / 通用 Asset Registry               | Deferred（图标/图片是第一种 asset 切片）        |
| Canvas / HTML Renderer                               | Deferred                                        |
| 导出 API                                             | Deferred                                        |

## 11. 已知限制

- 文本测量是近似值，SVG 在不同字体环境下的视觉宽度可能略有差异。
- 长标签不换行、不省略；节点宽度按单行估算。`nodeHeight` 是固定值，较大的 `fontSize` 需要手动配合。
- 边标签背景是简单矩形，不做避让。
- 内置主题有两套；声明主题支持绘制与可选几何 token；视图级选择、元素级覆盖与 `ViewState` 仍暂缓。
