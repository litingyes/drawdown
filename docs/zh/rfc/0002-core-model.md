# RFC 0002 · 核心语义模型

- 状态：Accepted（V1 实现）
- 阶段：设计对话第二阶段
- 对应决策：D-004、D-005、S-002、S-009、S-010
- 实现：`packages/core/src/ir.ts`、`packages/compiler/src/*`

## 1. Core 的边界

Core 不定义「所有图形都有什么形状」，而定义**所有模型都能共享的身份、结构、关系与引用能力**。

它更接近一个轻量 meta-model，而不是通用 Graph Schema：

- 不包含 `x` / `y` / `width` / `height`
- 不包含 SVG Shape / Fill / Stroke / Font
- 不包含布局方向、间距、算法参数
- 不包含具体领域图表类型

## 2. 已有模型的取舍

| 设计                        | 采纳 | 用途                           |
| --------------------------- | ---- | ------------------------------ |
| Property Graph（TinkerPop） | 高   | Graph 领域：有向、二元、带属性 |
| RDF                         | 中   | 类型化关系、资源引用思想       |
| UML meta-model              | 高   | 关系是一等对象、所有权、注释   |
| ELK                         | 高   | 布局适配层，不进入 Core        |

关键借鉴：UML 把 Relationship 本身视为 Element。一个关系可以有身份、类型、属性、多个参与者、注释与生命周期。

## 3. 六个核心概念

### Element

可识别的模型元素。使用 `Element` 而非 `Entity`，因为它还要表示服务、状态、参与者、注释、关系、逻辑容器。

| 字段          | 类型                    | 作用                      |
| ------------- | ----------------------- | ------------------------- |
| `id`          | `Id`                    | 稳定身份（不透明字符串）  |
| `type`        | `TypeRef`               | 语义类型（`prefix:name`） |
| `name`        | `string?`               | 可读名称                  |
| `description` | `string?`               | 详细说明                  |
| `traits`      | `TypeRef[]`             | 附加语义能力              |
| `properties`  | `Record<string, Value>` | 类型化数据                |

刻意没有坐标、尺寸、颜色、形状——它们不属于 Element 的语义。

### Relationship

关系是一等对象，与 Element 一样拥有独立 ID：

```ts
interface Relationship {
  id: Id;
  type: TypeRef;
  name?: string;
  traitRefs: TypeRef[];
  properties: Record<string, Value>;
  ends: RelationshipEnd[]; // { role, ref }
}
```

采用 **Relationship Ends** 模型，而不是硬编码 `source` / `target`：

- `source` / `target` 只是 Graph 领域对两个端点的解释；
- 其他领域可以是 n 元关系（项目成员、协作关系）；
- 方向性由关系类型表达：`graph:directed-edge` / `graph:undirected-edge` / `graph:bidirectional-edge`，而不是藏在箭头符号里。

### Reference

引用指向已有元素，而不是复制内容：

```ts
interface ElementRef {
  modelId: Id;
  elementId: Id;
}
```

V1 只实现文档内引用；跨文档引用保留结构（`document?`），Deferred。

### Property

属性是类型化数据，不是任意 JSON 垃圾桶：

- 合法性由 Element Type / Trait 的 Schema 决定；
- 复用 JSON Schema 做结构校验，跨元素引用与端点约束由 Semantic Validator 负责；
- 属性不能与布局、主题属性混淆。

V1.1 已接入 JSON Schema 2020-12 的子集。Type 或 Trait 在 registry 中声明属性 Schema；违反时 Draft 警告、Strict 错误，原值仍进入 IR。支持的子集与组合规则见[属性 Schema 规范](../spec/property-schema.md)。

### Annotation

注释可关联到一个或多个元素：

```ts
interface Annotation {
  id: Id;
  type: TypeRef;
  targets: ElementRef[];
  body?: { type: "text" | "markdown"; value: string };
  motivation?: string;
}
```

需要画出来的 Note 是 Graph Model 中的普通节点，不是 Annotation。二者不能互相污染。

