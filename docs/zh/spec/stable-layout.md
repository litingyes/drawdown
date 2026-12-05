# Drawdown Stable Layout · V1.7 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/layout` 与 `packages/pipeline` 实现）
- 对应决策：L-012、L-021
- 相关：[RFC 0005 · View 与布局](../rfc/0005-view-layout.md)、[V1.1 增量视图投影与布局](incremental-view-layout.md)、[V1.5 布局约束](layout-constraints.md)、[V1.6 Compound Layout](compound-layout.md)、[V1 IR 规范](ir.md)

本规范定义稳定布局重排（stable repositioning）：一个可选的布局模式，用上一版布局作为软参考引导重算，让一次编辑不会把整张图重排。

## 1. 目的

冷布局是确定性、无状态的：同样的 View 与 `LayoutIntent` 永远产出同样的 `LayoutResult`。也正因为无状态，只要任何一个布局输入变化——标签、节点、边、约束——下一次布局就从零计算，所有节点都可能移动。

连续编辑时这恰恰是错的体验：加一个节点不该让每一层重新居中，删一条边不该把下游节点全部往上拽。

V1.1 解决了便宜的一半：几何键证明所有输入未变时复用几何。稳定重排解决另一半：必须重算时，把上一版布局当作分层、层内顺序与层起点的软参考。它需要单独的质量契约，因为稳定布局无法承诺与冷布局逐字节相等。

冷布局仍是参考路径。稳定路径是显式选项，对同样的 `(view, intent, previous)` 输入确定，且不增加节点集合、不改变语义。

## 2. 范围

目标：

- 存活块保持原来的层与层内顺序。
- 成员仍存活的层保持原来的横轴起点；发生变化的层按新的横轴范围居中。
- 新块按声明顺序确定性地插入。
- 未选择该模式时，冷布局、View 投影、Scene Graph 与 SVG 输出逐字节不变。
- 报告位移，供测试、Playground 与后续质量评测使用。
- 分层引擎、`LayoutIntent`、`LayoutResult` 与 `LayoutEngine` 保持可替换。

非目标：

- `ViewState`、拖拽产生的布局覆盖、位移上界与 assisted mode。它们依赖交互运行时，继续保持 Deferred（L-012）。
- 硬约束、跨层行对齐、容器 Port 与 ELK 适配器。
- Web Worker 执行。会话仍同步。
- 修改 DSL、Typed IR 或文本投影。稳定性是布局状态，不是文档状态。
- 新的布局算法。只有内置分层引擎读取快照。

## 3. 术语

| 术语     | 含义                                                                 |
| -------- | -------------------------------------------------------------------- |
| 稳定重排 | 一次重算：存活块保持上一版的层、层内顺序与层起点。                   |
| 布局快照 | 会话内记录上一版每个块的 scope、layer、index 与横轴起点；不进入 IR。 |
| 稳定层   | `max(冷层, 上一版层)`；当前驱被吸附到更晚的层时才继续推进。          |
| 稳定顺序 | 存活块按上一版层内顺序排列，新块按声明顺序合并。                     |
| 层起点   | 一层在作用域内容坐标系里的横轴起始位置。                             |
| 位移     | 两次布局之间保持、移动、新增与删除的节点矩形。                       |

## 4. 入口与状态

稳定重排是 `relayout` 的一个模式：

```ts
import { relayout } from "@drawdown/layout";

const first = relayout(view, undefined).state;

const next = relayout(editedView, first, { stability: "stable" });

next.geometry; // "recomputed"
next.movement; // { kept, moved, movedIds, added, removed }
next.state.snapshot; // 供下一次编辑使用的快照
next.state.stability; // "stable"
```

呈现会话暴露同一个模式：

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, { stability: "stable" });
const update = session.update(change);

update.stats.layout; // "reused" | "recomputed"
update.stats.movedLayoutObjects;
update.stats.keptLayoutObjects;
update.movement;
```

`LayoutOptions.stability` 不是几何 token，不进入几何键。它只决定是否用上一版快照引导布局，并与几何键一起参与复用门控。

`LayoutState` 携带模式与快照：

```ts
interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
  readonly snapshot?: LayoutSnapshot;
  readonly stability?: "cold" | "stable";
}
```

`layout()`、`present()` 与 CLI `build` 始终是冷布局：它们没有上一版布局，稳定性没有意义。一次性渲染永远是冷参考。

## 5. 布局快照

```ts
interface BlockSnapshot {
  /** containment 组 id；根作用域为 null。 */
  readonly scope: Id | null;
  readonly layer: number;
  readonly index: number;
  readonly crossOffset: number;
}

