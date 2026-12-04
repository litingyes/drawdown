# Drawdown DSL · V1 语法规范

- 版本：0.1
- 状态：Accepted（与 `packages/language` 实现一致）
- 语法版本号：`grammarVersion = "0.1"`

本文件是 V1 的规范级语法描述。设计动机见 [RFC 0003](../rfc/0003-dsl.md)。

## 1. 词法

### 1.1 字符与空白

- 源文件为 UTF-8。
- 空白：空格、制表符、垂直制表、换页、BOM。
- 换行：`\n`、`\r\n`、`\r`。
- 空白与换行是 trivia，不产生 token；它们决定语句边界与格式化。无损语法树保留全部 trivia，见[语法树规范](syntax-tree.md)。

### 1.2 注释

```
行注释：// 到行尾
块注释：/* ... */（可跨行；未闭合报 E_SYNTAX）
```

注释是 trivia，附着到下一个 token；格式化器保留语句级注释。

### 1.3 标识符

```
identifier = (letter | "_") , { letter | digit | "_" | inner-hyphen } ;
inner-hyphen = "-" , (letter | digit | "_") ;
letter = "A".."Z" | "a".."z" ;
digit  = "0".."9" ;
```

- 大小写敏感。
- 允许内部连字符：`externally-visible`。
- 不允许以 `-` 开头或结尾。

### 1.4 字符串

```
string = '"' , { character | escape } , '"' ;
escape = "\\" , ('"' | "\\" | "/" | "n" | "t" | "r" | "b" | "f" | unicode) ;
unicode = "u" , 4 * hex-digit ;
```

- 字符串不能包含裸换行；遇到换行视为未闭合（`E_UNTERMINATED_STRING`）。

### 1.5 数字

```
number = [ "-" ] , digit , { digit } ,
         [ "." , digit , { digit } ] ,
         [ ("e" | "E") , [ "+" | "-" ] , digit , { digit } ] ;
```

### 1.6 标点

```
{ } [ ] ( ) : ; , . = @
->  <-  <->  --
```

其他字符产生 `E_SYNTAX`，并作为 punct token 保留以便恢复。

### 1.7 保留字

```
graph group view theme import with true false null
```

保留字不能作为顶层 alias；作为属性值 `true` / `false` / `null` 有字面量含义。V1 的 parser 仍允许保留字出现在类型、Trait 与属性名位置，这类写法应避免；后续版本会收紧。

## 2. 语法

```ebnf
Document        = GraphDeclaration , EOF ;

GraphDeclaration
                = "graph" , [ String ] , Block ;

Block           = "{" , { Statement } , "}" ;

Statement       = NodeDeclaration
                | GroupDeclaration
                | EdgeDeclaration
                | ChainExpression
                | ViewDeclaration
                | ThemeDeclaration
                | ImportDeclaration ;

NodeDeclaration = Alias , ":"
                  , [ TypeReference ]
                  , [ String ]
                  , [ TraitClause ]
                  , { MetaClause }
                  , [ PropertyBlock ]
                | Alias ;                     (* 裸节点声明 *)

GroupDeclaration
                = Alias , ":" , "group", [ String ]
                  , { MetaClause }
                  , Block ;

EdgeDeclaration = [ Alias , "=" ]
                  , Endpoint , EdgeOperator , Endpoint
                  , [ ":" , String ]
                  , [ TraitClause ]
                  , { MetaClause }
                  , [ PropertyBlock ] ;

ChainExpression = Endpoint , EdgeOperator , Endpoint
                  , { EdgeOperator , Endpoint } ;

EdgeOperator    = "->" | "<-" | "<->" | "--" ;
Endpoint        = QualifiedName ;
QualifiedName   = Identifier , { "." , Identifier } ;
TypeReference  = QualifiedName ;
Alias           = Identifier ;

TraitClause     = "with" , Identifier , { "," , Identifier } ;
MetaClause      = "@" , Identifier , [ "(" , Value , ")" ] ;

PropertyBlock   = "{" , { Property } , "}" ;
Property        = Identifier , ":" , Value ;

ViewDeclaration = "view" , String , PropertyBlock ;
ThemeDeclaration= "theme" , String , PropertyBlock ;
ImportDeclaration = "import" , String ;

Value           = String
                | Number
                | "true" | "false" | "null"
                | BareWord
                | Array
                | Object ;

Array           = "[" , [ Value , { "," , Value } , [ "," ] ] , "]" ;
Object          = "{" , [ Property , { "," , Property } , [ "," ] ] , "}" ;
BareWord        = Identifier ;   (* 作为字符串值 *)
```

### 2.1 语句分隔

- 语句之间使用换行或 `;`。
- `}` 与 EOF 可以结束最后一条语句，不需要额外分隔符。
- 属性块内部使用换行、`;` 或 `,` 分隔属性。
- 数组与对象值内部使用 `,` 分隔。

### 2.2 可选结构

- `graph` 名称可省略：`graph { … }`。
- 节点类型可省略：`customer: "Customer"`。
- Label 可省略：`customer: person`。
- Trait、metadata、属性块均可省略。
- `view` / `theme` / `import` 可出现在 graph 块内的任意位置。

## 3. 语义

### 3.1 隐式节点

边端点引用未声明的单名 alias 时，编译器在当前作用域创建隐式节点：

- 类型：`graph:node`
- 名称：alias
- 无属性、无 Trait

后置声明补充同一节点；声明先于或后于使用必须得到相同语义模型。

未声明的点分引用（`a.b`）不创建节点：Draft 模式保留未解析引用并警告，Strict 模式报错。

### 3.2 作用域

