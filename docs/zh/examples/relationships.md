<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 关系

关系是一等对象，有自己的 id、类型、Trait 和属性。四种操作符表达语义方向，不描述线型；虚线、粗细和箭头属于主题。

## 四种操作符

| 语法      | 关系类型                   | Ends                   |
| --------- | -------------------------- | ---------------------- |
| `a -> b`  | `graph:directed-edge`      | source = a, target = b |
| `a <- b`  | `graph:directed-edge`      | source = b, target = a |
| `a <-> b` | `graph:bidirectional-edge` | source = a, target = b |
| `a -- b`  | `graph:undirected-edge`    | end = a, end = b       |

<ExampleCard id="rel-operators" :example="data.examples['rel-operators']" />

渲染器从布局边读取 `directed` 与 `bidirectional`。无向边没有箭头；双向边两端都有。改标签不会改变方向。

## 链式关系

```draw
a -> b <- c -> d
```

链按文本顺序解析。第一段是 `a -> b`；第二段因为 `<-` 交换端点，是 `c -> b`；第三段是 `c -> d`。链只是紧凑地声明多条边，不是新的关系种类。

<ExampleCard id="rel-chain" :example="data.examples['rel-chain']" />

链不能带标签（`E_CHAIN_LABEL`），也不能带 Trait。某一段需要标签或 Trait 时，把它写成独立的边声明。

## 命名关系

```draw
read = api -> db: "read" with critical {
  latency: 20
}
```

`=` 前的别名给关系稳定身份。这对 AI 编辑和文本投影很重要：命名边可以单独更新，不必重写邻居。`:` 后是显示标签；Trait 与属性块和节点一样是语义数据。

<ExampleCard id="rel-named" :example="data.examples['rel-named']" />

V1 里边上的 Trait 不改变线型。内置主题只用 `directed` / `bidirectional` 决定箭头，用 edge style 决定绘制；把边 Trait 映射到视觉是后续主题的工作。

## 端点与作用域

端点是限定名。单名先看当前作用域，再沿父作用域向上找；点路径先看根作用域，再看当前作用域。未声明的单名会创建隐式节点；未声明的点路径保持未解析，在 Draft 下是警告。

View 只在两端都解析为节点时投影一条边。边指向组在模型里合法，但不会出现在投影里；如果视觉上需要连接，请连到组成员。

## 可以试什么

在 [Playground 的关系示例](/zh/playground?example=rel-operators)里：

1. 把一条边的 `->` 换成 `<-`。箭头移到另一端。
2. 把 `a -> b` 改成 `a <-> b`。两端都有箭头，几何不变。
3. 给链上的某段加 `: "label"`。编译器会报 `E_CHAIN_LABEL`；把它改成独立边。
4. 给边起名并加属性。模型变了，图通常不变。
