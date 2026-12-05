# 增量解析与增量编译 · V1.1 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/language` 与 `packages/compiler` 实现）
- 对应 RFC：[0004 编译器架构](../rfc/0004-compiler.md)
- 相关文档：[V1.1 语法树规范](syntax-tree.md)、[V1.1 文本投影规范](text-projection.md)、[V1.1 增量视图投影与布局规范](incremental-view-layout.md)

## 1. 目的

V1 编译器是纯函数：每次检查、编辑和渲染都从一次全新的解析与语义解析开始。编辑器需要另一种形态：

```txt
上一版文本 + 文本变更
          │
          ▼
增量解析   复用未变化的语句
          │
          ▼
增量编译   复用未变化的语义
          │
          ▼
与全量编译完全相同的结果
```

增量 session 是 LSP、MCP server 与交互式编辑器的基础。它不是另一套编译器，而是现有管线前面的一个有边界、保守的复用层。

必须满足的不变量：

> 每一次更新的增量结果，都必须与对最终文本从零解析、从零编译的结果逐字节、逐字段相等。无法证明这一点时，session 回退到全量操作。

## 2. 文本变更与语法单元

一次变更是一个连续替换：

```ts
interface TextChange {
  start: number; // 包含，UTF-16 code unit 偏移
  end: number; // 不包含
  newText: string;
}
```

多次编辑由调用方反复调用 session。偏移约定与 `SourceSpan` 相同，不是字节偏移。

一个**语法单元**是 graph block 中的一条顶层语句，连同它前面的注释和缩进。group 整体是一个单元；它的 body 随该单元一起重新解析。除 `}` token 自身拥有的文本外，单元覆盖整个 body。

parser 记录：

- 语句及其 AST/CST 节点；
- 首尾 token 下标；
- 首个 token 的 leading trivia 起点与末个 token 的 end；
- 语句及其后分隔符在 block children 中的范围。

## 3. 解析器 API

```ts
import { IncrementalParser } from "@drawdown/language";

const parser = new IncrementalParser(source, "diagram.draw");

const update = parser.update({
  start: 42,
  end: 49,
  newText: "Orders",
});

update.stats.mode; // "incremental" | "full"
update.stats.reusedStatements;
update.stats.reparsedStatements;

parser.text; // 当前文本
parser.result; // 当前 ParseResult
```

`setText(next)` 根据公共前后缀计算一次最小变更，并委托给 `update`。

非法区间抛 `RangeError`，session 保持不变。

## 4. 增量解析

### 4.1 窗口选择

对于 body 内的编辑：

1. 找出所有文本范围与变更重叠的顶层单元。
2. 向左右各扩一个单元，让「语句合并/拆分/注释归属变化」能与相邻语句重新同步。
3. 窗口从首个单元的 leading trivia 起点开始，到末个单元的末 token end 结束。若窗口到达最后一个单元，则扩展到 `}` token 的起点，使 `}` 前的尾随注释与空白仍由新的 `}` token 拥有。

在 `}` 处的插入按「追加到最后一个单元」处理。

### 4.2 片段解析

V1.1 的 session 每次仍对整篇文档做词法分析；增量词法推迟。随后：

1. 按窗口边界切出新的 token 流片段。
2. 追加一个零长度 synthetic EOF token。
3. 调用 `parseStatementSlice`，复用现有语句解析器，但不构造 graph wrapper。
4. 若片段产生诊断、有未消费 token 或越出窗口，则拒绝该结果。

### 4.3 语法树拼接

新的 CST 由以下部分组成：

- 窗口之前的旧 block children；
- 新片段元素；
- 窗口之后的旧 block children；
- 新的 `}` 与 EOF token。

旧节点会**重绑定（rebase）**：叶子按顺序匹配新的 token 流，并校验 leading trivia 文本完全一致；span 由新 token 重新计算。片段中的新元素直接插入。最后用 `printCst` 与 `verifyCst` 自检；失败则全量解析。

AST 由窗口之前的旧语句、片段中的新语句，以及窗口之后按变更 delta 平移的旧语句组成。嵌套 span、qualified name、meta clause 与 property block 全部递归平移。`graph` 与 `document` 的 span 由最终 CST 重建。

### 4.4 回退

以下任一情况放弃增量路径：

- 上一次解析有词法/语法诊断；
- 文档没有 graph，或 graph block 未闭合；
- 变更在 graph body 之外（header、footer 或 `}` token）；
- 没有顶层单元与变更重叠；
- 窗口 token 边界无法对齐；
- 新文本的词法分析产生诊断；
- 片段解析产生诊断或留下未消费 token；
- CST 自检或 token 重绑定失败；
- 新单元无法与 AST 对齐。

回退是正常路径。它返回与 `parse(text)` 相同的 `ParseResult`，并标记 `stats.mode === "full"`。

## 5. 编译器 API

```ts
import { CompilerSession } from "@drawdown/compiler";

const session = new CompilerSession(source, {
  path: "diagram.draw",
  strict: false,
});

const update = session.update({
  start: 42,
  end: 49,
  newText: "Orders",
});

update.stats.mode; // "cached" | "patched" | "assembled" | "full"
update.stats.reusedStatements;
update.stats.patchedStatements;
update.stats.assembledStatements;
update.stats.syntax; // parser stats
```

`CompilerSession` 持有一个 `IncrementalParser`。选项在 session 生命周期内固定；修改 `strict`、`registry`、`documentId` 或 `path` 时需新建 session。

