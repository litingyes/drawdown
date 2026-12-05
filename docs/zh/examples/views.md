<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 视图与布局

View 回答「从模型里选什么、怎么组织」，它本身没有 SVG，也没有坐标。布局是另一层投影，把 View 变成节点矩形、组框和边的折线。

没有选择器时，View 仍是「全部显示」：每个元素变成一个节点或一个组，节点之间的关系变成边。V1.2 增加命名视图、`include` / `exclude` 选择器与视图级分组，因此同一个模型可以产出多张图。

## 方向是布局意图

方向属于布局，不属于关系语法。`view` 块可以设置它，调用方可以覆盖它；Playground 可以比较四个值。

<DirectionGallery id="view-direction" :example="data.examples['view-direction']" />

源码里有：

```draw
view "Wide" {
  direction: right
}
```

`right` 和 `down` 不是两张不同的图，而是同一个 View 的两种布局意图。节点顺序、关系和标签完全一样；确定性的分层引擎沿选定轴排列层，再在层间路由边。

在 [Playground 的方向示例](/zh/playground?example=view-direction)里切换 Direction 控件，可以交互地看到同样效果。

## 选择视图

一个文档可以声明多个视图。`include` / `exclude` 接收单键选择器对象；命中会包含元素及其子树，排除优先。只有两端仍然可见时，边才保留。

<ExampleCard id="view-select" :example="data.examples['view-select']" />

源码声明了 `All` 与 `Clients and services` 两个视图。前者是默认视图；后者包含 application、service 与 database，排除 `deprecated` Trait，因此 `Legacy` 节点和它的边一起消失，`Event Bus` 队列则根本没有被 include。

同样的能力可以从 CLI 使用：

```bash
pnpm exec drawdown build platform.draw --view "Clients and services"
```

不指定视图时使用第一个声明的视图；没有任何视图时使用默认的「全部显示」投影。

## 视图级分组

带 `groups` 的视图不再画语义包含框，而由扁平的视图组组织可见节点；模型不变。没有 `groups` 时语义包含仍是默认方式，下一节会展示它如何派生。

<ExampleCard id="view-layer-groups" :example="data.examples['view-layer-groups']" />

每个组有 `name` 与 `members`。成员可以是节点或容器；容器贡献它当前可见的后代。一个节点属于第一个认领它的组，没有被任何组认领的节点留在顶层。

## 布局约束

视图还可以用 V1.5 的约束引导布局：`align` 把节点并到同一层，`order` 固定层内顺序，`pin` 把节点贴到层的交叉轴边缘。在 `right` 视图里一层就是一列，所以 `align` 会让节点共享一列。

<ExampleCard id="view-align" :example="data.examples['view-align']" />

不加约束时，`metrics` 会自己在第 0 层起一条链。`align` 让组落在成员里最靠后的那一层，于是 `metrics` 与 `gateway` 共享中间列，`client` 仍在它们之前，`store` 在两者之后。

<ExampleCard id="view-order-pin" :example="data.examples['view-order-pin']" />

`order` 按声明顺序逐对应用，因此 `audit` 移到 `validate` 之前。`pin` 最后运行：虽然 `enrich` 声明得更早，它仍被钉到本层末尾。优先级是 `pin` > `order` > barycenter > 声明顺序。

约束属于视图而不是模型：它们在编译期解析，按视图可见节点过滤，永不进入 IR。没有约束的文档保持 V1.5 的布局；容器内部的布局规则由 [V1.6 Compound Layout 规范](/zh/spec/compound-layout)定义。

## 容器是布局块

语义容器是一个布局作用域：

1. 先在容器内部排它的直接子节点。
2. 再给内部加上标题带与内边距，容器变成一个块。
3. 把这个块和同级的其他块、节点一起放进父级。
4. 嵌套容器递归重复。

因此容器在父级里是一个整体。同级容器之间由正常的层间距与节点间距分隔，不会重叠；一个容器里的节点也不会再出现在另一个容器的框里。

<ExampleCard id="view-groups" :example="data.examples['view-groups']" />

嵌套也遵循同一条规则：`platform` 排 `edge` 与 `core`，`edge` 排 `gateway`，`core` 排 `api` 与 `db`。

<ExampleCard id="view-compound" :example="data.examples['view-compound']" />

两个后果值得记住：

- 空容器没有内部，不会渲染；如果一个容器的成员全是空容器，它也会消失。
- 指向容器的边不会进入投影，因为容器不是布局节点；请连到容器成员。

视图级分组不同：它们仍是扁平覆盖层。带 `groups` 的视图不再使用语义包含，因此这些组框仍会围绕成员向外扩，也可能横跨多个层。

## 确定性

相同的源码、registry 和布局选项会产出相同的 View、Layout 与 SVG。没有随机数、没有时间相关排序、没有依赖 locale 的数字格式；数字统一保留两位小数。

确定性让黄金 SVG 测试有意义：参考文档的两次渲染必须逐字节相同。浏览器 Playground 走同一条代码路径，所以相同输入与选项下 SVG 与 CLI 一致。

## 限制

`layout` 与 `spacing` 仍是设计想法而不是 DSL：引擎固定为 `layered`，间距是主题几何 token。视图约束是层级的，只在一个布局作用域内生效；跨容器的约束会被忽略，跨层的行对齐、硬约束与布局诊断都推迟了。视图组仍是扁平的：嵌套组、组内顺序、按属性/标签选择都还未实现。边的路由发生在放置之后，仍可能在节点矩形之间穿过容器框。跨文件导入仍在[路线图](/zh/roadmap)上。编辑后的稳定重排没有承诺：几何输入变化时，会话会重算完整布局。

## 可以试什么

在 [Playground 的容器示例](/zh/playground?example=view-groups)里：

1. 切换方向。每个容器各自镜像内部，外层块沿新的流向轴排列。
2. 往 `data` 里加一个节点。这个块扩大，其他容器跟着移动。
3. 删掉一个组的全部成员。组从 Layout 中消失。
4. 只改一个标签，对比 Layout tab：几何会变；只改属性则不会。
5. 打开[嵌套容器示例](/zh/playground?example=view-compound)，在 `core` 里加一个节点。只有 `core` 块和它的父级改变大小。
6. 先不带 `view` 参数打开 `view-select` 示例，再带 `view` 参数打开。节点集合变化，源码不变。
