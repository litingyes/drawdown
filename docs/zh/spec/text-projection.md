# 文本投影 · V1.1 规范

- 版本：0.1
- 状态：Accepted（结构操作已实现）
- 对应 RFC：[0007 扩展与 AI 协议](../rfc/0007-extensions-ai.md)
- 语法层：[V1.1 语法树](syntax-tree.md)
- 语法：[V1 语法规范](grammar.md)

文本投影是「语义文档 → `.draw` 源码」的桥。它接收一组[语义操作](../rfc/0007-extensions-ai.md#_2-ai-原生协议)，先把操作应用到模型，再只写语义发生变化的语句。语义文档始终是唯一事实来源，文本是它的投影。

本文定义 V1.1 的投影契约，由 `packages/patch` 实现，并通过 `drawdown apply` 暴露。

## 1. 保证

对每一组受支持的操作：

1. **语义等价。** 投影后的文本重新编译，得到的语义文档与「直接把操作应用到原文档」的结果一致（经过 §6 与 §7 的归一化）。
2. **局部编辑。** 未修改区域逐字节不变。单对象元素更新只在目标语句内部产生一次替换；匿名关系更新还可能给后续兄弟关系补 id（§7.2）。新增只在目标作用域锚点插入；删除只触碰目标语句以及操作语义上必须连带删除的语句。
3. **原子失败。** `conflict`、`invalid`、`unsupported`、`unverified` 都返回原文且没有编辑。失败的投影不会留下半写状态。
4. **自验证。** 投影器会重新编译自己的输出并比较文档 revision，通过后才返回 `applied`。

这些保证由测试兑现：测试会用 `edits` 重建文本并比较 revision，而不是相信写入器。

## 2. Source Map

投影需要知道「对象由哪条语句声明」。因此 `compile()` 在 AST / CST 之外返回 source map：

```ts
compile(source) → {
  state,
  ast,
  cst,
  source,
  locations: ReadonlyMap<Id, SourceLocation>,
  references: readonly ReferenceLocation[],
  views,
  themes,
  imports,
}

interface SourceLocation {
  id: Id;
  kind: "element" | "relationship";
  declarationKind: "node" | "group" | "edge" | "chain" | "implicit";
  statementSpan?: SourceSpan; // 不含 leading trivia
  span: SourceSpan; // 声明；隐式元素为首次引用
  scope: readonly string[];
  alias: string;
  explicitId?: string;
  parentId?: Id;
  chain?: { linkIndex: number; linkCount: number };
  anonymous?: { base: string; index: number };
}
```

- 元素（含端点隐式创建的节点）都有位置。
- 命名边、匿名边、chain 的每个 link 也都有关系位置。
- `anonymous` 记录 `~e:<from>-><to>[#n]` 的位置基与序号。
- 没有 `statementSpan` 的位置是隐式元素，没有语句可改。

端点是文本指向其他对象的唯一方式，因此 source map 也会记录它们：

```ts
interface ReferenceLocation {
  span: SourceSpan; // 端点限定名，按源码原样
  targetId: Id;
  statementSpan: SourceSpan; // 拥有该引用的 edge / chain 语句
}
```

只有解析成功的引用才会被记录；Draft 模式下未解析的点分名没有目标可指向。

## 3. 管线

```txt
text + operations
  → compile(text)                         必须 valid
  → applyOperations(document, operations) conflict / invalid 原样返回
  → diff(before, after)
  → 为新增/移动元素规划 alias 与作用域
  → 归一化目标文档
  → diff(before, normalized)
  → 校验 diff 是否能写成文本
  → 生成 TextEdit 列表
  → 重新编译 patch 后文本
  → 对齐 annotation 顺序与位置 id
  → 比较 revision
  → applied / conflict / invalid / unsupported / unverified
```

## 4. 编辑模型

```ts
interface TextEdit {
  start: number; // 原文本中的 UTF-16 偏移
  end: number;
  newText: string;
}
```

- 编辑按 start 升序、互不重叠。
- 更新替换语句 token 范围，保留语句前的 leading trivia（缩进与注释）。
- 删除从首 token 的 leading trivia 起点开始，并包含紧随其后的 `;`。
- 插入发生在 `}` 的 leading trivia 起点之前，因此 `}` 原有的空格/换行保持不变；空块和单行块会补齐换行。
- 新增行使用源文件探测到的换行符；插入缩进使用 formatter 的两空格。

## 5. 操作支持矩阵

| 操作                 | V1.1 | 说明                                                                  |
| -------------------- | ---- | --------------------------------------------------------------------- |
| `addElement`         | ✅   | node；`graph:group` 可建空组或有内容组；父级必须是 group 或 null      |
| `updateElement`      | ✅   | type、name、traits、properties；group 仅支持 name                     |
| `removeElement`      | ✅   | 声明及级联关系；子树可整体删除；隐式元素无需删除声明                  |
| `addRelationship`    | ✅   | 三种内置边类型；写成匿名边 + 显式 `id`                                |
| `updateRelationship` | ✅   | 独立 edge 与 chain link；directed ↔ bidirectional；角色顺序必须可表达 |
| `removeRelationship` | ✅   | 独立 edge 与 chain link；chain 仅在全部 link 都删除时删除整条语句     |
| `transaction`        | ✅   | 顺序执行、整体原子                                                    |
| `moveElement`        | ✅   | 已声明、非 group、无子元素；写显式 `id:` 并重写端点引用               |
| `annotate`           | ✅   | 单个已声明元素目标；必须有 motivation；id 与顺序由位置决定            |

明确拒绝的投影：

- `description` 变更（DSL 没有 description 语法）；
- group 的 traits、properties，以及进出 `graph:group` 的类型变更；
- 顶层保留属性 `id`、非法属性键、非有限数字；
- 内置操作符无法表达的关系 end 角色/顺序；
- 自定义关系类型；
- 更新隐式元素（没有声明）；
- 新增 group 的显式 id 无法由 alias 路径复现；
- 移动 group、隐式元素，或仍有子元素的元素；
- 移动元素到同批次新增的 group；
- 注解 relationship、隐式元素，或一次注解多个目标；
- 没有合法 motivation 的注解；
- 删除或改写已存在的注解。

## 6. 身份与归一化

投影会归一化操作结果，使文本可以精确复现：

- **Name。** 没有 name 的新元素使用生成的 alias 作为 name，因为声明一定会产生 name。
- **Type / Trait。** 统一规范化为 `graph:service`，写回时转成源码语法（`graph:service` → `service`，`cloud:aws.lambda` → `cloud.aws.lambda`）。
- **显式 id。** 当对象 id 与作用域限定 alias 不同时写入 `id:`；更新语句时保留原有显式 `id:`。
- **新增关系。** 一律写成匿名边 + 显式 `id`，避免引入新的关系符号 alias 改变既有引用的解析。
- **空 annotations。** 空列表省略，与编译器产物保持一致。
- **Group id。** group 没有属性块，因此新增 group 只能持久化等于「作用域限定 alias」的 id。
- **移动元素。** 即使 alias 不变也要写显式 `id:`，因为新作用域下的自然 id 已经不同。目标作用域未被占用时沿用原 alias，否则重新规划；指向该元素的所有引用都会改写到新路径。
- **Annotation。** annotation id 从不写入：它是 `~ann:<targetId>#<index>`，index 是该子句在目标元数据列表中的位置，数组顺序跟随声明顺序。因此调用方传入的 id 不会被持久化，没有 body 的注解会归一化为空文本 body。验证阶段先把期望注解对齐到重编译后的顺序，再比较 revision。

新增元素的 alias 规划顺序：

1. 合法且未被占用的显式 id；
2. name 的 slug；
3. `element`。

alias 会避开目标作用域已有符号、保留字，以及所有解析到**其他对象**的单段端点名。最后一条避免新 alias 改变既有未限定引用的解析；移动元素可以保留只被它自己引用的别名。

## 7. 语义归一化

### 7.1 隐式元素回收

文本无法声明一条语句都没提到的隐式元素。如果操作删除了最后一个引用它的关系，操作结果里可能仍保留它。投影会删除不再被关系、父级或 annotation 引用的隐式元素，使目标文档与文本可表达的形状一致。

### 7.2 匿名关系 id 稳定

匿名关系 id 是位置产物：`~e:a->b`、`~e:a->b#1`。删除或改写一个消耗计数的关系会让同基后续关系重新编号。投影因此：

1. 记录每个被删除或被改写匿名关系的 `(base, index)`；
2. 对每个 base 取最小受影响 index；
3. 给 after 中同 base、index 更大的存活匿名关系补显式 `id:`，保持原 id。

更新匿名边时一律写入显式 id。chain link 无法就地补 id，因此会拆分所在语句，把 id 落到独立边上。

### 7.3 移动会重写引用

被移动的声明通过显式 `id:` 保持身份，但抵达它的路径变了。投影因此：

1. 删除旧语句（含 leading comments），把重渲染后的语句追加到目标块；
2. 对 `references` 中目标被移动的每个端点，改写成新的「作用域限定路径」；
3. 跳过将被重写或删除的语句里的引用，因为那些语句自己会渲染新路径。

路径写成完整的点分形式（`backend.api`），它从根作用域解析，因此在任何作用域都有效。

`force` 删除容器会上提其子元素，投影把每个被上提的声明当作一次移动。

### 7.4 chain link 改写

chain 语句无法给单段表达到 alias、标签、trait 或属性，因此改动其中一段会重写整条语句：

1. 被删除的 link 消失；
2. 它们之间的未改动连续段仍保留为 chain，沿用原有的操作符与端点顺序，因为匿名 id 的基取决于这个顺序；
3. 被改动的 link、或位置 id 会漂移的 link 变成带显式 `id:` 的独立边。

所有 link 保持原有顺序，因此未改动段的匿名计数不变。全部 link 都被删除时按删除整条语句处理，而不是拆分。

## 8. 失败模型

| 状态          | 原因                                         | 文本       |
| ------------- | -------------------------------------------- | ---------- |
| `applied`     | 编辑生成且重编译 revision 一致               | 投影后文本 |
| `conflict`    | `baseRevision` 与当前文档不符                | 原文       |
| `invalid`     | 源文档不 valid、操作无效，或投影文本无法编译 | 原文       |
| `unsupported` | 操作合法但结果没有文本表示                   | 原文       |
| `unverified`  | 编辑重叠，或重编译 revision 与目标不符       | 原文       |

稳定诊断码：

- `E_PATCH_UNSUPPORTED`
- `E_PATCH_UNVERIFIED`

`E_REVISION_CONFLICT`、`E_INVALID_OPERATION` 以及编译诊断沿用原码。

## 9. API 与 CLI

```ts
const result = applyOperationsToText(source, operations, {
  baseRevision,
  strict: true,
});

if (result.status === "applied") {
  writeFileSync(path, result.text);
}
```

`applyOperationsToText` 接受 `SourceFile` 或字符串，返回 `{ status, text, edits, document, revision, diagnostics }`。

```bash
drawdown apply <file> --ops <file|inline-json> \
  [--base-revision <hash>] [--write] [--json] [--strict]
```

- `--ops` 接受数组或 `{ operations, baseRevision }`。
- 不带 `--write` 时把投影文本打到 stdout。
- `--json` 输出 `{ status, revision, text, edits, diagnostics }`。
- 退出码：`applied` 为 0，其他投影状态为 1，用法错误为 2。

第一次调用可以省略 `baseRevision`，把返回的 `revision` 传给下一次调用。

## 10. 验证与测试

实现覆盖：

- source map：元素、隐式节点、命名/匿名边、chain link；
- 每个受支持操作各一个成功用例，以及级联删除；
- 属性测试：用 `edits` 重建文本、证明未修改字节不变、比较重编译 revision 与归一化操作结果；
- 每类 unsupported 的原子失败；
- CRLF、注释、分号、单行图、确定性输出；
- CLI：打印、`--write`、`--json`、内联操作、非法输入、冲突。

## 11. 限制与后续

- 被替换语句内部的注释不保留；语句前的注释保留。
- 被替换语句会按 formatter 规范重新渲染，因此即使只改了 name，裸词属性值也会被加上引号。
- 插入语句统一使用两空格缩进，即使源文件使用其他缩进风格。
- `moveElement`、`annotate`、chain link 改写是下一步；分别需要端点引用重写与 annotation id/顺序对齐。
- 文本投影仍然全量重编译来验证结果，不使用增量的 `CompilerSession`；见[增量规范](incremental.md)。
