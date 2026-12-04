<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 编译器与诊断

编译器把文本变成 Typed IR，结果有三种状态。状态不是布尔值：`incomplete` 与 `invalid` 不同，这个区别对编辑器和 Agent 可见。

| 状态         | 含义                               | 可渲染 |
| ------------ | ---------------------------------- | ------ |
| `valid`      | 解析、解析引用、校验都通过         | 是     |
| `invalid`    | 有错误；保留 Draft 供诊断          | 否     |
| `incomplete` | Draft 里有未解析引用（Draft 模式） | 否     |

只有 `valid` 文档会产出 View、Layout 和 Scene。`invalid` 或 `incomplete` 会清掉上一次呈现；Playground 不会显示旧图。

## 有效文档与它的 IR

<ExampleCard id="compile-valid" :example="data.examples['compile-valid']" />

<IrPanel
  id="compile-valid"
  :example="data.examples['compile-valid']"
/>

IR 是稳定的对象模型：元素、关系、end、Trait、属性与 Annotation。源位置映射负责反方向：从对象 id 回到声明它的语句，从每个端点回到它解析到的对象。文本投影靠这张映射只重写变化的语句。

## 错误恢复保留 Draft

解析错误不会丢掉整个文件。解析器在语句边界同步，保留已经理解的内容；文档是 invalid，但 Draft 仍可检查。

<ExampleCard id="compile-recover" :example="data.examples['compile-recover']" />

<IrPanel
  id="compile-recover"
  :example="data.examples['compile-recover']"
  default-tab="draft"
/>

两条 `E_UNCLOSED_BLOCK` 指向未闭合的块。Draft 里仍然有组和 service。格式化器会拒绝格式化这份文档；编辑器仍然可以显示树和诊断。

## Draft 可以不完整

未解析的点引用不会被猜测。Draft 模式保留未解析引用并给警告；文档是 incomplete，不是 valid。Strict 模式把同一情况升级为错误。

<DraftStrictDemo
  id="compile-incomplete"
  :example="data.examples['compile-incomplete']"
/>

这正是 AI 编辑需要的区分：不完整的文档仍有可用的结构骨架，但不能把它当成引用真的存在来渲染。

## 未知类型：警告还是错误

未知类型与 Trait 在 Draft 下是警告。文档仍然 valid，并用 fallback 样式渲染；这在词汇表还没补全时很有用。Strict 会把它们变成错误。

<DraftStrictDemo
  id="compile-unknown"
  :example="data.examples['compile-unknown']"
/>

严重级别变化时，诊断码仍然稳定：两种模式都是 `W_UNKNOWN_TYPE` 与 `W_UNKNOWN_TRAIT`；Strict 提高的是 severity，不是发明新码。编辑器和 Agent 应匹配码，而不是消息文本。

## 类型化属性

词汇表中的 Type 或 Trait 可以声明属性 Schema。Schema 不写在文档里，而是编译器所用 registry 的一部分。内置 graph 词汇表在 `graph:node` 上声明了 `tags`，并给 `service` 增加了 `runtime`、`memory` 与 `replicas`；其他属性仍然允许，因此 Schema 是约束而不是封闭清单。

<DraftStrictDemo
  id="compile-properties"
  :example="data.examples['compile-properties']"
/>

Draft 对每条被违反的约束报一个 `W_PROPERTY_INVALID`，并保持文档 `valid`，所以编辑值的过程中图仍然渲染。Strict 把同样的码升级为 error，文档变成 invalid。每条诊断都会指出声明约束的 Schema，例如 ``declared by type `graph:service` ``。

`id` 是保留属性，永远不按数据处理。词汇表可以用 `additionalProperties: false` 封闭根记录；此时未知属性是 `W_PROPERTY_UNKNOWN`，缺少 `required` 属性是 `W_PROPERTY_REQUIRED`。支持的子集与组合规则见[属性 Schema 规范](/zh/spec/property-schema)。

## 能解析，但暂不生效

有些声明被语法接受，但在 V1 没有效果：

<ExampleCard id="compile-warnings" :example="data.examples['compile-warnings']" />

- `import "..."` 会被解析并报 `W_IMPORT_UNSUPPORTED`；导入不会被解析。
- 未知的 `view` 选项是 `W_UNSUPPORTED_VIEW_OPTION`。
- 非法的视图选择器或分组是 `W_VIEW_INVALID`；Draft 保留合法部分，Strict 将警告升级为错误。

警告不会让文档失效。它们是兼容性表面的一部分：后续版本可以实现行为，而不破坏语法。

## 主题诊断

主题会生效，但主题值仍然像其他类型化数据一样校验。非法字段会被报告并忽略，主题其余部分继续生效。

<DraftStrictDemo
  id="compile-theme-invalid"
  :example="data.examples['compile-theme-invalid']"
/>

主题几何只有一种写法：`geometry` 对象。顶层 `fontSize` 会被明确拒绝，非法或未知的几何 token 同样会报告，Draft/Strict 规则一致。不支持的 shape、负的宽度、越界的透明度也照旧拒绝。未知 Type / Trait 键复用 `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`。重名与内置保留名是错误，整个文档不会渲染：

<ExampleCard
  id="compile-theme-duplicate"
  :example="data.examples['compile-theme-duplicate']"
/>

## 布局约束诊断

约束项和选择器一样会被校验。非法的 `align` 组、不存在或指向关系的目标、自环 `order`、未知的 `pin` 边都报 `W_VIEW_INVALID`：Draft 丢弃该项并继续渲染，Strict 拒绝文档。

<DraftStrictDemo
  id="compile-constraints-invalid"
  :example="data.examples['compile-constraints-invalid']"
/>

## 可以试什么

在 [编译器示例](/zh/playground?example=compile-valid)里：

1. 删掉一个右花括号。状态变成 invalid，图清空。
2. 把 `service` 改成 `servce`。Draft 仍带警告渲染；打开 Strict 就变成 invalid。
3. 打开 IR tab，在 Document 里找到命名边的 id（`read`）。
4. 加一个未解析的点引用。Draft 下状态变成 incomplete。
5. 把 `memory` 改成字符串并打开 Strict。Draft 保留图并报 `W_PROPERTY_INVALID`；Strict 拒绝该文档。
6. 把主题的 `background` 改成数字并打开 Strict。Draft 保留主题其余部分并警告；Strict 拒绝该文档。
7. 写 `geometry: { nodeHeight: 0 }` 并打开 Strict。Draft 丢弃该字段并保留其余部分；Strict 拒绝该文档。
