# RFC 0004 · 编译器架构

- 状态：Accepted（V1 实现为多趟同步编译器）
- 阶段：设计对话第四阶段
- 对应决策：C-001 … C-014
- 实现：`packages/language/src/*`、`packages/compiler/src/*`

## 1. 编译流水线

```
Source Text
   │  lexer + parser
   ▼
CST / AST ──────────────── 保留 span、注释、错误恢复
   │  symbol resolution
   ▼
Draft IR ───────────────── 允许未解析引用
   │  validation
   ▼
Semantic Document ──────── Strict 模式下保证完整
   │  view projection
   ▼
Layout Graph ───────────── 与 Semantic IR 分离
   │  layout engine
   ▼
Geometry ───────────────── 坐标、尺寸、路径
   │  scene build
   ▼
Scene Graph ────────────── renderer-independent
   │  svg backend
   ▼
SVG
```

五层架构在编译流程中体现为三个边界：**语义层不包含坐标；布局层不知道业务语义；渲染层重新解释模型是被禁止的**。

## 2. 三层数据结构

| 层       | 职责                                | 是否进入 IR |
| -------- | ----------------------------------- | ----------- |
| CST      | 原始 token、trivia、注释、精确 span | 否          |
| AST      | 语法结构、类型化节点                | 否          |
| Typed IR | 稳定 ID、已解析引用、语义约束       | 是          |

V1.1 的取舍：

- parser 现在同时构建**无损 CST**：保留全部 token、注释、空白与 span，且 `printCst(parse(x).cst) === x`（决策 C-015）。
- 语义分析仍然读取 AST；CST 是语法保真层，不是语义来源。
- 文本投影（「只改一个节点、其他字节不动」）已对结构操作实现（C-016）。增量解析与增量编译以保守 session 的形式在 V1.1 落地（C-008、C-009）；见[增量规范](../spec/incremental.md)。

## 3. 多趟符号解析

V1 的编译顺序：

1. **Parse**：生成 AST + 语法诊断，错误处同步恢复。
2. **Declare**：递归遍历 AST，为每个作用域建符号表；节点、组、命名关系各自注册。
3. **Resolve**：按源码顺序处理边；解析端点、路径与隐式节点。
4. **Build Draft**：把符号表与关系列表转成 Draft IR。
5. **Validate**：ID、引用、包含、关系端点、类型能力。
6. **Promote**：所有引用可解析且无错误时，Draft → Semantic Document。

为什么要多趟而不是边解析边生成：

- 声明可以出现在使用之后；
- 隐式节点需要与后置声明合并；
- 重复声明、重复 ID 只有在全局符号表中才能判断。

### 解析顺序

单名引用：

1. 当前作用域
2. 逐级父作用域
3. 未找到 → 在当前作用域创建隐式节点

点分引用：

1. 从根作用域按路径查找
2. 从当前作用域按路径查找
3. 未找到 → Draft 保留未解析引用（Strict 模式为错误）

## 4. 类型系统与 Schema Registry

- 类型引用：`prefix:name`；无前缀默认 `graph:`；点号写法 `cloud.aws.lambda` 归一化为 `cloud:aws.lambda`。
- 类型通过 `TypeDefinition` 注册：父类型、能力（container / connectable / labelable / …）、默认形状、属性 Schema。
- Trait 通过 `TraitDefinition` 注册；Trait 可影响校验与主题，但不改变主类型。
- 属性校验复用 Type 或 Trait 上声明的 JSON Schema 2020-12 子集；Draft 报警告，Strict 报错误。见[属性 Schema 规范](../spec/property-schema.md)。

能力模型让编译器可以回答：

- 这个类型能否作为容器？
- 这个类型能否出现在关系端点？
- 这个类型默认渲染成什么形状？

## 5. 诊断

诊断是一等能力，而不是抛异常：

```ts
interface Diagnostic {
  code: DiagnosticCode; // 稳定错误码，编辑器与 Agent 匹配它
  severity: "error" | "warning" | "info";
  message: string;
  span?: SourceSpan;
  path?: string;
  related?: RelatedInformation[];
}
```

设计要点：

- 错误码稳定，消息可变。
- Draft / Strict 两种模式共享同一套诊断，只改变严重级别。
- 未闭合块、缺失端点等应尽量恢复并继续，而不是中断整个文件。
- 未解析引用在 Draft 中是警告，并生成占位/未解析节点。

## 6. 增量解析与增量编译

目标：修改一个节点只重算受影响的语法与语义。

V1.1 在现有纯函数管线前实现了一个保守的 session 层：

