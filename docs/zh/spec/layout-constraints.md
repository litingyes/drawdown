# Drawdown 布局约束 · V1.5 规范

- 版本：0.1
- 状态：Accepted（与 `packages/compiler`、`packages/view`、`packages/layout`、`packages/pipeline` 的实现一致）
- 对应决策：S-018、L-009、L-019
- 相关：[RFC 0005 · View 与布局](../rfc/0005-view-layout.md)、[V1 语法规范](grammar.md)、[V1.2 视图选择](view-selection.md)、[V1.1 增量视图投影与布局](incremental-view-layout.md)、[V1 IR 规范](ir.md)

本规范定义 `view` 可以表达的 L2 软约束：同层对齐、层内顺序与交叉轴钉边。约束属于投影层，不进入 Typed IR，也不改变语法版本或格式版本。

## 1. 范围

目标：

- 让视图表达哪些节点属于同一层、层内谁先谁后、哪个节点贴住层的交叉轴边缘。
- DSL 改动尽量小：三个选项都是普通属性值，lexer、parser、CST 与 formatter 不需要新语法。
- 引用在编译期解析，布局阶段不再查名。
- 布局保持确定性，增量几何键保持诚实。
- 没有约束的文档与 V1.4 逐字节一致。

非目标：

- 跨层顺序约束（沿主轴 `A` 在 `B` 之前）。分层已经表达这件事，请用关系或 `align`。
- 跨层同一交叉坐标的行对齐（多列拉直成行）。它需要行网格，属于后续布局里程碑。
- view 块里的 `spacing`、`layout` 等意图字段；间距仍是主题几何 token，引擎固定为 `layered`。
- 硬约束：坐标、端口、画布角或 `ViewState`。
- 布局诊断。引擎只产出几何，不产出诊断。
- CLI / Playground 的调用方级约束覆盖。V1.5 只以 view 块为声明入口。

## 2. 语法

复用既有 `ViewDeclaration = "view" String PropertyBlock` 语法；V1.5 不新增 token、关键字或语法产生式。三个选项都是普通数组值：

```draw
view "Observability" {
  direction: right
  align: [["gateway", "metrics"]]
  order: [["audit", "validate"]]
  pin: [["enrich", end], ["ingest", start]]
}
```

| 选项    | 类型     | 含义                                   |
| ------- | -------- | -------------------------------------- |
| `align` | 数组数组 | 每个内层数组是一组必须同层的节点       |
| `order` | 成对数组 | 同一层内，前一个节点排在后一个之前     |
| `pin`   | 成对数组 | `[node, start]` / `[node, end]` 贴层边 |

选项缺省或为空数组时没有效果。未知选项保持 V1.2 行为：`W_UNSUPPORTED_VIEW_OPTION`。

### 2.1 引用写法

引用是字符串，解析方式与[视图选择](view-selection.md)的 id 选择器完全一致：先当前作用域，再作用域限定名，最后显式 `id:`。点号路径写成带引号的字符串（`"core.identity"`），单段别名可以裸写（`gateway`）。formatter 与其他属性值一样，统一给裸词加引号。每个引用必须是节点：关系或容器（group）都不是合法的约束目标。选项键重复时，最后一次声明生效，与视图的其他选项一致。

## 3. 解析与归一化形态

引用在编译期解析，此时符号表仍然可用。编译器把 id 存进 `ViewSpec.constraints`：

```ts
interface ViewConstraintSpec {
  readonly align: readonly (readonly Id[])[];
  readonly order: readonly (readonly [Id, Id])[];
  readonly pin: readonly { readonly id: Id; readonly side: "start" | "end" }[];
}
```

每个数组内部的声明顺序会被保留，因为 `order` 按这个顺序应用。投影随后把它变成 `ViewProjection` 上的 `ViewConstraints`；布局只看见 id。

## 4. 校验与诊断

选项形状错误、目标不存在、目标指向关系或容器、目标重复，都报告 `W_VIEW_INVALID`。Draft 模式报 warning 并丢弃该项；Strict 模式把同一诊断升级为 error。非法项不会进入 View。

| 情况                            | 结果             |
| ------------------------------- | ---------------- |
| 选项不是数组                    | 整个选项丢弃     |
| `align` 组不是字符串数组        | 该组丢弃         |
| `align` 组去重后少于两个节点    | 该组丢弃         |
| 同一节点出现在多个 `align` 组   | 后出现的成员丢弃 |
| `order` 项不是恰好两个字符串    | 该项丢弃         |
| `order` 项两端是同一节点        | 该项丢弃         |
| 同时声明 `[a, b]` 与 `[b, a]`   | 后出现的一项丢弃 |
| `pin` 的边不是 `start` 或 `end` | 该项丢弃         |
| 同一节点被多次 `pin`            | 后出现的一项丢弃 |
| 引用解析到关系                  | 该项丢弃         |
| 引用解析到容器（group）         | 该项丢弃         |
| 引用解析不到                    | 该项丢弃         |

