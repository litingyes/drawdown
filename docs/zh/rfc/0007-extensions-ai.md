# RFC 0007 · 扩展系统、AI-native 协议与交互运行时

- 状态：Proposed（V1.8 已实现 vocabulary 与 theme 的声明式加载；代码扩展、MCP 与交互运行时仍 Deferred）
- 阶段：**第七阶段**（设计对话未写；仓库初始化时补全）
- 对应决策：E-001 … E-014、E-018
- 实现：类型、操作与能力清单已在仓库中；V1.8 增加声明式清单加载器（`packages/extensions`）。代码扩展、MCP 与交互运行时为 Deferred。

## 0. 为什么需要这一阶段

前六个阶段解决了语言、语义、编译、布局与视觉。剩下两件事决定 Drawdown 是「一个更优雅的 Mermaid」还是「一套视觉基础设施」：

1. **第三方如何扩展**：类型、形状、主题、渲染器、布局引擎、导入导出。
2. **AI 如何安全地修改图形**：不是重写整段文本，而是对稳定对象做局部操作。

对话在第六阶段末尾把这两件事列为「下一阶段」，但没有展开。本 RFC 补上设计，并给出 V1 的边界。

---

## 1. 扩展系统

### 1.1 扩展单元

一个扩展 = 一个 npm 包 + `package.json` 中的 `drawdown` 清单字段。**扩展不修改 Core 语法。**

```json
{
  "name": "@drawdown/aws",
  "version": "0.2.0",
  "drawdown": {
    "apiVersion": "0.1",
    "id": "drawdown.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "shapes": ["./shapes/lambda.json"],
      "components": ["./components/aws-card.json"],
      "themes": ["./themes/aws-light.json"],
      "importers": ["./importers/cloudformation.js"]
    },
    "permissions": ["shape", "theme"]
  }
}
```

### 1.2 扩展种类

| 种类                | 提供物                   | 是否含代码 | V1                                                    |
| ------------------- | ------------------------ | ---------- | ----------------------------------------------------- |
| vocabulary          | 类型、Trait、属性 Schema | 否（JSON） | 内置 core/graph；V1.8 声明式清单                      |
| theme               | Token 与语义映射         | 否         | 内置 + 声明主题的绘制与几何（V1.4）；扩展主题（V1.8） |
| shape               | 几何原语                 | 否         | 内置；扩展 shape 暂缓                                 |
| iconPack            | Iconify JSON 图标数据    | 否         | 已实现（V1.9，`provides.iconPacks`）                  |
| component           | 视觉组件 + 插槽          | 否         | Deferred                                              |
| renderer            | 渲染后端                 | 是         | 仅 SVG                                                |
| layout              | 布局引擎                 | 是         | 仅内置 layered                                        |
| importer / exporter | 格式转换                 | 是         | Deferred                                              |

### 1.3 注册、命名与能力

- 类型引用统一为 `prefix:name`；内置 `core:` 与 `graph:`。
- 扩展注册 Vocabulary 后，其类型即可在文本中使用：`api: aws.lambda "Fn"`。
- 重复前缀、重复类型 ID 是注册错误，不是编译警告。
- 类型可声明能力：`container`、`connectable`、`labelable`、`annotation-target`、`port`。
- 编译器只依赖 **CapabilityRegistry** 接口，不 import 扩展实现。

### 1.4 版本与兼容

- 扩展声明 `apiVersion`（宿主接口版本）与 `engines.drawdown`（语义范围）。
- 不兼容扩展被跳过，产生 `W_EXTENSION_INCOMPATIBLE` 诊断，而不是让整个文档失败。
- 缺失扩展时，未知类型按 Draft/Strict 规则降级：Draft 警告并保留类型字符串，Strict 错误。
- 扩展 API 自身遵循 semver；Core 在 1.0 前允许破坏性变更，但必须提供迁移说明。

### 1.5 失败隔离

- 声明式扩展（JSON）解析失败只影响该扩展。
- 代码扩展（renderer / layout / importer）在宿主进程中运行；异常必须被捕获并降级到内置实现。
- 编译器核心保持纯函数：同样的源码 + 同样的注册表 → 同样的 IR。

---

## 2. AI-native 协议

### 2.1 四条原则

1. **AI 操作语义，不操作坐标。**
2. **AI 局部修改，不重写整篇文本。**
3. **每次修改都携带 revision，冲突显式返回。**
4. **能力可发现：AI 不需要被塞入整份语言文档。**

### 2.2 能力发现

`drawdown schema --json` 输出机器可读清单：

