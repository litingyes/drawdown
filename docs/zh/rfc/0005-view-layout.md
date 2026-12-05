# RFC 0005 · View 与布局

- 状态：Accepted（V1 实现内置 layered；ELK Deferred；V1.1 增加几何键复用；V1.2 增加视图选择与视图级分组；V1.4 接受主题几何 token 作为 intent 默认值；V1.5 实现 L2 软约束 `align` / `order` / `pin`；V1.6 实现 Compound Layout；V1.7 增加可选的稳定重排）
- 阶段：设计对话第五阶段
- 对应决策：L-001 … L-020
- 实现：`packages/view/src/*`、`packages/layout/src/*`、`packages/pipeline/src/*`

## 1. View 是投影，不是一张图

View 回答：从模型中选择什么、如何组织。

- View 不定义 SVG，不定义坐标。
- 同一个模型可以产生多张 View。
- View-level Grouping 是视图组织，不进入 Model。

V1 的投影曾是「全部展示」。V1.2 增加命名视图、`include` / `exclude` 选择器与视图级 `groups`；见[视图选择规范](../spec/view-selection.md)。方向仍来自选中视图，除非调用方覆盖。

## 2. Layout Graph 独立

语义图与布局图是两个对象：

| Semantic Graph         | Layout Graph                          |
| ---------------------- | ------------------------------------- |
| Element / Relationship | LayoutNode / LayoutEdge / LayoutGroup |
| 稳定 ID                | 引用语义 ID                           |
| 无坐标                 | 有坐标、尺寸、路径                    |
| 由模型决定             | 由布局引擎决定                        |

布局图可以重新生成、可以被缓存、可以被替换引擎重算，而不改变语义。

V1.1 增加 session 级的 `LayoutState` 快照：上一版 View、Layout 与解析后的 Layout Intent。它是复用的 adapter 输入，不属于 Semantic IR。V1.7 再增加一份每个块的放置快照（scope、layer、index 与横轴起点），供稳定重排使用；它同样是会话状态。

## 3. Layout Intent

用户表达布局意图，而不是坐标：

```
direction: right
align: [["A", "B"]]
order: [["B", "C"]]
pin: [["A", start]]
```

V1 只实现了 `direction`。V1.5 以如下名称实现 L2 软约束：

- `align` 把一组节点放到同一层：`right` 视图中是一列，`down` 视图中是一行。
- `order` 固定同层节点的交叉轴顺序；RFC 早先的 `after` 草图现在叫 `order`，主轴顺序仍然由关系表达。
- `pin` 把节点贴到本层交叉轴的 `start` 或 `end`；早先的 `A.left` 草图现在是相对方向的 `start` / `end`。

`layout` 与 `spacing` 不进入 view 块：引擎固定为 `layered`，间距是主题几何 token（V1.4）。完整契约见[布局约束规范](../spec/layout-constraints.md)。

## 4. 三级布局控制

| 级别 | 控制方式          | 用途                                                           |
| ---- | ----------------- | -------------------------------------------------------------- |
| L1   | Auto              | 完全自动布局                                                   |
| L2   | Soft constraints  | 方向、同层对齐、层内顺序、交叉轴钉边；间距来自主题几何（V1.4） |
| L3   | Explicit geometry | 固定坐标、端口、路径                                           |

原则：先自动，约束其次，几何最后。AI 不应生成 `x: 300, y: 120`。

## 5. 布局算法

不要只有一种算法：

| 算法                      | 适合             | 状态              |
| ------------------------- | ---------------- | ----------------- |
| Layered（Sugiyama / ELK） | 流程、依赖、架构 | V1.6 内置复合实现 |
| Stress / Force            | 关系网络         | Deferred          |
| Tree / Radial             | 层级、中心辐射   | Deferred          |
| Graphviz                  | 其他布局         | Deferred          |

布局引擎通过 `LayoutEngine` 适配器接入：

```ts
interface LayoutEngine {
  id: string;
  layout(view: ViewProjection, intent: LayoutIntent): LayoutResult;
}
```

冻结 `Layout Graph` 与 `Layout Intent` 两个接口，再实现 ELK Adapter，这样换引擎不需要推翻语言与语义模型。

## 6. 嵌套与复合布局

目标：子节点在容器内布局，容器可跨层连接。

- Compound Layout：容器先布局内部，再作为整体参与外层。
- Semantic Port 与 Layout Port 分离：业务接口与连接点不是同一件事。
- V1.6 实现：语义包含就是一个布局作用域。容器的直接子项（节点与子容器）先在内部排好，结果包上分组内边距与标题带，容器成为父级中的一个块。作用域递归；分层使用的边折叠到两端开始分离的最低作用域，路由仍发生在真实节点之间。
- 视图级分组不是作用域：它们仍是扁平覆盖层，框由成员派生，与 V1.2 的定义一致。
- 语义容器的扁平简化已经移除：同级容器永不重叠。视图组仍可以跨层并重叠，这是有意的设计。完整契约见 [V1.6 Compound Layout 规范](../spec/compound-layout.md)。

