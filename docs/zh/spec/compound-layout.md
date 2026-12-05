# Drawdown Compound Layout · V1.6 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/view` 与 `packages/layout` 实现）
- 对应决策：L-002、L-010、L-018、L-020
- 相关：[RFC 0005 · View 与布局](../rfc/0005-view-layout.md)、[V1.2 视图选择](view-selection.md)、[V1.5 布局约束](layout-constraints.md)、[V1.1 增量视图投影与布局](incremental-view-layout.md)、[V1 IR 规范](ir.md)

本规范定义 Compound Layout：语义容器先把内部排好，再作为整体参与父级布局。视图级分组仍是扁平覆盖层，不参与这个递归。

## 1. 范围

目标：

- 让语义包含成为真正的布局作用域：容器有自己的内部坐标系，同级容器不能重叠。
- 保持布局图、`LayoutIntent`、`LayoutResult` 与 `LayoutEngine` 接口不变。
- 没有语义容器组的文档与 V1.5 逐字节一致，包括视图级分组与 L2 约束。
- 增量几何 key 仍然诚实：key 不变就意味着几何不变，冷布局仍是参考路径。
- 布局仍然无诊断、确定性。

非目标：

- Port；把边接到容器边界。
- 绕开容器的边路由；容器感知的路径。
- 跨层行对齐、硬约束、`ViewState` 与 Web Worker。稳定布局已在 V1.7 落地，不在本规范范围。
- 修改 DSL、语法、Typed IR 或文本投影。
- 修改视图级分组的节点选择与组织方式。

## 2. 术语

| 术语       | 含义                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| 布局作用域 | 一个语义容器的内部，或根作用域。                                                                |
| 布局块     | 作用域的一个直接子项：叶子节点，或包好内部的容器。                                              |
| 内部       | 在加上外层 chrome 之前，作用域直接布局块的位置。                                                |
| Chrome     | 包在容器内部外的分组内边距与标题带。                                                            |
| 折叠边     | 投影到“两端开始分离”的那个作用域的 Relationship：它驱动块之间的分层，而不是真实节点之间的分层。 |
| 视图组     | `kind: "view"` 的视图级扁平分组；框由成员派生，永不形成作用域。                                 |
| 容器组     | `kind: "containment"` 的语义容器；形成作用域并成为一个块。                                      |

## 3. 投影契约

`ProjectedGroup` 增加 `kind`：

```ts
type GroupKind = "containment" | "view";

interface ProjectedGroup {
  readonly kind: GroupKind;
  readonly id: Id;
  readonly label: string;
  readonly memberIds: readonly Id[];
  readonly parentId?: Id;
  readonly order: number;
}
```

- `containmentGroups()` 产出 `kind: "containment"`；`memberIds` 是选中的直接子项，包含子容器。
- `viewGroups()` 产出 `kind: "view"`；`memberIds` 是可见叶子节点，`parentId` 为空，组永不形成作用域。
- 增量投影的 Group 指纹包含 `kind`。
- 节点的 `parentId` 指向视图组时，它仍是根块：视图组组织画面，不组织布局层级。

## 4. 作用域树

布局从 View 投影构建作用域树：

1. 只有 `kind: "containment"` 的组是作用域。
2. 直接子项来自每个容器的 `memberIds`；每个 id 只被认领一次，先声明者胜。
3. 没有被任何容器认领的节点是根块。
4. 作用域子项按投影的 `order`（元素下标）排序，节点与子容器在同一个序列里。
5. 空作用域保留在树里，但不产生块（见 §5）。
6. `depth` 是容器祖先数量；视图组 depth 为 0。

### 4.1 边折叠

对每条投影边：

1. 构建每个端点的祖先链（根在前的容器序列）。
2. 取最长公共前缀；前缀最后一个组就是作用域，前缀为空时是根作用域。
3. 把每个端点映射到该作用域中包含它的直接子项：共享的组，或叶子节点本身。
4. 以这些块 id 把折叠边加入该作用域。

折叠边驱动分层、重心排序与块内顺序。真实边仍保留真实节点 id，并在放置后于真实节点矩形之间路由（§7.5）。

自环两端相同，仍由分层跳过；映射到同一个块的关系在该作用域跳过，它们的端点在更深的作用域分离。

## 5. 块模型

令 `gp = intent.groupPadding`，`th = intent.groupTitleHeight`。

容器 `g` 的内部放置范围为 `Cg`（内容包围盒的宽高，与方向无关）：

```text
blockWidth(g)  = Cg.width  + 2 * gp
blockHeight(g) = Cg.height + 2 * gp + th
childOffset    = (blockX + gp, blockY + th + gp)
```

叶子节点的块尺寸就是测量出的节点尺寸，与 V1 相同。

默认 token 下，单个 120×48 节点产生 168×122 的块，与 V1.5 派生出的框尺寸相同。内部为空的容器不产生块；如果一个容器的成员全是空容器，它也为空。空框不占空间，也不会出现在 `LayoutResult.groups`。

## 6. 放置

每个作用域由确定性的分层求解器自底向上独立放置。单个作用域内：

1. 从折叠边构建有向前驱/后继；跳过无向边与自环，与 V1 相同。
2. 最长路径分层，带环访问保护。
3. 应用该作用域的 `align` 组，压缩层下标。
4. 四轮重心排序，按作用域子项顺序兜底。
5. 应用 `order`，再应用 `pin`。
6. 测量每层：流向轴取该层最大块，交叉轴为块尺寸之和加上相邻块的 `nodeGap`。
7. 流向轴总长度为层长度之和加上层间 `layerGap`；交叉轴总长度为最大层的交叉长度。