interface LayoutSnapshot {
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
}
```

- `relayout` 在每次重算时记录快照，冷、稳定两种模式都记录。没有快照的状态（例如调用方自行构造）只能回退冷布局。
- 块是叶子节点或容器块；容器内部以自己的 id 记录自己的块。
- `scope` 防止“移动到另一个容器”的块继承无意义的层与序号：这类块按新块处理。
- 快照是会话状态，不进入 `LayoutResult`、View、Typed IR 或 Scene，也不参与渲染。

## 6. 稳定分层

对每个作用域，在冷分层（最长路径 + `align`）之后：

```
按 (冷层, 声明下标) 排序 ids：            // 合法拓扑序
  base   = 冷层
  hint   = 上一版快照中同一 scope 的 layer（没有则 undefined）
  wanted = hint === undefined ? base : max(base, hint)
  wanted = max(wanted, max(layer[前驱] + 1))
  layer[id] = wanted
layers = compact(layers)
```

规则：

- 存活块永远不早于它原来的层。删边不会把下游节点往上拽，布局保持用户看到过的形状。
- 前驱被吸附到更晚的层时，后继会被继续推进。处理顺序是合法拓扑序（冷层、再声明顺序），因此有向边的分层优先级始终成立。
- 带 `align` 约束的作用域跳过吸附：显式意图保持冷层，稳定只作用于层内顺序。
- 之后压实空层。因此“整层节点被删除”仍会让其后层前移；契约是层单调，而不是绝对坐标不变。
- 新块、跨作用域的块、没有任何存活成员的作用域使用冷分层。

## 7. 稳定层内顺序

对每个至少有一个存活成员的层：

```
存活者保持上一版相对顺序
对每个新成员（声明顺序）：
  anchor = 声明在它之前的存活成员中最大的上一版 index，没有则 -1
  key    = 存活者：上一版 index * 2
           新成员：anchor * 2 + 1