## 7. 稳定性与 ViewState

持续编辑时，布局不应每次大幅跳动。

设计：

- 保存 Previous Layout，作为下一次布局的软参考。
- 交互拖拽产生 Layout Override，而不是语义修改。
- 布局覆盖属于**独立的 ViewState**，不进 DSL、不进 Semantic IR。
- Revision + Cache + Stale Result Rejection。

V1.1 在几何键证明所有布局输入未变时复用上一版布局，并从新 View 重物化元数据；任一几何输入变化时原本做全量确定性重排，不用上一版坐标引导引擎。V1.7 增加可选的稳定重排（L-021）：`stability: "stable"` 时，存活块保持原来的层（绝不提前）、层内顺序与该层横轴起点；只合并新块，只移动受影响的层。方向变化、缺少快照或 invalid 区间会回退冷布局，冷布局仍是参考路径。`ViewState`、assisted 拖拽与位移上界仍然推迟（L-012）。完整契约见[稳定布局规范](../spec/stable-layout.md)。

## 8. 坐标与几何

- 单位：逻辑 CSS 像素。
- 坐标系：局部坐标 + 世界坐标；V1 直接输出世界坐标。
- `Geometry` 与 Semantic IR 分离。
- 布局结果只包含：节点矩形、组矩形、边折线、标签点。
- 布局执行环境计划为 Web Worker（L-014）；V1 在 CLI 进程内同步执行。

## 9. 质量评测

指标：

- 边交叉数、长度
- 节点重叠
- 容器包含正确性
- 标签可读性
- 布局稳定性（编辑前后的位移）
- 冷启动耗时与增量耗时

V1.6 可自动验证：确定性、同级容器不重叠、容器包含、方向与文本宽度；视觉质量仍需人工检查。V1.7 度量编辑前后的位移：多少节点矩形保持不变、移动、新增或删除。

## 10. V1.6 布局实现

内置 `layered` 引擎：

1. 由投影的组 `kind` 构建包含作用域；视图组仍是扁平覆盖层。
2. 把每条边折叠到两端开始分离的最低作用域。
3. 自底向上处理作用域。单个作用域内：最长路径分层（DFS + 回边保护）、四轮重心排序，再应用该作用域的 `align` / `order` / `pin`。
4. 在作用域内按方向分配坐标（down / up / left / right）；`left` 与 `up` 只在作用域内部镜像流向轴，绝不全局镜像。
5. 给容器内部包上 `groupPadding` 与 `groupTitleHeight`，容器成为父级中的一个块。
6. 放置完成后由成员矩形派生视图组框。
7. 边路由：跨层正交折线，同层直线，自环走侧边回路，始终在真实节点矩形之间。
8. 归一化根作用域，整体平移保证坐标不小于 padding，并去重相邻点。
9. 增量路径：比较几何键；复用几何并重物化元数据，或重算。稳定重排会传入上一版放置快照，冷重排不会。参见[增量视图投影与布局规范](../spec/incremental-view-layout.md)与[稳定布局规范](../spec/stable-layout.md)。

参数：`fontSize = 13`、`nodeGap = 56`、`layerGap = 120`、`padding = 40`、`groupPadding = 24`、`groupTitleHeight = 26`、`minNodeWidth = 120`、`nodeHeight = 48`。解析后的主题 `geometry` 会覆盖这些默认值；显式 `LayoutOptions` 字段又覆盖主题。

文本测量：无字体引擎，按字符启发式（CJK 全宽，拉丁 0.58 × 字号）；节点最小宽 120、高 48。

## 11. 已知限制

- 容器是布局块，但引用不同作用域节点的约束会被忽略；跨层行对齐与硬约束仍推迟。
- 无布局诊断；引擎仍然只报告几何。
- 边在节点矩形之间路由，可能穿过容器框；容器 Port 与边界附着推迟。
- 无 ELK Adapter，也无 Web Worker。稳定重排是可选项且层单调：它绝不把存活块拉到更早的层，因此长时间编辑会向外漂移，冷重排是显式复位。
- 文本测量是近似值，不同字体渲染可能有差异。
- 视图组是围绕成员的扁平覆盖层；成员分散在多个层时可能变宽或重叠。这与复合包含是两件事，也是有意的设计。

这些限制都记录在路线图中，并保持接口不变以便替换实现。
