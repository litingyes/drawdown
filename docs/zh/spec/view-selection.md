# Drawdown 视图选择 · V1.2 规范

- 版本：0.1
- 状态：Accepted（与 `packages/compiler`、`packages/view`、`packages/pipeline` 的实现一致）
- 对应决策：S-015、S-018、L-017、L-018

本规范定义命名视图、`include` / `exclude` 选择器与视图级分组。它们是投影层能力，不进入 Typed IR，也不改变语法版本或格式版本。

## 1. 范围

一个文档可以在 graph 块内声明任意多个视图：

```draw
graph "Platform" {
  view "All" {
    direction: down
  }

  view "Clients and services" {
    direction: right
    include: [
      { type: application },
      { type: service },
      { type: database }
    ]
    exclude: [{ trait: deprecated }]
  }
}
```

目标：

- 从模型中选择一部分并重新组织，但不修改模型。
- 让一个模型可以产出多张图。
- 投影保持确定性，并能被增量复用。
- DSL 改动尽量小：选择器是普通对象值，lexer、parser、CST 与 formatter 不需要新语法。

非目标：

- 跨文件 import、多模型或多文档身份。
- 按属性/标签选择、关系 include 选择器。
- 嵌套视图组。视图级布局约束已在 V1.5 落地，详见[布局约束规范](layout-constraints.md)。
- 把选中的视图写回文档或 `ViewState`。

## 2. 视图声明

`view "Name" { ... }` 接受：

| 选项        | 类型   | 含义                                      |
| ----------- | ------ | ----------------------------------------- |
| `direction` | string | `right` / `left` / `up` / `down` 布局意图 |
| `include`   | array  | 要投影的选择器；缺省表示全部元素          |
| `exclude`   | array  | 要移除的选择器；在 `include` 之后应用     |
| `groups`    | array  | 视图级分组；存在时替代语义包含框          |

V1.5 的 `align`、`order` 与 `pin` 属于布局约束而不是选择，详见[布局约束规范](layout-constraints.md)。

未知选项报 `W_UNSUPPORTED_VIEW_OPTION` 并忽略。非法 `direction` 同样报 `W_UNSUPPORTED_VIEW_OPTION`，回退到 `down`。

视图名在文档内必须唯一。重复名称报 `E_DUPLICATE_VIEW`，文档无效；保留第一个声明。视图可以声明在 group 块内；它仍然作用于整个模型，但选择器在声明所在的 scope 中解析。

## 3. 选择视图

调用方按名称选择视图；名称不匹配时再尝试生成的 id（`view-1`、`view-2`……）。没有提供选择器时使用第一个声明的视图；文档没有任何视图时使用内置的“全部显示”默认视图，方向为 `down`。

方向优先级：

1. 调用方显式覆盖（`present({ direction })`、Playground 控件）；
2. 选中视图的 `direction`；
3. `down`。

选中的视图无法解析是调用方错误，不是编译诊断：

- `present` 返回 `{ status: "unknown-view", selector }`；
- `PipelineSession` 返回 `viewError`，统计模式为 `no-view`；
- CLI 以非零码退出，且不写输出文件。

## 4. 选择器

选择器是恰好有一个键的对象，值必须是非空字符串。

| 选择器                  | 匹配                                     | 子树 |
| ----------------------- | ---------------------------------------- | ---- |
| `{ type: service }`     | Type 等于规范化值的元素                  | 是   |
| `{ trait: critical }`   | 带有规范化 Trait 的元素                  | 是   |
| `{ id: "backend.api" }` | 元素 id（作用域限定 alias 或显式 `id:`） | 是   |
| `{ group: backend }`    | 同样的 id 查找，按容器根书写             | 是   |

规范化遵循 TYPE-001：

- `service` → `graph:service`；
- `cloud.aws.lambda` → `cloud:aws.lambda`；
- `critical` → `graph:critical`。

`id` / `group` 在编译期解析：先查声明所在 scope，再查根 scope，最后按显式 id 直接匹配。选择器保存解析后的对象 id，因此之后的标签、Type、Trait 编辑不会使它失效；改变 id 的结构编辑本来就会让增量会话重建视图。

`group` 是“选择这棵子树根”的可读写法。它不检查 container capability，因此不产生依赖 capability 的诊断；目标不是容器时只选中该元素本身。

未知 Type / Trait 报 `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`，但仍保留规范化值，后续注册扩展类型时仍可匹配。

格式非法的选择器——不是数组、数组项不是对象、没有键或有多个键、未知键、空值、`id` / `group` 目标不存在——报 `W_VIEW_INVALID` 并丢弃。V1.5 的约束项对格式非法、未知目标、关系或容器目标、重复或矛盾条目报同一个诊断码；详见[布局约束规范](layout-constraints.md)。

## 5. 选择代数