### Containment

包含是结构关系，不是普通 Relationship：

- 子元素最多一个语义父节点；
- 不允许包含环；
- 包含不等于视觉分组。

V1 用 `Element.parent?: ElementRef` 存储，子索引由编译器/投影按需生成，避免父子两份数据不一致。

## 4. 身份三段式

| 概念  | 示例                      | 稳定性             | 用途     |
| ----- | ------------------------- | ------------------ | -------- |
| ID    | `backend.api` / `01JABC…` | 稳定               | IR 身份  |
| Alias | `api`                     | 源码符号，可重命名 | 文本引用 |
| Name  | `Order API`               | 可自由修改         | 展示     |

规则：

1. 显式 ID 永远优先（`id: "…"` 属性）。
2. 没有显式 ID 时，V1 使用作用域限定 alias 作为 ID（见 `spec/ir.md` ID-001）。
3. 重命名 Name 不影响 ID；重命名 Alias 会改变 V1 的 ID，需要显式 `id:` 持久化。
4. 永远不用展示名称作为身份。

V1 的临时策略与目标设计的差距已记录在 IR 规范中。

## 5. Type / Trait / Property

| 概念     | 回答                 | 语法示例                              |
| -------- | -------------------- | ------------------------------------- |
| Type     | 对象是什么           | `api: service "Order API"`            |
| Trait    | 具备哪些附加语义能力 | `with critical, externally-visible`   |
| Property | 具体数据             | `{ runtime: "nodejs", memory: 1024 }` |

- 单一主类型 + 多个 Trait（不做多重继承）。
- Trait 暂时无参数；参数化 Trait Deferred，避免过早引入表达式系统。
- Type 由命名空间管理：`core:`、`graph:`、第三方 `mycompany:`。

## 6. Strict Mode 与 Draft Mode

语义校验严格，但允许编辑中的不完整状态：

| 模式   | 行为                                   |
| ------ | -------------------------------------- |
| Draft  | 保留未解析引用占位，输出诊断，继续编译 |
| Strict | 未解析引用、未知类型等升级为错误       |

`CompilationState` 三态：

```ts
type CompilationState =
  | { status: "valid"; document: SemanticDocument; diagnostics }
  | { status: "incomplete"; draft: DraftDocument; diagnostics }
  | { status: "invalid"; draft: DraftDocument; diagnostics };
```

## 7. 校验规则

| 规则                       | 级别    |
| -------------------------- | ------- |
| ID 在文档内唯一            | Error   |
| 同作用域 alias 唯一        | Error   |
| 引用可解析（Strict）       | Error   |
| 包含无环                   | Error   |
| 关系恰好两个端点           | Error   |
| 关系端点必须是 Element     | Error   |
| 父元素必须是容器           | Warning |
| 关系端点应可连接           | Warning |
| 未知类型 / Trait（Draft）  | Warning |
| 未知类型 / Trait（Strict） | Error   |

多个节点不连通不是错误；连通性由领域规则决定。

## 8. 三个开放问题的结论

| 问题                           | 结论                                        |
| ------------------------------ | ------------------------------------------- |
| Relationship 是否应有独立 ID？ | 是。AI 需要独立修改、注释、Diff             |
| Element 是否允许多个 Type？    | 否。单主类型 + Traits                       |
| Core 是否原生支持 Port？       | 否。Port 属于 Graph 领域可选扩展，V1 不实现 |

## 9. V1 实现状态

| 项目                                   | 状态                                             |
| -------------------------------------- | ------------------------------------------------ |
| Element / Relationship / ends / parent | 已实现                                           |
| ID 规则                                | 已实现（V1 简化策略）                            |
| Traits / Properties                    | 已实现（属性 Schema 子集）                       |
| Annotations                            | 已实现（`@name("…")` 元数据 → Annotation）       |
| Draft / Strict                         | 已实现                                           |
| 校验规则                               | 已实现（ID、alias、引用、包含、端点、类型/技能） |
| Port / n 元关系                        | Deferred                                         |
