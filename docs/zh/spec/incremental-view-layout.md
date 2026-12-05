# 增量视图投影与布局 · V1.1 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/view`、`packages/layout` 与 `packages/pipeline` 实现）
- 对应 RFC：[0005 View 与布局](../rfc/0005-view-layout.md)
- 相关：[V1.1 增量解析与增量编译](incremental.md)、[V1.1 语义依赖图](dependency-graph.md)、[V1.1 增量场景渲染](incremental-rendering.md)

## 1. 目的

编译已经可以增量执行，但 View 与 Layout 过去在每次编辑后都从头开始。本规范把增量会话延伸到呈现阶段：

```txt
上一版 View + Layout
          │
   文本编辑 → 增量编译
          │
     脏区 View 投影
          │
   几何键驱动的 Layout 复用
          │
   与全量渲染一致的结果
```

不变量是：

> 每次更新后，View 投影与 Layout 结果都与对最终文档从零执行 `project` 和 `layout` 完全相等。只有指纹证明所有布局输入未变时，才复用几何。

会话是一层保守的复用，不是第二个渲染器；冷的 `project()` 与 `layout()` 始终是参考路径。

## 2. Pipeline 会话 API

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, { path: "diagram.draw" });

const update = session.update({ start, end, newText: "Orders" });

update.view; // ViewProjection | undefined
update.layout; // LayoutResult | undefined
update.scene; // SceneGraph | undefined
update.scenePatch; // ScenePatch | undefined
update.stats.mode; // "cached" | "projected" | "relaid" | "full" | "invalid"
update.stats.layout; // "reused" | "recomputed" | "none"
update.stats.scene; // "reused" | "patched" | "rebuilt" | "none"
update.stats.compile.mode; // 编译器 session 的模式
```

`setText(text)` 委托给 `CompilerSession.setText`，然后应用同一条呈现更新路径。会话保存上一版 `LayoutState` 与 Scene；无效或未完成的文档没有 View、没有 Layout，也没有 Scene。Scene 复用与补丁见 [incremental-rendering.md](incremental-rendering.md)。

一次性入口与 CLI 行为一致：

```ts
import { present } from "@drawdown/pipeline";

const presented = present(compiled, { registry });

