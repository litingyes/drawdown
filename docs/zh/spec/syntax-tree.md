# Drawdown 语法树 · V1.1 规范

- 版本：0.1
- 状态：Accepted（`packages/language` 已实现）
- 对应 RFC：[0004 编译器架构](../rfc/0004-compiler.md)
- 语法：[V1 语法规范](grammar.md)

无损语法树（CST）是 Drawdown 前端的语法保真层。它保留每一个 token、注释、空白与 span，使源码可以逐字节重建。

## 1. 目的

前端会产出三种相关结构：

```txt
源码
   │ 词法 + 语法
   ├── CST   全部 token 与 trivia；逐字节可回放
   ├── AST   编译器使用的语义化语法结构
   ▼
Typed IR
```

- **CST** 回答「原文到底写了什么、在哪里」；
- **AST** 回答「它是什么语法结构」；
- **Typed IR** 回答「它表达什么语义」。

CST 不是第二份语义事实。编译器仍然读取 AST；CST 保证源码保真，并为未来的文本编辑提供精确的语句、子句与 trivia 边界。

## 2. 树形

CST 节点覆盖一段连续的 token 叶子：

```ts
interface CstNode {
  kind: CstKind;
  span: SourceSpan;
  children: (CstNode | Token)[];
}
```

叶子是 lexer 的 `Token` 对象。trivia 仍挂在下一个 token 的 `leadingTrivia` 上，因此每个叶子贡献自己的 trivia 和 token 文本；token 数据不复制。

```txt
document
└─ graph
   ├─ "graph" token
   └─ block
      ├─ "{" token
      ├─ edge
      │  ├─ qualifiedName → "a"
      │  ├─ "->" token
      │  └─ qualifiedName → "b"
      └─ "}" token
```

document 根节点还包含 EOF token；文件尾的注释与空白位于 EOF token 的 `leadingTrivia` 中。

## 3. 节点种类

| 种类             | 覆盖内容                           | 子元素                                             |
| ---------------- | ---------------------------------- | -------------------------------------------------- |
| `document`       | 整个文件                           | graph、尾部 token、EOF                             |
| `graph`          | `graph "Name" { … }`               | `graph` token、可选 name token、`block`            |
| `block`          | graph 或 group 的主体              | `{`、语句节点、`;`、`}`                            |
| `node`           | 节点声明或裸 alias                 | alias、`:`、类型、label、trait/meta/property 节点  |
| `group`          | `alias: group "Label" @meta { … }` | alias、`:`、`group`、label、meta 节点、`block`     |
| `edge`           | 边或命名边                         | alias/`=`、端点、运算符、label、meta/property 节点 |
| `chain`          | 链式表达式                         | 首端点、一个或多个 `chainLink`                     |
| `chainLink`      | 链中的一段                         | 运算符与目标 `qualifiedName`                       |
| `view` / `theme` | view 或 theme 声明                 | keyword、name、`propertyBlock`                     |
| `import`         | import 声明                        | keyword、路径 token                                |
| `qualifiedName`  | 名称或类型路径                     | identifier 与 `.` token                            |
| `traitClause`    | `with a, b`                        | `with`、identifier、`,`                            |
| `metaClause`     | `@name(value)`                     | `@`、name、`(`、`value`、`)`                       |
| `propertyBlock`  | `{ key: value … }`                 | `{`、`property` 节点、分隔符、`}`                  |
| `property`       | 属性块条目或对象成员               | key、`:`、`value`                                  |
| `value`          | 任意值                             | 标量 token，或 `arrayValue` / `objectValue`        |
| `arrayValue`     | `[ … ]`                            | `[`、`value` 节点、`,`、`]`                        |
| `objectValue`    | `{ … }`                            | `{`、`property` 节点、`,`、`}`                     |

分隔符按语法归属保留：

- 语句的 `;` 属于 `block`，因为语句节点在分隔符之前结束；
- 属性或对象成员之间的分隔符属于外层 `propertyBlock` / `objectValue`；
- trait 子句里的 `,` 属于 `traitClause` 节点。

