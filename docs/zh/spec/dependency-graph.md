# 语义依赖图与脏区装配 · V1.1 规范

- 版本：0.1
- 状态：已接受（在 `packages/compiler` 中实现）
- 对应 RFC：[0004 编译器架构](../rfc/0004-compiler.md)
- 相关：[V1.1 增量解析与增量编译](incremental.md)、[V1.1 语法树](syntax-tree.md)

## 1. 目的

[增量规范](incremental.md) 中的 session 已经复用语法、并能就地补丁拓扑稳定的字段编辑，但结构性编辑过去总要重做整篇文档的语义解析。本规范增加一张 **session 级解析图** 和一条 **脏区装配** 路径：

```txt
上一版语义结果 + 解析图
          │
   结构编辑 → 生成复用计划
          │
   resolver：复用干净站点的解析，
             只重算脏站点
          │
   结果与全量编译一致
```

不变量保持不变：

> 每一次装配结果都必须与从最终文本全量编译的结果逐字段相等。无法证明复用时，session 回退到全量解析。

解析图不属于 Typed IR，也不会由 `compile()` 返回；它只在 session 中按需构建。

## 2. 单元与稳定身份

一个单元是一条语句，包括组内的嵌套语句。每个单元在 session 内获得稳定 id `u<n>`。

每次更新时，session 会把上一版每条语句的 span 映射过这次文本变更，再与新语句 span 配对：

- 映射后的 span 相同 → 复用旧单元 id；
- 新单元没有匹配或匹配有歧义 → 分配新 id；
- 语句内容变化时仍可能匹配（映射 span 覆盖替换区），但其拓扑键会单独比较。

id 只是身份提示。是否复用语义，始终要重新检查单元的拓扑键、作用域路径和查找探针。

语句的作用域路径是包含它的组别名链；graph body 为空路径。

## 3. 解析图

resolver 按源顺序为每条 edge/chain 语句记录一个站点：

```ts
interface SiteRecord {
  key: string; // 不含路径的拓扑：kind、alias、显式 id、操作符、端点文本
  scope: string; // 作用域路径；graph body 为 ""
  endpoints: SiteEndpoint[]; // parts、解析后的 id、ref、查找探针
  implicits: ImplicitCreation[]; // 该站点创建的隐式节点及端点序号
  relationships: Id[]; // 该站点产生的 relationship id
}
```

查找探针记录 `Scope.lookup` 的一步：

- `kind: "symbol"`——在 `scope + name` 处命中（或未命中）；
- `kind: "child"`——点分名跨过（或未能跨过）子作用域；
- 命中结果携带 `id`、`symbolKind` 和 `implicit` 标记。

探针严格按照 resolver 的查找顺序记录：单名从当前作用域逐级向上；点分名先 root-relative，再 current-relative。

创建隐式节点的站点会记录 `{ id, alias, scope, endpoint }`。

## 4. 复用计划

`planAssembly` 在 resolver 之前运行。只要下列任一条件不满足，就返回 `null`（全量解析）：

- 上一版状态是 valid，且上一版 parse 与 resolver 诊断均为空；
- 当前 parse 没有诊断；
- 文档仍有 graph；
- 上一版 snapshot 至少有一个站点；
- view / theme / import 单元没有增删改。

随后：

1. 从新 AST 构建轻量声明表：作用域、alias → `{ id, kind }`、子作用域、全局已占用 id 集合。发现重复 alias 或 id 就放弃计划。
2. 按 unit id 把新站点与旧站点配对。缺少记录、作用域路径不同或拓扑键不同 → 站点脏。
3. 用新声明表逐条验证旧探针：
   - 声明符号必须保持相同 id 与 kind；
   - 子作用域探针必须保持相同存在性；
   - 期望隐式的探针必须仍然在所有声明中落空，并记录对旧创建站点的依赖。
4. 对隐式创建站点做依赖闭包：创建者变脏或已删除时，依赖它的站点也变脏。
5. 为干净站点返回 `WeakMap<Statement, SiteRecord>`。一个干净站点都没有时返回 `null`。

计划是保守的：它只证明一次查找的 **声明符号输入** 没有变化；resolver 在物化隐式节点时仍会做安全检查。

## 5. 装配

干净路径不是第二套编译器。`resolveGraph` 接收复用表，仍然完整执行 declare、id 分配、relationship 构建、source map 记录和 validate；只有干净站点的端点查找被跳过：