坐标从作用域内容原点 `(0, 0)` 开始；画布 padding 只在根作用域应用（§7.4）。交叉轴上较短的层在最大层内居中，与 V1 相同。

### 6.1 方向

所有作用域使用同一个 `direction`。`right` / `left` 的流向轴是 x，`down` / `up` 是 y。`left` 与 `up` 在作用域内部镜像流向轴：

```text
axisStart = axisExtent - cursor - layerAxis
```

其中 `cursor` 包含前面层与间距。交叉轴顺序不变。没有全局镜像，所以嵌套内部不会跑出所在框；对扁平文档，结果与 V1 的画布后镜像完全一致。

### 6.2 作用域内的约束

约束属于拥有其目标的作用域：

- `align`：只有所有成员都是本作用域的直接块时才整体应用，否则在本作用域丢弃。
- `order`：只有两端都是直接块时才应用。
- `pin`：只有目标 id 是直接块时才应用。

丢弃是静默的，布局仍然无诊断。带视图级分组的视图是扁平的，所有节点都是根块，约束行为与 V1.5 一致；跨容器的约束会被忽略，因为内部空间彼此独立。

## 7. 装配

### 7.1 后序定尺寸

树自底向上处理：容器内部必须先放置，块才能进入父级。容器块尺寸冻结后，父级才用这些块尺寸放置。

### 7.2 平移

根放在原点。子块的绝对位置等于父级原点加相对位置。对容器块，内部再按块原点加 `(gp, th + gp)` 平移。

### 7.3 视图组

所有节点与容器块放置完成后再派生视图组：

1. 收集可见成员的矩形（叶子节点）。
2. 求并集。
3. 按 `groupPadding` 外扩。
4. 上边缘上移 `groupTitleHeight`。

它们仍是扁平覆盖层：成员跨层的视图组，其框仍跨层，也可能与同级视图组重叠。

### 7.4 归一化与画布

所有节点与组矩形整体平移，使最小坐标不小于 `padding`。画布为平移后的并集加右侧与底部 `padding`，因此空文档保持 `2 × padding`（默认 80×80）。数字只在输出时统一保留两位小数。

### 7.5 边路由与组输出

- 边在归一化之后，从真实源节点矩形到真实目标节点矩形路由，沿用 V1 的自环、同层与正交规则。
- 边标签放在折线半长点。
- 布局组按 `depth` 升序、再按 `order` 输出。父框先画，子框后画。同层容器永不重叠；父框包含子框及其节点。

## 8. 不变量

| 不变量         | 含义                                                          |
| -------------- | ------------------------------------------------------------- |
| 同级不重叠     | 两个非祖先/后代的容器框不共享面积。                           |
| 包含           | 每个节点与子框都在最近的祖先框内。                            |
| 扁平兼容       | 没有容器组的 View 在四个方向上产出与 V1.5 完全相同的 Layout。 |
| 视图组扁平     | 视图组框仍跨层，仍由成员派生。                                |
| 确定性         | 相同 View、registry 与 intent 产出相同 `LayoutResult`。       |
| 增量等于冷布局 | 每次重排都等于冷 `layout()`；几何 key 不变时复用缓存结果。    |
| 空仍是空       | 空容器被省略且不占空间。                                      |

## 9. 增量布局

几何 key 增加组的 `kind` 与节点的 `parentId`（后者本来由组成员关系隐含，但 key 必须覆盖所有布局输入）。`LayoutState` 与会话模式不变：

- key 不变时复用缓存的节点矩形、组矩形与边折线，从当前 View 重新物化标签与元数据。
- key 变化时执行完整的确定性 Compound Layout。
- 视图在语义包含与视图级分组之间切换会改变投影组 id 与 `kind`，因此会重算。

## 10. 限制与后续

- 容器是块，但约束目标仍必须是节点；引用不同作用域节点的约束会被忽略。
- 边在节点之间路由，仍可能穿过容器框；容器 Port 与边界附着推迟。
- 跨层行对齐需要行网格；硬约束与布局诊断仍推迟。
- 上一版布局引导已在 V1.7 以稳定布局落地；`ViewState` 与 Web Worker 仍属后续里程碑。
- 因为 `LayoutEngine`、`LayoutIntent` 与 `LayoutResult` 未变，ELK 适配器以后可以替换引擎。

## 11. 示例

```draw
graph "Nested" {
  client: application "Client"

  platform: group "Platform" {
    edge: group "Edge" {
      gateway: service "Gateway"
    }

    core: group "Core" {
      api: service "API"
      db: database "Primary DB"
    }

    edge.gateway -> core.api
    core.api -> core.db
  }

  client -> platform.edge.gateway
}
```

在 `direction: right` 与默认几何下：

- `core` 把 `api` 与 `db` 排进内部两列。
- `core` 的块等于内部范围，左右各加 `gp`，上方加 `th + gp`。
- `platform` 把 `edge` 与 `core` 当作两个块排列，再包住它们。
- 根把 `client` 与 `platform` 块排列。
- `client -> platform.edge.gateway` 在根作用域按 `client → platform` 驱动分层，但路由到真实的 `gateway` 矩形。
