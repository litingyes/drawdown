<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 模型

模型回答「有什么、彼此如何关联」。一份 `.draw` 文档在 graph 里声明元素；编译器把名字解析成 Typed IR，后面的每一层都是这份 IR 的投影。

## 节点与类型

```draw
customer: person "Customer"
```

一个元素有别名（`customer`）、可选类型（`person`）、标签（`"Customer"`）、可选 Trait 和可选属性。别名是局部名字，标签是给人看的文字；省略标签时用别名。

<ExampleCard id="model-types" :example="data.examples['model-types']" />

<ExampleCard id="model-types-data" :example="data.examples['model-types-data']" />

内置词汇表有八种节点类型。类型是语义，不是形状：主题负责把类型映射成形状与绘制。所以同一份源码换一个主题可以长得不同，而模型不变。

| 类型          | 默认主题中的形状 | 典型含义           |
| ------------- | ---------------- | ------------------ |
| `node`        | 圆角矩形         | 通用元素           |
| `person`      | 人形             | 人类角色           |
| `application` | 圆角矩形         | 面向用户的应用     |
| `service`     | 圆角矩形         | 后端服务           |
| `database`    | 圆柱             | 数据存储           |
| `queue`       | 队列             | 消息队列或流       |
| `external`    | 虚线矩形         | 第三方或范围外系统 |
| `note`        | 便签             | 作为节点显示的备注 |

类型可以省略（`customer: "Customer"`），默认是 `node`。未知类型在 Draft 下是警告，在 Strict 下是错误；见[编译器与诊断](/zh/examples/compiler)。

## 组就是作用域

组既是容器，也是父作用域里的一个元素。子元素声明在组块内，组框由成员派生。

<ExampleCard id="model-groups" :example="data.examples['model-groups']" />

名字解析有两条规则：

- 单名引用先看当前作用域，再沿父作用域向上找。
- 点路径先看根作用域，再看当前作用域。`platform.core.orders` 是从根限定的路径；兄弟作用域里的 `core.orders` 不能这样写。

别名在各自作用域内唯一。同一个别名可以出现在不同组里；限定 id 会把它们区分开。同一作用域里重复声明是 `E_DUPLICATE_SYMBOL`。

包含关系同时也是一个布局作用域：容器先在内部排好，再作为整体参与父级布局，因此同级容器不会重叠。见 [V1.6 Compound Layout 规范](/zh/spec/compound-layout)与[视图与布局](/zh/examples/views)。

## 属性、Trait 与 Annotation

元素携带不影响几何的语义数据：

<ExampleCard id="model-data" :example="data.examples['model-data']" />

- **属性**是类 JSON 值：字符串、数字、布尔、`null`、数组和对象。`direction: right` 这种裸词会变成字符串。词汇表可以为属性声明 Schema：违反 Schema 的值在 Draft 是警告，在 Strict 是错误。
- **Trait** 是用 `with` 写的语义标签。`critical`、`deprecated`、`externally-visible` 有内置主题强调；Trait 不增加几何。
- **Annotation** 写成元数据子句（`@owner("platform")`、`@note("...")`），编译成指向声明元素的 `core:annotation` 对象。
- **`id`** 是保留属性。它必须是字符串，会被提取为对象身份，不留在普通属性里。

编译器把属性存在元素上，但 View 投影和布局不读取它们。改 `memory` 或 `runtime` 不会移动节点；改标签或拓扑才会。校验是语义层的，不涉及几何：`memory: "lots"` 在 Draft 下警告，在 Strict 下失败；除非词汇表封闭根记录，未知属性仍然允许。

## 隐式节点

边引用未声明的单名别名时，编译器在当前作用域创建一个隐式节点。后续声明会补全同一个节点，而不是再建一个。

<ExampleCard id="model-implicit" :example="data.examples['model-implicit']" />

隐式创建只限单名。未声明的点路径不会被猜测：Draft 保留未解析引用并报 `W_UNRESOLVED_REFERENCE`，Strict 报 `E_UNRESOLVED_REFERENCE`。这个差异是[编译器页](/zh/examples/compiler)的主题。

## 可以试什么

在 [Playground 的模型示例](/zh/playground?example=model-groups)里：

1. 改组名。只有组标签和组框文字变化。
2. 在 `core` 里加一个节点。组框会扩大，但语义关系不变。
3. 删掉一个组里的最后一个子节点。空组不会渲染。
4. 改一个属性值。图应保持逐字节相同。
5. 把 `memory` 改成字符串。Draft 保留图并给出警告；切到 Strict 后文档变成 invalid。