- graph 块是根作用域。
- 每个 group 建立一个子作用域，group 本身是父作用域中的元素。
- alias 在所属作用域内唯一；重复报 `E_DUPLICATE_SYMBOL`，保留第一次声明。
- 单名引用：当前作用域 → 父作用域链。
- 点分引用：根作用域优先，其次当前作用域。

### 3.3 关系方向

| 运算符    | 关系类型                   | ends               |
| --------- | -------------------------- | ------------------ |
| `A -> B`  | `graph:directed-edge`      | source=A, target=B |
| `A <- B`  | `graph:directed-edge`      | source=B, target=A |
| `A <-> B` | `graph:bidirectional-edge` | source=A, target=B |
| `A -- B`  | `graph:undirected-edge`    | end=A, end=B       |

- 运算符只表达语义方向，不表达线型；虚线、粗细属于 Theme。
- 命名关系：`read = api -> db: "read"`。
- 链式表达式按文本顺序连接，方向逐链接解析；链式表达式不允许标签（`E_CHAIN_LABEL`）。
- 命名关系不允许参与链式表达式。
- Edge 声明接受与 Node 相同的 `with` TraitClause；chain 表达式不能携带 trait。

### 3.4 类型与 Trait

- 无前缀类型归一化为 `graph:<name>`。
- 点号写法 `cloud.aws.lambda` 归一化为 `cloud:aws.lambda`。
- Trait 同样归一化；Trait 子句接受限定名：`with critical, demo.audited`。
- 未知类型 / Trait：Draft 警告（`W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`），Strict 错误。
- 类型与 Trait 的实际能力由 Schema Registry 决定，语法层不写死。

### 3.5 属性与元数据

- 属性值是 JSON-like 数据；V1 允许裸词作为字符串（`direction: right`）。
- 词汇表可以为 Type 或 Trait 声明属性 Schema。违反时 Draft 警告、Strict 错误；原值仍进入 IR。见[属性 Schema 规范](property-schema.md)。
- `id` 是保留属性：必须是字符串，提取为对象身份，不进入普通属性。
- `@name(value)` 生成 Annotation：
  - `type: core:annotation`
  - `motivation: name`
  - `body.value`: 字符串；若 value 不是字符串，使用规范化 JSON。

### 3.6 View / Theme / Import

- `view "Name" { … }` 支持 `direction`、`include`、`exclude`、`groups`、`align`、`order` 与 `pin`。
  - `direction`：right / left / up / down；非法值报 `W_UNSUPPORTED_VIEW_OPTION`。
  - `include` / `exclude`：单键选择器对象数组（`type` / `trait` / `id` / `group`）。命中会包含元素及其子树；排除优先。边跟随可见端点。
  - `groups`：扁平的视图级分组。存在时替代该视图的语义包含框；模型不变。
  - `align` / `order` / `pin`：L2 布局约束。`align` 把节点合并到同一层，`order` 固定层内顺序，`pin` 把节点贴到层的交叉轴边缘。非法项报 `W_VIEW_INVALID` 并丢弃。详见[布局约束规范](layout-constraints.md)。
  - 未知选项：`W_UNSUPPORTED_VIEW_OPTION`。详见[视图选择规范](view-selection.md)。
- `theme "Name" { … }` 是投影输入：在内置或声明基底上覆盖绘制与可选几何 token。默认应用首个声明主题，调用方可以选择其他主题；非法值报 `W_THEME_INVALID`，重名或保留名报 `E_DUPLICATE_THEME`。几何是 `geometry` 下的 JSON 风格对象，布局相关 token 在布局前解析。详见[主题 DSL 规范](theme-dsl.md)。
- `import "…"`：解析并保留，V1 不解析依赖（`W_IMPORT_UNSUPPORTED`）。

### 3.7 身份

见 [IR 规范 ID-001](ir.md)（第 2 节「身份与引用」）。简言之：

1. 显式 `id:` 优先；
2. 否则使用作用域限定 alias；
3. 匿名关系使用结构 ID。

## 4. 错误恢复

解析器遇到错误时：

1. 记录诊断（带 span），不中断整个文件。
2. 在语句级同步：跳到下一行、`;` 或当前块的 `}`。
3. 属性块内部错误：丢弃当前行剩余部分，继续解析后续属性。
4. 未闭合块：在块起始位置报 `E_UNCLOSED_BLOCK`，保留已解析内容。
5. 链式标签：消费标签并继续，报 `E_CHAIN_LABEL`。

必须支持的不完整输入：

```draw
graph {
  api ->
}
```

```draw
graph {
  backend: group {
    api: service "API"
```

```draw
graph {
  api -> unknown.node
}
```

## 5. 格式化

`drawdown fmt` 的规范输出：

- 2 空格缩进。
- 每个语句一行；属性块多行。
- 字符串使用双引号；裸词值统一加引号。
- 类型、Label、Trait、metadata 顺序固定：`alias: type "Label" with a, b @meta { … }`；edge 使用 `alias = a -> b: "Label" with a, b @meta { … }`。
- 空块写作 `{}`。
- 注释保留在语句前，逐行缩进。
- 格式化必须幂等：`format(format(x)) === format(x)`。

## 6. V1 与设计稿的差距

| 设计稿                         | V1                     |
| ------------------------------ | ---------------------- |
| 显式 `model { }` 块            | 隐式 model             |
| 多模型 / 跨文件 import         | 仅解析 import          |
| View 过滤、View-level grouping | 命名视图、选择器与分组 |
| 参数化 Trait                   | 无参数 Trait           |
| 通用表达式 / 宏                | 不支持                 |
| 无损 CST / 文本投影            | CST 与文本投影已实现   |

## 7. 兼容性

- 语法版本 `0.1`；在 1.0 前允许破坏性变更，但需要在 `docs/decisions.md` 记录。
- 新增语法必须不改变已有合法文档的语义。
- 领域扩展通过类型注册接入，不新增关键字。
