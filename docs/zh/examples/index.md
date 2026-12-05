<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 示例

读一份文档，再看引擎把它变成了什么，是理解 Drawdown 最快的方式。这一节是文档的「可执行部分」：下面的示例都由与 CLI 相同的包编译，渲染出的 SVG 在文档构建期生成。

<ExampleGallery :data="data" />

## 怎么使用这一节

- **每层读一篇。** 模型、关系、视图与布局、主题与渲染、编译器诊断、语义操作、增量会话、工具链各有一页。
- **在 Playground 中打开。** 每张卡片都链接到 `/zh/playground?example=<id>`，可以改源码，检查 IR、Layout 与 Scene。
- **复制源码。** 卡片里的源码就是生成这张图的原始文档；`drawdown build` 可以直接使用。
- **错误示例是有意的。** 编译器页包含必须失败的文档，页面会标明预期诊断码。

## 功能地图

| 层       | 能力                                       | 示例                                  |
| -------- | ------------------------------------------ | ------------------------------------- |
| 模型     | 内置类型与标签                             | [模型](/zh/examples/model)            |
| 模型     | 组、嵌套与作用域                           | [模型](/zh/examples/model)            |
| 模型     | 属性、Trait、Annotation 与显式 id          | [模型](/zh/examples/model)            |
| 关系     | `->`、`<-`、`<->`、`--`                    | [关系](/zh/examples/relationships)    |
| 关系     | 链式关系与命名关系                         | [关系](/zh/examples/relationships)    |
| 视图布局 | 投影与方向                                 | [视图与布局](/zh/examples/views)      |
| 视图布局 | 布局约束：align、order 与 pin              | [视图与布局](/zh/examples/views)      |
| 视图布局 | 容器作为布局块与确定性布局                 | [视图与布局](/zh/examples/views)      |
| 视图布局 | 嵌套容器与按作用域生效的约束               | [视图与布局](/zh/examples/views)      |
| 主题     | 类型到形状的映射、Trait 强调               | [主题与渲染](/zh/examples/themes)     |
| 主题     | 声明主题、继承与选择                       | [主题与渲染](/zh/examples/themes)     |
| 主题     | 几何 token：字号、间距、节点尺寸           | [主题与渲染](/zh/examples/themes)     |
| 图标     | 节点 icon/image、形态、类型图标与缺失回退  | [图标与图片](/zh/examples/icons)      |
| 渲染     | Scene Graph、SVG 与可访问性属性            | [主题与渲染](/zh/examples/themes)     |
| 编译器   | valid / invalid / incomplete、Draft/Strict | [编译器与诊断](/zh/examples/compiler) |
| 编译器   | 错误恢复、Typed IR 与源位置映射            | [编译器与诊断](/zh/examples/compiler) |
| 编译器   | 类型化属性与 Draft/Strict 校验             | [编译器与诊断](/zh/examples/compiler) |
| 语义操作 | 语义操作与局部文本投影                     | [语义操作](/zh/examples/operations)   |
| 增量     | 解析、编译、呈现与 Scene Patch             | [增量会话](/zh/examples/incremental)  |
| 工具链   | CLI、格式化、无损 CST 与 manifest          | [工具链](/zh/examples/tooling)        |

## 还没有的东西

示例只展示已经实现的行为。Canvas/HTML 后端、视图级主题、跨文件导入和领域模型仍在[路线图](/zh/roadmap)上。这里不会用截图假装它们已经存在。

## 自己试

[Playground](/zh/playground) 在浏览器里运行编译器：改源码、切换视图、方向或主题，切换 Draft/Strict，并检查 IR、Layout、Scene 与增量会话状态。

```bash
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg
```

仓库里的两份参考文档
[order-system.draw](https://github.com/litingyes/drawdown/blob/release/examples/order-system.draw)
与
[architecture.draw](https://github.com/litingyes/drawdown/blob/release/examples/architecture.draw)
也作为图库示例收录。