if (presented.status === "rendered") {
  presented.view;
  presented.layout;
}
```

`present` 默认从第一个 view 声明解析方向，显式传入 `direction` 时以参数为准，与 CLI 完全一致。传入的 registry 必须是编译时使用的那个。

## 3. View 投影复用

### 3.1 条目指纹

投影条目按语义 id 对齐，并逐字段比较：

| 条目 | 指纹                                                                            |
| ---- | ------------------------------------------------------------------------------- |
| 节点 | `id`、`type`、`label`、`traits`、`shape`、`parentId`、`order`                   |
| 组   | `kind`、`id`、`label`、`parentId`、`order`、`memberIds`                         |
| 边   | `id`、`type`、`label`、`source`、`target`、`directed`、`bidirectional`、`order` |

`shape` 与容器能力来自注入的 registry，因此 registry 变化会被观察到。属性、metadata、注释与空白不进入投影，不会弄脏投影。

### 3.2 顺序、组与边

- 元素按文档顺序投影；`order` 就是元素下标。
- 组的 `memberIds` 是父元素为该校容器的元素 id，按元素顺序排列，包含子组。
- 只有两端都是投影节点的关系才会成为边；端点落在容器上的边与全量投影一样被省略。
- 新元素会移动后续元素的 `order`，这些条目会被重建。这是有意的：投影对顺序敏感。
- view 头（`id`、`name`、`direction`、`constraints`）不属于任何条目指纹。方向或约束变化会复用全部条目，只产生新的 view 头。

### 3.3 计数与精确性

`reproject` 返回 `{ view, reused, rebuilt, removed }`：

- `reused`：从上一版 View 复用的对象数；
- `rebuilt`：字段变化或新增的条目数；
- `removed`：上一版中同类别已消失的条目数，包括节点变成组、组变成节点，以及不再被投影的边。

`reused + rebuilt` 是当前条目总数。首次投影为 `reused = 0`、`rebuilt = 条目数`、`removed = 0`。

增量与冷路径共用同一个构建器，因此结果在结构、可选字段存在性与顺序上都与 `project()` 一致。

## 4. Layout 几何复用

### 4.1 LayoutState

```ts
interface LayoutState {
  readonly view: ViewProjection;
  readonly layout: LayoutResult;
  readonly intent: LayoutIntent;
  readonly snapshot?: LayoutSnapshot;
  readonly stability?: "cold" | "stable";
}
```

状态同时保存 View、Layout 与解析后的 intent。保存 intent 是必要的：即使 View 不变，修改 `fontSize`、`nodeGap`、`layerGap`、`padding`、`groupPadding`、`groupTitleHeight`、`minNodeWidth`、`nodeHeight` 或 `direction` 也必须让几何失效。视图约束变化同样会让几何失效，因为约束是几何键的一部分。`snapshot` 与 `stability` 是 V1.7 为[稳定布局](stable-layout.md)增加的会话状态，不进入几何键。

### 4.2 几何键

几何键是所有可能改变几何的输入的规范化 JSON 指纹：

- intent：`direction`、`fontSize`、`nodeGap`、`layerGap`、`padding`、`groupPadding`、`groupTitleHeight`、`minNodeWidth`、`nodeHeight`；
- 视图约束：`align`、`order`、`pin`；
- 节点：`id`、`parentId`、`label`、`order`；
- 组：`id`、`kind`、`parentId`、`order`、`memberIds`；
- 边：`id`、`source`、`target`、`directed`、`bidirectional`、`order`。

组的 `kind` 必须进键，因为它决定一个组是复合作用域（`containment`）还是扁平覆盖层（`view`）；节点的 `parentId` 目前虽然可以由组成员关系推出，但保留它可以让键始终覆盖所有布局输入。复合布局没有其他新字段：作用域归属、块顺序与折叠边都由同一批投影字段推导。

以下字段有意不进键，因为它们不影响几何，重物化时从当前 View 读取：

- 节点的 `type`、`traits`、`shape`；
- 组的 `label`；
- 边的 `label`；
- view 的 `id`、`name`。

未来新增任何布局输入时都必须加入键；只影响元数据的字段则必须重物化。

### 4.3 重物化

当键相同且存在上一版状态时：

1. 节点保留缓存的 `x`、`y`、`width`、`height`，其余字段来自当前 View。
2. 边保留缓存的 `points`；`labelPoint` 由这些点重新计算，因此边的标签可以出现或消失而不会移动边。
3. 组保留缓存矩形；按深度与声明顺序排序，规则与全量布局完全一致；没有缓存几何的组就是全量布局会跳过的空组。
4. 画布的 `width`、`height` 与输出 `direction` 来自缓存结果与解析后的 intent。

结果是新的 `LayoutResult`：缓存的几何 + 当前的元数据。上一版坐标不会反过来引导布局引擎。

### 4.4 回退

以下情况执行完整的 `layoutLayered`：

- 没有上一版状态；
- 几何键不同；
- 某个节点或边的缓存几何缺失（防御性判断）。

回退是正常的，它可能移动既有节点。V1.7 起调用方可以选择[稳定布局](stable-layout.md)：几何键不同时，上一版放置会引导分层、层内顺序与层起点，存活块留在原位。冷回退仍是参考路径，稳定路径有独立契约。

## 5. 模式选择

`stats.mode` 描述呈现路径；`stats.compile` 描述编译路径，两者可以不同。

| 模式        | 前置条件                                                  | 工作                             |
| ----------- | --------------------------------------------------------- | -------------------------------- |
| `cached`    | 有上一版呈现；view 头未变；没有条目重建或移除；几何键相同 | 复用 View 与 Layout              |
| `projected` | 有上一版呈现；View 条目或 view 头变化；几何键相同         | 脏投影 + 重物化 Layout 元数据    |
| `relaid`    | 有上一版呈现；几何键变化                                  | 按需脏投影 + 全量确定性布局      |
| `full`      | 没有可复用的上一版呈现（初始或恢复后）                    | 全量投影 + 冷布局                |
| `invalid`   | 编译状态不是 `valid`                                      | 不返回 View/Layout；清空缓存状态 |

`stats.layout` 仍然只有 `reused` 与 `recomputed`：稳定重排是重算的一种，不是第五种模式。它的位移计数见[稳定布局规范](stable-layout.md)。

典型编辑：

| 编辑                                                   | 编译              | 呈现        |
| ------------------------------------------------------ | ----------------- | ----------- |
| 注释、空白、属性、metadata                             | cached 或 patched | `cached`    |
| trait、type/shape（节点/容器类别不变）、边标签、组标签 | patched           | `projected` |
| 节点标签、增删节点或边、方向                           | 视情况而定        | `relaid`    |

## 6. 无效文档与恢复

- 只有 `valid` 的编译状态才会产生 View 与 Layout。
- 使文档变成 `invalid` 或 `incomplete` 的编辑会清空缓存的 View、Layout 与 `LayoutState`。会话绝不把上一版呈现当作当前结果返回。
- 下一次有效编辑走 `full`：从零投影并布局，避免陈旧结果跨越无效区间。
- 越界编辑仍然抛出 `RangeError`，会话状态保持不变。

## 7. 等价性与诊断

每次更新的公开结果都是普通 `CompileResult` 加上可选的 `view` 与 `layout`。测试会把每次更新与全新的 `compile` → `project` → `layout` 链路比较：

- `state`、AST、CST、源码映射、views、themes、imports 与诊断来自编译器 session；
- `view` 与 `project(compiled.state.document, options)` 深度相等；
- `layout` 与 `layout(view)` 深度相等。

两条路径使用同一个 registry。测试不设耗时上界；等价性与“不返回陈旧结果”才是要求。

## 8. 限制

V1.1 有意停在几何复用：

- 词法仍是全文档，语法窗口仍是顶层语句（见 [incremental.md](incremental.md)）；
- View 投影仍遍历所有元素与关系：它复用对象，但不跳过遍历；
- 布局只做“复用或重算”：V1.7 的可选[稳定路径](stable-layout.md)会用上一版放置引导重算，但几何从不增量打补丁，仍然没有位移上界，也没有 `ViewState`；
- Scene Graph 保持增量，但 SVG 后端仍整体序列化 Scene；见 [incremental-rendering.md](incremental-rendering.md)；
- View 选择与视图级分组由重投影处理（见 [view-selection.md](view-selection.md)）；复合作用域在每次全量布局时由投影组类型与成员关系重建；跨文件 import 仍不在范围内；
- 会话是同步的，不对并发调用者安全。

稳定重排已在 V1.7 以可选模式落地（M2、L-012），并有独立的质量契约，因为它无法承诺与冷布局逐字段相等。`ViewState`、assisted 拖拽与位移上界仍推迟。

## 9. 测试与指标

- 覆盖每种呈现模式的脚本化编辑：注释、属性、trait、type、边标签、组标签、节点重命名、增删、方向与无效恢复；
- 对带引号的标签与属性值做确定性值编辑 fuzz，每次更新都与全量链路比较；
- 确定性结构 fuzz：破坏文档、在无效状态上断言等价，再恢复到最后一个有效文本；
- 复用断言：未变 View 条目保持对象 identity；只改元数据时几何不变；标签与结构变化时几何重算；
- Scene 补丁断言：每次更新都等于冷构建的 `buildScene`，未变化的 Scene 对象保持 identity；
- 选项变化（`fontSize`、`nodeGap`、`minNodeWidth`、`nodeHeight`、显式方向）绝不能被陈旧的 `LayoutState` 掩盖；
- 一个扁平几何锁测试固定住没有容器组的文档的 V1.5 `LayoutResult` 指纹，防止复合布局悄悄移动它们；
- 复合布局的重排断言（标签变化重算、属性变化复用、每次更新等于冷布局）沿用与扁平用例相同的全链路比较；
- 稳定重排有独立测试（`test/layout/stability.test.ts`、`test/pipeline/stability.test.ts`）：断言冷路径不变、存活块保持层与顺序、位移被报告、稳定场景仍等于当前布局的冷 `buildScene`；
- 现有 formatter、CST、编译器与 golden SVG 测试保持不变。