1. **增量解析**（`IncrementalParser`）：每次仍整篇词法分析，但只重新解析与变更重叠的最小顶层语句窗口。未变化的语句用新 token 重新绑定并递归平移 span 后拼回；无法证明安全时直接全量解析。
2. **增量编译**（`CompilerSession`）：语法干净且语义 AST 未变化时复用上一版结果（`cached`）；拓扑稳定的声明与关系原地补丁并重新校验（`patched`）；从 session 级解析图装配结构编辑（`assembled`）；其他情况执行完整 resolve（`full`）。
3. **解析图**：每条 edge/chain 站点记录查找探针、已解析端点与它创建的隐式节点。结构编辑先重建声明表、用新表验证旧探针，只重算输入发生变化的站点。声明、draft、source map 与校验仍全量重建；view、theme 与布局仍是整模型。任何 resolver 诊断或不支持的变化都回退 `full`。

必须满足的性质：

> 每条增量路径的结果必须与全量解析、全量编译等价，包括 AST、CST、token、诊断、source map、views、themes 与 imports。

本轮评估了 Lezer 并决定不采用：现有手写 parser 持有无损 CST 与 trivia 契约，而生成式 grammar 会引入额外构建步骤和不同的位置模型，也无法直接满足字节级回放要求。该结论记录在决策 C-008；语法规模显著增长时应重新评估。

测试套件在每次更新后把增量结果与全量运行逐字段对比，并包含确定性 fuzz 序列。见[增量规范](../spec/incremental.md)与[依赖图规范](../spec/dependency-graph.md)。

## 7. 双向编辑与操作协议

文本与画布不能拥有两套事实。设计原则：

- 唯一事实来源是 Semantic Document。
- 文本编辑与画布拖拽都产生 **Semantic Operations**。
- 操作携带 `baseRevision`；冲突必须显式返回，不能半写。
- 文本投影是操作的结果投影，而不是操作的替代品。

V1 实现了内存中的 `applyOperations`（`packages/operations`）与第一层文本投影（`packages/patch`）：结构操作先做语义 diff，再写成局部语句编辑，最后重编译文本验证。见[文本投影规范](../spec/text-projection.md)。

## 8. Language Service 与 AI 接口

长期目标：

- LSP：补全、跳转、重命名、格式化、诊断。
- Agent API：Schema Discovery、语义查询、结构化 Patch、Diff。
- 二者共享同一个 Compiler Service，不维护两套逻辑。

V1 已提供：

- `compile()`：文本 → 状态 + IR + 诊断 + 视图。
- `drawdown schema --json`：能力清单。
- `drawdown ir <file>`：IR JSON。
- `applyOperations()`：内存语义操作。
- `IncrementalParser` / `CompilerSession`：由文本变更驱动的解析与编译 session，并提供全量回退。

LSP 与 MCP server 为 Deferred。

## 9. 工程与测试

Monorepo 按演进速度拆包：

| 包                             | 演进速度          |
| ------------------------------ | ----------------- |
| `core`                         | 最慢（IR 应稳定） |
| `language`                     | 中（语法可能变）  |
| `schema`                       | 快（插件生态）    |
| `compiler`                     | 中                |
| `view` / `layout` / `renderer` | 可替换            |
| `operations` / `cli`           | 快                |
| `patch`                        | 快（投影适配层）  |

测试体系：

| 类型       | 关注点                         |
| ---------- | ------------------------------ |
| Grammar    | 正确语法、错误恢复、截断输入   |
| AST        | 结构是否符合预期               |
| Semantic   | 引用、类型、包含、约束         |
| Formatter  | 幂等、注释保留                 |
| Visual     | 布局确定性、SVG 结构           |
| Operations | 操作结果、Revision、冲突       |
| 文本投影   | 局部编辑、重编译等价、原子失败 |
| CLI        | 退出码、输出契约               |

三条性质测试是硬要求：

1. 增量编译 ≡ 全量编译（V1.1，已实现）
2. `format(format(x)) === format(x)`
3. Source Edit 不得破坏无关内容（V1.1）

## 10. 实现状态

| 项目                                           | 状态                                                  |
| ---------------------------------------------- | ----------------------------------------------------- |
| Parse / Declare / Resolve / Validate / Promote | 已实现                                                |
| 错误恢复与 Draft/Strict                        | 已实现                                                |
| 类型与 Trait Registry                          | 已实现（属性 Schema 校验）                            |
| 诊断码与格式                                   | 已实现                                                |
| 无损 CST                                       | 已实现                                                |
| 文本投影（add/update/remove + edge）           | 已实现（`packages/patch`）                            |
| 文本投影（move/annotate/chain 改写）           | Deferred                                              |
| 增量解析                                       | 已实现（`IncrementalParser`）                         |
| 增量编译                                       | 已实现（`cached` / `patched` / `assembled` / `full`） |
| 解析图与脏区装配                               | 已实现（session 级；view 仍整模型）                   |
| LSP / MCP server                               | Deferred                                              |
| 语义操作 + Revision                            | 已实现（内存层）                                      |