```json
{
  "name": "drawdown",
  "formatVersion": "0.1",
  "grammarVersion": "0.1",
  "vocabularies": [
    {
      "prefix": "graph",
      "types": [
        {
          "id": "graph:service",
          "extends": "graph:node",
          "capabilities": ["connectable", "labelable", "annotation-target"],
          "shape": "rounded-rect"
        }
      ],
      "traits": [{ "id": "graph:critical" }]
    }
  ],
  "limits": { "maxElements": 10000, "maxRelationships": 20000 }
}
```

Agent 的典型上下文只需要：清单 + 当前文档 IR + 诊断，而不是 Mermaid 式全量语法说明书。

### 2.3 语义操作协议

唯一变更入口（V1 已实现内存版本）：

```ts
type Operation =
  | { op: "addElement"; element: NewElementInput }
  | { op: "updateElement"; id: string; patch: ElementPatch }
  | { op: "removeElement"; id: string; force?: boolean }
  | { op: "moveElement"; id: string; parentId: string | null }
  | { op: "addRelationship"; relationship: NewRelationshipInput }
  | { op: "updateRelationship"; id: string; patch: RelationshipPatch }
  | { op: "removeRelationship"; id: string }
  | { op: "annotate"; annotation: NewAnnotationInput }
  | { op: "transaction"; operations: Operation[] };

applyOperations(document, operations, { baseRevision })
  → { status: "applied" | "conflict" | "invalid",
      document, revision, diagnostics }
```

设计要点：

- 操作修改 IR，不修改文本。
- `baseRevision` 是文档内容哈希；不匹配返回 `conflict`，不半写。
- 删除容器默认拒绝，除非 `force`；强制删除会把子元素上移一级。
- 事务是操作列表，失败时用返回的诊断报告，不产生隐式部分提交。
- 所有操作可序列化，适合 MCP tool call 与 HTTP API。

### 2.4 Revision 与结构化 Diff

- Revision = 规范化 JSON 的 SHA-256。
- 规范化：对象 key 排序，数组保序，忽略 undefined。
- 语义 Diff 是权威结果；文本 Diff 是投影。
- 冲突返回结构化信息：期望 revision、当前 revision、失败的操作序号。

### 2.5 文本投影（V1.1）

语义操作成功后，`.draw` 文本由投影层更新，而不是整篇重写：

1. `compile()` 暴露「对象 id → 声明语句」的 source map。
2. 投影层把操作结果与当前文档做语义 diff。
3. 只替换受影响的语句，在目标作用域锚点插入新声明，删除操作删除的语句。
4. 未修改字节与 leading comments 保留；身份无法由 alias 推导时持久化显式 `id:`。
5. 重编译 patch 后文本并比较文档 revision，通过后才返回成功。

V1.1 已覆盖全部操作：结构操作（`addElement`、`updateElement`、`removeElement`、`addRelationship`、`updateRelationship`、`removeRelationship`、transaction），以及 `moveElement`（声明带显式 `id:` 移动到目标容器，并重写所有指向它的端点）、`annotate`（写成目标语句上的 `@name(value)` 子句）与 chain link 改写（未改动段保留为链，被改动的 link 变成独立边）。CLI `drawdown apply` 暴露该能力。完整契约见[文本投影规范](../spec/text-projection.md)。

### 2.6 MCP 表面（设计）

| 类型     | 名称                       | 作用                          |
| -------- | -------------------------- | ----------------------------- |
| tool     | `drawdown_compile`         | 源码 → 状态 + IR + 诊断       |
| tool     | `drawdown_validate`        | 只校验，不渲染                |
| tool     | `drawdown_schema`          | 能力清单                      |
| tool     | `drawdown_query`           | 按类型/关系/属性查询元素      |
| tool     | `drawdown_apply`           | 应用语义操作，返回新 revision |
| resource | `drawdown://document/<id>` | 当前 IR                       |
| resource | `drawdown://schema`        | 能力清单                      |

原则：工具返回结构化数据，错误用诊断码，不用自然语言糊住。

---

## 3. 交互运行时（Interactive Canvas）

### 3.1 事件 → 意图 → 操作

```
pointer drag  →  SetLayoutOverride  →  ViewState（不改语义）
node creation →  addElement        →  Semantic Document
edge drawing  →  addRelationship   →  Semantic Document
selection     →  StyleState        →  Scene Overlay
```

拖拽节点只产生布局覆盖，不产生 `updateElement`。这是「换布局不改语义」在交互层的延续。

### 3.2 ViewState

布局覆盖需要被持久化，但**不能进入 DSL 或 Semantic IR**：

```ts
interface ViewState {
  viewId: string;
  documentRevision: string;
  overrides: Record<string, { x: number; y: number; pinned: boolean }>;
}
```

- ViewState 与文档分开存储、分开版本化。
- Document Revision 变化时，过期的覆盖可以被丢弃或提示。
- 导出静态图时不包含 ViewState；交互编辑器包含。

### 3.3 Undo / Redo