1. `include` 缺省：从全部元素开始。
2. `include` 存在：取所有选择器命中集合的并集。`include: []` 因此表示空集。
3. 每个命中贡献被匹配元素**及其沿 `Element.parent` 的全部后代**。
4. 为每个被选中元素补上祖先组框。
5. 移除所有 `exclude` 命中及其后代。排除优先于包含。
6. 可见节点 = 被选中的非容器元素。
7. 语义组在被选中时进入投影；`memberIds` 是它被选中的直接子节点。空组可以留在 View 投影里，由 Layout 丢弃。
8. 只有两端都是可见节点、且关系本身未被排除时，边才进入投影。`include` 不会单独把边拉进来。

`exclude` 同样作用于关系：`type`、`trait`、`id` 命中会移除边；`group` 就是同样的 id 查找。这是隐藏特定边或某一类边的受支持方式。

空投影合法：渲染一张只有文档标题的空画布，而不是编译错误。

## 6. 视图级分组

只要出现 `groups`（包括 `groups: []`），该视图就用视图组替代语义包含框。模型不变，只改变这个视图的组织方式。

```draw
view "Layers" {
  direction: right
  groups: [
    { name: "Clients", members: [mobile, admin] },
    { name: "Services", members: [api, orders] },
    { name: "Storage", members: [db, cache] }
  ]
}
```

规则：

- V1 的 `groups` 是扁平数组；每项有非空 `name` 和 `members` 数组。
- 成员按选择器 id 的方式解析。节点直接加入；容器加入它当前可见的全部非容器后代；关系报 `W_VIEW_INVALID` 并忽略。
- 一个节点最多属于一个视图组，按声明顺序先到先得；后出现的重复成员报诊断后由投影忽略。
- 被视图过滤掉的节点不参与分组。
- 没有被任何组认领的可见节点留在顶层。
- 空视图组不进入投影。
- 组 id 为 `~vg:<视图名>:<组名>`，两个名称都做 URI 编码。`~` 前缀不会与源码 alias 冲突。组内节点的 `parentId` 指向该 id；这个视图不再投影语义 `parentId`。
- 重复组名报诊断；使用第一个同名组。

视图组不参与语义操作、身份、源码映射或文本投影，它们是生成的投影对象。

投影组还携带 `kind`。视图组是 `kind: "view"`，保持扁平覆盖层：框在布局之后由成员派生，可以跨层。语义包含组是 `kind: "containment"`，是复合布局作用域的唯一来源；见 [V1.6 Compound Layout 规范](compound-layout.md)。

## 7. 诊断

| Code                        | 严重性                       | 原因                                                                |
| --------------------------- | ---------------------------- | ------------------------------------------------------------------- |
| `E_DUPLICATE_VIEW`          | error                        | 两个视图同名                                                        |
| `W_VIEW_INVALID`            | Draft warning / Strict error | 选择器、分组或约束格式非法、id/成员不存在、重复成员或 pin、容器目标 |
| `W_UNKNOWN_TYPE`            | Draft warning / Strict error | 选择器 Type 未注册                                                  |
| `W_UNKNOWN_TRAIT`           | Draft warning / Strict error | 选择器 Trait 未注册                                                 |
| `W_UNSUPPORTED_VIEW_OPTION` | warning                      | 未知选项或非法 direction                                            |

Draft 模式容忍非法视图：合法部分照常投影，非法项被丢弃。Strict 模式下 warning 升级为 error，文档无效，不渲染。

## 8. 增量不变量

- 对相同文档与选项，`project(document, options)` 与 `reproject(document, options, previous)` 返回相同 View。
- 未变化的投影对象保持身份；变化的节点、组、边重建；被移除的对象计入 removed。
- 带选中视图的 `PipelineSession` 在每次编辑后都必须等于冷启动的 `present(compileResult, { view })`。
- 视图语句的修改属于该语句的语义修改，走正常增量路径重新收集视图。
- 按解析后的 id 选择，在标签、Type、Trait 编辑后仍然有效；改变 id 的编辑（alias、显式 id、包含关系）会改变拓扑并强制重新解析。
- 视图选择不引入依赖 capability 的诊断，因此 patched 会话不会累积全量编译不会产生的 warning。

## 9. 限制

- 不支持跨文件 import 或多模型；只投影 `main` 模型。
- 不支持嵌套视图组、组内顺序或视图级间距。
- 不支持按属性/标签选择，也不支持关系 include 选择器。
- 选中视图是调用方状态，不写回文档或 `ViewState`。
- 视图组是围绕扁平节点的框。成员分散在多个层时可能变宽或重叠，这与语义包含框的已知限制相同。

## 10. 实现状态

| 项目                            | 状态     |
| ------------------------------- | -------- |
| 多个命名视图与选择              | 已实现   |
| `include` / `exclude` 选择器    | 已实现   |
| 子树与向上闭包                  | 已实现   |
| 按端点或关系过滤边              | 已实现   |
| 视图级分组（扁平）              | 已实现   |
| Draft / Strict 诊断             | 已实现   |
| 增量重投影与会话                | 已实现   |
| CLI `--view` 与 Playground 选择 | 已实现   |
| 嵌套视图组、跨文件、属性谓词    | Deferred |