## 4. 不变量

1. **逐字节回放。** 对任意输入（空文件、BOM、CRLF、注释、畸形文档），`printCst(cst) === source.text`。
2. **token 完整。** `tokensOf(cst)` 与 lexer token 流一致：每个 token 恰好一次、按源码顺序、末尾恰好一个 EOF。
3. **完整分割。** 每个 token 叶子的 leading trivia 与 token 文本占据下一段源码区间；无空隙、无重叠。
4. **span 嵌套。** 节点 span 是首末 token 叶子的范围；每个子节点 span 都在父节点 span 内。leading trivia 不计入 `span`。
5. **恢复安全。** 失败的语法结构可以没有专属节点，但它的 token 不能丢失，必须留在外层节点中。

解析器可以在语法错误后恢复而不为畸形语句生成节点；树仍然覆盖整个文件，诊断负责说明哪里出错。

## 5. API

```ts
import {
  isCstNode,
  parse,
  printCst,
  tokensOf,
  verifyCst,
} from "@drawdown/language";

const result = parse(source);

printCst(result.cst); // 还原 source.text
tokensOf(result.cst); // 按顺序返回全部 token 叶子
isCstNode(node); // 把 CstElement 收窄为 CstNode
verifyCst(result.cst, source.text); // 返回 [] 表示全部不变量成立
```

`compile()` 在 `ast`、`source` 之外以 `cst` 暴露同一棵树。`verifyCst` 是调试与测试辅助函数，返回问题列表；`parse()` 不会调用它。

面向长期持有的编辑器 session，`IncrementalParser` 只重新解析一个顶层语句窗口，并把其余节点重绑定到新的 token 流。它返回与全量解析相同的 `ParseResult`；无法证明可安全复用时回退到 `parse`。见[增量规范](incremental.md)。

## 6. 错误恢复

即使解析发生恢复，CST 仍然无损。例如：

```draw
graph {
  backend: group "Backend" {
    api: service "API"
```

文件没有闭合括号；解析器报告 `E_UNCLOSED_BLOCK`，仍产出一棵覆盖每个字符的树。已经解析出的 group 与 node 保持结构，缺失的 `}` 只是不存在。

若某条语句在生成 AST 语句之前就失败，它可能没有语句节点；其 token 仍留在外层 block 中，因此回放与 token 完整性不受影响。

## 7. span 与 trivia

- 偏移是源码的 UTF-16 code unit 下标，与 `SourceSpan` 约定一致。
- `CstNode.span` 是 token 范围：首 token start 到末 token end，不包含首 token 的 leading trivia。
- 写在语句前的注释属于该语句首 token；它位于语句节点的叶子内，但在 `span.start` 之外。
- 文件尾的注释与空白属于 EOF token，因此属于 `document` 节点。
- 文本投影正是这样计算的：删除语句时从首 token 的 leading trivia 起点开始，语句前的缩进与注释随之删除。见[文本投影规范](text-projection.md)。

## 8. 与 AST、IR 的关系

- AST 仍是符号解析与校验的输入；CST 不改变诊断、IR 或渲染结果。
- Formatter 仍产出规范化文本，不利用 CST 保留排版。
- 下一层建立在这棵树之上：[文本投影规范](text-projection.md)借助编译器 source map 与 CST，只替换目标语句、保留未修改字节与注释，再重新编译并比对 IR。
- [增量规范](incremental.md)定义 `IncrementalParser` 如何复用整条语句单元，同时保持相同的 CST 不变量与安全的全局回退。

文本投影**不属于**本规范；本文止于语法保真。

## 9. 测试

实现由以下测试覆盖：

- 示例与 benchmark 语料的回放；
- 空输入、单行输入与畸形输入的回放；
- 对照 lexer token 流的完整性与顺序；
- AST/CST 语句 span 对账；
- 一个负例，证明 `verifyCst` 会拒绝丢失源码的树；
- 增量解析等价性与 CST 回放测试（见[增量规范](incremental.md)）。