- 操作事务日志是唯一历史来源。
- 文本编辑与画布编辑进入同一个日志。
- Undo 是逆操作 + revision 回退，不是「重新解析整篇文本」。

### 3.4 协作（V1 不做 CRDT）

- 以 revision 做乐观并发控制。
- 冲突显式返回，由 UI 或 Agent 决定合并策略。
- 属性级 last-writer-wins 是 V1 的可接受策略；CRDT 留到需要实时多人协作时。
- 多 Agent 并行修改不同对象可以通过 baseRevision + 重试解决。

---

## 4. 信任与安全

- 声明式扩展是数据：解析失败不影响文档编译。
- 代码扩展在宿主进程或 Worker 中运行，必须显式允许。
- SVG 输出净化：默认不输出 `<script>`、`foreignObject`、事件处理器与外部引用。
- 导入器（Mermaid / D2）是代码扩展，必须沙箱或显式信任。
- Agent 操作只通过语义操作接口，不允许任意文件系统或网络访问。

---

## 5. 决策记录

| ID    | 决策                                                                                                  | 状态                                                       |
| ----- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| E-001 | 扩展单元 = npm 包 + `drawdown` 清单，不修改 Core 语法                                                 | Accepted（V1.8 加载器已实现）                              |
| E-002 | 扩展种类：vocabulary / theme / iconPack / shape / component / renderer / layout / importer / exporter | Partial（vocabulary/theme/iconPack 已实现；其余 Deferred） |
| E-003 | 类型命名空间 `prefix:name`，内置 `core` / `graph`，冲突为注册错误                                     | Accepted（内置部分已实现）                                 |
| E-004 | 能力注册表由宿主注入，编译核心保持纯函数、不动态 import 扩展                                          | Accepted                                                   |
| E-005 | 未知类型 / Trait：Draft 警告，Strict 错误                                                             | Accepted（已实现）                                         |
| E-006 | 清单版本 `apiVersion` + `engines`；不兼容扩展跳过并诊断                                               | Accepted（已实现）                                         |
| E-007 | 语义操作是 AI / 画布唯一变更入口，文本是投影                                                          | Accepted（已实现，含 chain 改写）                          |
| E-008 | Revision 内容哈希 + baseRevision，冲突结构化返回、不半写                                              | Accepted（已实现）                                         |
| E-009 | AI 发现通过 `drawdown schema --json` 与 MCP 工具                                                      | Accepted（CLI 清单已实现）                                 |
| E-010 | 布局覆盖属于 ViewState，不进 DSL / IR                                                                 | Proposed                                                   |
| E-011 | 交互编辑映射为操作；拖拽不修改语义                                                                    | Proposed                                                   |
| E-012 | 信任边界：声明式扩展安全，代码扩展显式信任，SVG 输出净化                                              | Partial（仅声明式数据；代码扩展 Deferred）                 |
| E-013 | Undo/Redo = 操作事务日志，文本与画布共享                                                              | Proposed                                                   |
| E-014 | V1 不做 CRDT，冲突以诊断暴露                                                                          | Accepted                                                   |

## 6. 开放问题

1. 扩展是否允许在文本中显式声明依赖（`import "@drawdown/aws"`）？V1 只解析 import，不解析依赖。
2. 能力清单是否需要包含「示例片段」以降低 Agent 的 prompt 成本？
3. 语义操作协议是否应该支持批量校验模式（dry-run）？
4. ViewState 与文档 revision 的失效策略：丢弃、迁移还是提示？
5. 代码扩展的沙箱粒度：进程、Worker 还是 WASM？
6. 多 Agent 并发时，revision 重试是否需要服务端协调？

## 7. 分阶段落地

| 阶段         | 内容                                                            |
| ------------ | --------------------------------------------------------------- |
| V1（已完成） | 内置类型/能力、语义操作、Revision、`schema --json`、`ir --json` |
| V1.1         | CST 文本投影（结构操作）、操作 dry-run                          |
| V1.8         | 声明式扩展清单加载：vocabulary 与 theme provides                |
| V2           | Shape/Theme 扩展、ELK 适配器、MCP server、LSP                   |
| V3           | 交互运行时、ViewState、撤销重做、协作                           |

## 8. V1 实现状态

| 项目                       | 状态                                                      |
| -------------------------- | --------------------------------------------------------- |
| 语义操作 + Revision + 冲突 | 已实现（`packages/operations`）                           |
| 能力清单                   | 已实现（`drawdown schema --json`）                        |
| 扩展清单与加载             | vocabulary 与 theme 已实现（V1.8，`packages/extensions`） |
| 无损 CST                   | 已实现（`packages/language`）                             |
| 文本投影                   | 全部操作已实现（`packages/patch`）                        |
| MCP / LSP                  | Deferred                                                  |
| ViewState / 交互运行时     | Deferred                                                  |