## 6. 编译模式

| 模式        | 前置条件                                                                         | 工作                                                                  |
| ----------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `cached`    | 上次与本次 parse 均无词法/语法诊断；语义单元键未变化；已有 span 全部可安全重映射 | 复用 `state`、draft、views、themes、imports；重映射 source map 与诊断 |
| `patched`   | 上次状态 valid；上次 parse/resolver 诊断为空；本次 parse 诊断为空；拓扑键未变化  | 克隆 draft，替换变化的元素/关系，重建 annotations，执行完整校验       |
| `assembled` | 上一版有效且干净；parse 干净；解析图给出非空复用计划                             | 重建声明、draft 与校验；复用干净端点解析；只重算脏站点                |
| `full`      | 其他情况                                                                         | 对增量解析得到的 AST 执行完整 resolve + validate                      |

`assembledStatements` 统计装配计划没有复用的单元（新增/变化的声明、脏站点）；`reusedStatements` 是其余单元。其他模式该字段为 0。

### 6.1 拓扑键

拓扑键只包含身份与结构：

- 单元路径与顺序；
- node、group、edge 的 kind；
- alias 与显式 `id`；
- group 嵌套；
- edge operator 与端点文本；
- chain 端点与 link；
- view/theme/import 声明（V1.1 将这三类视为整体取值单元）。

label、type、trait、property、metadata 与注释**不**进入拓扑键。它们是 `patched` 模式可以原地修改的字段。

### 6.2 span 安全

复用任何旧 source map 或诊断之前，session 会检查所有已知 span：

- 严格位于变更之前或之后的 span 安全；
- 完整覆盖替换区间的 span 安全；
- 部分落在替换区间内的 span 不安全；
- `cached` 模式下，仅仅接触变更边界的 span 也不安全，因为 parser recovery 可能在不改变语义 AST 的情况下延长 span；
- `patched` 模式下，变化语句的 span 由新 AST 重建，因此该检查只作用于未变化的 span。

这是刻意的保守策略。即使语义 AST 恰好未变，替换整条语句或为了统一换行符替换整个文件也会回退到 `full`。

### 6.3 局部补丁

在 `patched` 模式中，session：

1. 克隆上一版 draft 的 element 与 relationship map。
2. 根据新 AST 与旧 parent 链接重建变化的 node/group 元素。
3. 根据新的 label、traits 与 properties 重建变化的 edge 关系；拓扑稳定，因此 ends 与 id 不变。
4. 按声明顺序完整重建 annotations，保持 `~ann:<target>#<index>` id 规则。
5. 对补丁后的 draft 执行完整 `validateDraft`。
6. 通过变更重映射 `locations`、`references` 与校验 span。

只有 node/group/edge 的字段变化会走局部补丁。view/theme/import 变化、alias 变化、端点变化、operator 变化与显式 id 变化都会破坏拓扑；它们交给 `assembled`，无法证明复用时再回退 `full`。见[依赖图规范](dependency-graph.md)。

## 7. 等价性与诊断

每种模式的公共结果都是普通 `CompileResult`：

- `state` 及其诊断；
- AST 与 CST；
- source file 与 line starts；
- source map（`locations`、`references`）；
- views、themes、imports。

测试套件在每次更新后把每个字段与 `compile(finalText)` 对比，包括诊断 span 与顺序。解析器更新同样与 `parse(finalText)` 对比 `ast`、`cst`、`tokens`、`diagnostics`。

诊断顺序保持 V1 顺序：

```txt
词法诊断
语法诊断
resolver 诊断（先声明，后边）
validator 诊断
```

`cached` 保留上一版语义诊断的顺序并重映射 span；`patched` 没有 resolver 诊断且重新执行校验；`full` 使用正常管线。

## 8. 限制

V1.1 有意停在保守边界：

- 仍然整篇词法分析；
- 解析窗口是顶层语句，不是嵌套语句列表；
- 声明、draft 与校验仍全量重建；只复用端点解析；
- `cached` 与 `patched` 都要求语法 parse 干净；`cached` 仍可携带语义诊断；
- `patched` 要求文档此前 valid 且无诊断；
- annotations 整体重建，不做增量补丁；
- 渲染没有增量路径；View 投影与布局复用见[增量视图投影与布局规范](incremental-view-layout.md)；
- session 是同步的，不支持并发调用。

下一步是增量词法与嵌套语法窗口；稳定布局重排已在 V1.7 落地，声明式扩展清单加载已在 V1.8 落地。声明 → 边的解析图与结构编辑脏区装配见[依赖图规范](dependency-graph.md)；增量 View、Layout 与 Scene 复用见[增量视图投影与布局规范](incremental-view-layout.md)与[增量场景渲染规范](incremental-rendering.md)。

## 9. 测试与指标

质量标准是等价性，不是速度：

- 对每个示例做脚本化编辑，覆盖 CRLF、BOM、星面字符、注释、分号与畸形输入；
- 确定性的 fuzz 编辑序列，逐步把 parser 与 compiler 的每个字段与全量运行比较；
- 明确断言 `incremental`、`cached`、`patched`、`assembled` 路径确实被执行；
- 结构编辑逐步把装配结果与全量编译逐字段对比，无法证明复用时必须回退；
- 既有 formatter 幂等、CST 回放与 golden SVG 测试保持不变。

测试不约束 wall-clock 时间；性能是优化问题，等价性是正确性要求。