按 (key, 声明下标) 排序
```

这是一次稳定合并：新块插到“声明在它之前的最后一个存活块”之后，没有则插到最前。

`order` 与 `pin` 约束最后执行并覆盖稳定顺序。它们是显式意图，所以使用约束的文档仍可能看到存活节点重排。

作用域没有任何存活成员（全新作用域）时改跑冷布局的 barycenter；已有作用域里的全新层按声明顺序合并。

## 8. 稳定放置

层仍由现有引擎放置，只新增两个输入：

- **层起点**：对每一层收集存活成员的上一版 `crossOffset`。恰好一个值时复用；没有值（新层）或有多个值（以前属于不同层）时，按新的 `maxCross` 居中，与冷布局一致。
- **横轴范围**：作用域内容在横轴上的尺寸取 `max(起点 + 层横轴尺寸)`，而不是 `maxCross`。冷路径下两者相等，所以冷输出不变。

层内仍按 `nodeGap` 从层起点顺序排列，流向轴也不变：层仍在前一层尺寸加 `layerGap` 之后开始。

由此可得：

- 块矩形只会在以下情况变化：本层起点、自身尺寸、同层排在它前面的块尺寸、本层沿流向轴的尺寸、前序层沿流向轴的范围。
- 新增一个很宽的节点，不会让未变化的层重新居中。
- 不同层的起点可能不如冷布局居中。稳定优先；随时可以退回冷布局。

## 9. 位移

```ts
interface LayoutMovement {
  readonly kept: number;
  readonly moved: number;
  readonly movedIds: readonly Id[];
  readonly added: number;
  readonly removed: number;
}
```

- 只度量节点矩形，按新布局的节点顺序给出 id。组框由成员派生、边由端点派生，不单独计数。
- `kept + moved` 是存活节点数；`added` 是没有上一版矩形的新节点；`removed` 是上一版存在、新版消失的节点。
- 只要存在上一版状态，`relayout` 就报告位移；复用几何时存活节点计入 `kept`，没有位移。
- `PipelineSession` 暴露 `movedLayoutObjects` 与 `keptLayoutObjects`，并在更新结果上给出完整 `movement`。

## 10. 复用、回退与模式

模式参与复用判断：

| 情况                                           | 结果                              |
| ---------------------------------------------- | --------------------------------- |
| 有上一版状态、模式相同、几何键相等             | `geometry: "reused"`，无位移      |
| 有上一版状态、模式不同、几何键相等             | 按请求模式重算                    |
| 稳定请求，有快照且方向相同                     | 稳定重算                          |
| 稳定请求，无快照或方向不同                     | 冷重算并记录新快照                |
| 无上一版状态、invalid 文档、视图或主题选择失败 | 冷布局 / 无布局；会话清空陈旧状态 |
| 几何 token 变化                                | 用新几何稳定重算；层与顺序保持    |

方向变化回退冷布局：上一版的层与横轴起点属于另一个流向轴。文档变为 invalid 会清空 `LayoutState`，下一次有效编辑是冷 `full` 布局并采集新快照，之后恢复稳定。

## 11. 不变量

1. **确定性**：相同 `(view, intent, previous)` 产出相同布局、快照与位移。
2. **有效性**：同作用域兄弟块不重叠；子块在容器框内；`align` / `order` / `pin` 成立；有向边连接严格有序的层；边端点落在节点边界。
3. **无变化时稳定 ≡ 冷**：视图未变时的稳定重算与冷布局逐字节相同，层、顺序与起点都一样。只有结构变化时两者才会分叉。
4. **层单调**：存活块的层不早于上一版（整层被删后的压实会让后续层整体前移）。
5. **顺序保持**：层内存活块的相对顺序不变，除非 `order` / `pin` 覆盖。
6. **局部性**：层起点与流向轴起点的变化是跨层影响的唯一来源；其它层的编辑不会让未变化的层重新居中。
7. **呈现等价**：Scene 仍等于对会话当前 `LayoutResult` 的冷 `buildScene`；未移动节点保持 Scene 对象 identity。

## 12. 限制

- 只有内置分层引擎读取快照。替换引擎拿到同样的 `LayoutIntent`，需要定义自己的稳定性契约。
- 长时间编辑会让层向外漂移：删边不会把块拉回。显式复位方式是冷重排（新建 `PipelineSession`、调用 `layout()` 或重新打开文档）。
- 层起点按层复用，多次结构编辑后列或行可能不如冷布局居中。
- 有存活成员的作用域跳过 barycenter 交叉优化，新节点可能带来冷布局会消除的交叉。
- 没有 `ViewState`、位移上界、手动覆盖与 Web Worker。
- 稳定重排仍是“带结构引导的完整确定性布局”，不是增量几何补丁。

## 13. 测试与指标

- `test/layout/stability.test.ts`：冷等价、层吸附、顺序合并、起点复用、约束优先、复合包含、位移计数、确定性、模式切换、方向回退，以及一段复合文档上的确定性编辑序列。
- `test/pipeline/stability.test.ts`：初始冷链路、一次不移动存活节点的编辑、Scene 对象 identity、属性复用、invalid 恢复、方向变化与主题几何变化。
- `test/layout/compat.test.ts` 与 golden SVG 不变：冷路径保持 V1.5 / V1.6 的字节。
- `test/docs/stability.test.ts` 用文档示例跑冷、稳定两个会话，并锁定位移数值。

## 14. 示例

```draw
graph "Checkout" {
  customer: person "Customer"
  web: application "Web Store"
  api: service "Orders API"
  pay: service "Payments"
  db: database "Orders DB"
  queue: queue "Events"
  customer -> web
  web -> api
  api -> pay
  api -> db
  api -> queue
}
```

默认方向是 `down`。布局有四层：customer、web、api，以及 pay / db / queue 所在的最后一行。

**往最后一行加一个节点。** 追加

```draw
audit: service "Audit log with a very long label"
api -> audit
```

冷布局因为这一行变宽而重新居中前三层，customer、web、api 都会移动。稳定布局让每个存活矩形保持原位，把 `audit` 放在 `queue` 之后：`kept = 6`、`moved = 0`、`added = 1`。

**删一条边。** 删掉 `web -> api`。冷布局把图压成两层，移动五个节点。稳定布局保持所有矩形与层：`moved = 0`。

**改一个属性。** 给 `api` 加 `{ timeout: 30 }` 不改变任何几何输入，几何键相等，直接复用布局，位移为零。

## 15. V1.7 实现状态

- 已落地：`LayoutStability`、`LayoutSnapshot`、`LayoutMovement`、`layoutScopes`、快照引导的层 / 顺序 / 起点重排、`relayout` 模式门控、`PipelineSession` 稳定性与位移统计。
- 未落地：`ViewState`、assisted 拖拽、位移上界、布局覆盖、ELK 适配器与 Web Worker。
- 未选择稳定性时，冷布局、View 投影、Scene Graph 与 SVG 后端逐字节不变。