1. 校验复用记录的 scope 与拓扑键。
2. 在修改任何状态之前先校验全部隐式创建：隐式必须属于站点自身作用域、id 必须等于 qualified alias、名称不得已存在于该作用域、祖先作用域或已占用 id 集合。
3. 按记录顺序、用新端点 span 物化隐式节点。
4. 复用每个端点的 `{ id, ref }`；用新名字 span 记录 reference。
5. 用新语句的 label、traits、properties 和操作符重建 relationship；匿名 relationship id 按站点顺序全局重新分配，保证计数与全量解析一致。
6. 记录新的站点，携带复制过来的探针和新解析结果。

named edge 与显式 id 会在复用前核对上一版 relationship id；不一致就走正常解析。

装配过程中只要出现任何 resolver 诊断，session 就丢弃该结果并全量重跑。validation 诊断由正常的 `validateDraft` 重建，可能和全量结果一样出现在装配结果中。

### 顺序规则

装配后的 draft 保持全量编译的顺序：

- 声明按源码遍历顺序；
- 隐式节点按站点顺序；
- relationship 按站点顺序；
- annotation 按声明顺序；
- source map 的 location 与 reference 顺序与全量一致。

## 6. 模式选择

| 模式        | 前置条件                                                        | 工作                                                     |
| ----------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `cached`    | 语法干净；语义单元键未变                                        | 复用 state/draft；重映射 span；保留解析图                |
| `patched`   | 语法干净；拓扑未变；只有字段编辑                                | 补丁变化的声明/关系；保留并裁剪解析图                    |
| `assembled` | 上一版有效且干净；parse 干净；复用计划非空；resolver 结果无诊断 | 重建声明与 draft；复用干净端点解析；重算脏站点；validate |
| `full`      | 其他情况                                                        | 在增量解析的 AST 上执行完整 resolve + validate           |

`assembled` 在 `patched` 失败之后、`full` 之前尝试。

### 回退条件

出现下列情况时回退 `full`：

- 上一版不是 valid，或上一版存在 parse/resolver 诊断；
- 当前 parse 有诊断；
- view / theme / import 单元变化；
- 新声明表出现重复 alias 或 id；
- 没有任何站点可复用；
- 复用站点的隐式无法安全物化；
- 装配后的 resolve 产生任何 resolver 诊断；
- 文档 header/footer 或整文件替换导致单元无法安全配对。

## 7. 公共查询

session 暴露一张基于当前 draft 的只读依赖图：

```ts
const session = new CompilerSession(text);

session.graph.dependenciesOf("backend.api"); // ["backend"]
session.graph.dependentsOf("backend.api"); // 子元素、关联关系、注解
session.graph.scopeOf("backend.api"); // ["backend"]
```

方向：

| 对象    | `dependenciesOf` | `dependentsOf`           |
| ------- | ---------------- | ------------------------ |
| 元素    | 父元素           | 子元素 + 关联关系 + 注解 |
| 关系    | 已解析的两端     | 指向它的注解             |
| 注解    | 它的 targets     | —                        |
| 未知 id | `[]`             | `[]`                     |

查询在每次 update 后按需重建。V1 的 view 是整模型投影，因此暂不把 view 依赖暴露为边。

## 8. 限制

- 只复用端点解析；声明、元素/关系对象、source map 和 validation 仍然全量重建。
- view 投影、主题、布局和渲染仍是整模型。
- `assembled` 只从「有效且 resolver 干净」的上一版出发。
- 隐式节点是物化，不是就地补丁。
- 不做增量词法、嵌套窗口、布局或渲染器工作。View 选择由普通 resolver 解析，不改变本解析图。
- 解析图只属于 session，不进入 IR，也不进入 schema manifest。
- session 仍是同步、单调用方。

## 9. 测试与指标

测试套件断言：

- 每次装配更新都与全量编译在 `state`、`ast`、`cst`、`source`、`locations`、`references`、`views`、`themes`、`imports` 上相等；
- 覆盖声明增删、声明↔隐式互转、匿名 id 重编号、chain 编辑、组重命名和 strict 模式；
- `cached` 与 `patched` 之后的下一次结构编辑仍能装配；
- 不支持的变化返回 `full`；
- 确定性结构 fuzz 序列逐字段对比，并实际触发 `assembled`；
- `session.graph` 跟随当前 draft，并返回确定顺序的数组。

不做计时断言。等价性是契约；装配是架构步骤，不是性能承诺。