只有这些 warning 的文档在 Draft 下仍是 `valid`，可以不带被丢弃的项继续投影与渲染。

## 5. 投影期过滤

同一个组可以被多个视图复用，而 `include` / `exclude` 决定每个视图显示哪些节点。因此约束在投影期过滤，与「边跟随可见端点」完全同构：

- `align`：只保留可见节点；剩余节点少于两个的组丢弃。
- `order`：两端都可见才保留。
- `pin`：节点可见才保留。

过滤不产生诊断。所有项都被过滤掉时，投影结果完全省略 `constraints`。容器永远不是约束目标，所以容器 id 不可能满足约束；编译器会拒绝它，直接调用投影时它也会被当作不可见节点丢弃。V1.6 中语义容器是布局块，但约束仍然只解析到节点。

## 6. 布局语义

引擎保持冻结的 `LayoutEngine` 接口；约束随 `ViewProjection` 到达。`LayoutIntent` 仍然只承载几何标量。

### 6.1 `align` 表示同一层

在 `right` / `left` 视图中一层是一列，在 `down` / `up` 中一层是一行，因此对齐的节点共享同一列或同一行。组落在成员里最靠后的那一层：

1. 先计算常规的最长路径分层。
2. 把每个 `align` 组合并成一个分量，取成员基础分层的最大值作为分量层。
3. 所有成员固定在该层；其他节点在前向边要求时被抬高。指向分组成员的边在抬升步骤中被忽略。
4. 删除空层，保留其余层的相对顺序。

成员本来就在同一层的组是 no-op。

### 6.2 `order` 是层内序列

`order` 在 barycenter 之后运行。按声明顺序逐条处理：前一个节点已经在后一个之前则跳过，否则把前一个移动到后一个紧前。两端不在同一层的项是 no-op，因为主轴顺序已由分层决定。

互相矛盾的项由后出现的获胜，从而保持确定性。编译器仍会拒绝精确反转（同时声明 `[a, b]` 与 `[b, a]`）。

### 6.3 `pin` 表示层边缘

`start` / `end` 相对于交叉轴：`right` / `left` 的交叉轴是纵向（`start` 是上，`end` 是下）；`down` / `up` 的交叉轴是横向（`start` 是左，`end` 是右）。一层被划分为「钉在 start 的节点 / 未钉住的节点 / 钉在 end 的节点」，每个分区内部保持此前算出的序列。

### 6.4 优先级

`pin` > `order` > barycenter > 声明顺序。`align` 先执行并改变层集合；`order` 与 `pin` 再作用于合并后的层。因此同时被钉住和排序的节点服从钉边。

### 6.5 冲突与限制

对齐是层相等硬约束。当有向路径连接两个成员时，至少有一条关系必须违背流向；引擎仍会画出它，可能落在层内或逆流。布局层没有诊断通道，所以这里只记录、不报告。请优先对齐彼此没有关系的节点。

### 6.6 Compound Layout 作用域

V1.6 把语义包含变成布局作用域。约束只在一个作用域内生效：

- `align` 组只有在所有成员都是同一作用域的直接子项时才应用；
- `order` 对只有在两个节点都是该作用域的直接子项时才应用；
- `pin` 只有在节点是该作用域的直接子项时才应用。

跨容器的约束会被忽略，因为容器内部与同级容器独立布局；布局仍然无诊断。视图级分组是扁平覆盖层，它的节点共享根作用域，因此 V1.5 行为不变。见 [V1.6 Compound Layout 规范](compound-layout.md)。

## 7. 确定性与增量复用

- 布局保持确定性：基础排序、barycenter 过程、「后者获胜」规则与稳定的钉边分区共同定义了同一输入的唯一结果。
- 约束进入几何键。约束变化会重算布局；键不变则和以前一样精确复用旧几何。
- 约束属于视图头部而不是某个投影项。因此只改约束的编辑会保留全部 View item、只改变头部；几何键同时改变，`PipelineSession` 会报 `relaid`。

## 8. 完整示例

```draw
graph "Observability" {
  view "Side by side" {
    direction: right
    align: [["gateway", "metrics"]]
  }

  client: application "Client"
  gateway: service "Gateway"
  metrics: service "Metrics"
  store: database "Store"

  client -> gateway
  gateway -> store
  metrics -> store
}
```

没有约束时，引擎把 `client` 与 `metrics` 放在第 0 层、`gateway` 放在第 1 层、`store` 放在第 2 层。`align` 把 `metrics` 拉到第 1 层，于是 `gateway` 与 `metrics` 共享一列，`client` 仍在它们之前，`store` 在两者之后。

## 9. 限制与下一步

- 跨层的行对齐需要行网格与另一套放置算法。
- 视图级间距、`layout` 选择与硬约束仍然推迟。
- 布局诊断（被忽略的约束、流向冲突）需要 `LayoutResult` 上的诊断通道；布局保持无诊断。
- Compound Layout 已在 V1.6 实现；剩余的作用域限制是：成员分布在不同容器中的约束会被忽略。
