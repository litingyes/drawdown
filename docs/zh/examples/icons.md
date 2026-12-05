<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
</script>

# 图标与图片

图标或图片是**内容引用**，不是绘制样式。节点写 `icon: "pack:name"` 或
`image: "url"`；底框、尺寸、标签在上还是在下，由主题决定。模型里没有颜色、
坐标和形状关键字。

Mermaid 的图标能力与 drawdown 的取舍见 [RFC 0008](/zh/rfc/0008-icons)；
规范契约见 [V1.9 图标与图片资产规范](/zh/spec/icon-assets)。

## 节点可以携带图标

<ExampleCard id="icon-node" :example="data.examples['icon-node']" />

源码只写 `pack:name` 引用。示例页加载基础 `drawdown` 包；没有任何包能解析的
名字会绘制确定性的问号字形，并报告 `W_ICON_UNKNOWN`。

```draw
api: service "API" { icon: "drawdown:server" }
```

`icon: "none"` 可以抑制主题给类型设置的默认图标，让节点保留类型形状。

## 形态与标签位置

<ExampleCard id="icon-forms" :example="data.examples['icon-forms']" />

`iconForm` 选择底框形状，`iconPosition` 决定标签在上还是在下。两者都是主题
token，因此同一份模型既能渲染成无框的架构图，也能渲染成带框卡片：

| Token          | 取值                                  | 默认      |
| -------------- | ------------------------------------- | --------- |
| `icon`         | `pack:name`、`none`、`null`           | 无        |
| `iconForm`     | `none`、`square`、`circle`、`rounded` | `none`    |
| `iconPosition` | `top`、`bottom`                       | `bottom`  |
| `iconSize`     | 大于 0 的有限数                       | 48        |
| `imageWidth`   | 大于 0 的有限数                       | 80        |
| `imageHeight`  | 大于 0 的有限数                       | 80        |
| `imageFit`     | `contain`、`stretch`                  | `contain` |

## 类型变成图标

<ExampleCard
  id="icon-type-theme"
  :example="data.examples['icon-type-theme']"
/>

主题可以把每个语义类型映射到图标，因此为一种视觉语言写的模型，不必修改模型
就能渲染成云架构图：

```draw
theme "Assets" {
  types: {
    database: { icon: "drawdown:database" }
    service: { icon: "drawdown:server" }
  }
}
```

节点自己的 `icon` 优先于类型图标；图片优先于两者，并报告冲突。图标与图片
token 会参与布局，所以带这些 token 的主题不是纯 paint 主题。

## 图片是资产节点

<ExampleCard id="icon-image" :example="data.examples['icon-image']" />

`image` 接受 `https:`/`http:` URL，以及嵌入的 `data:image/png`、
`data:image/jpeg`、`data:image/gif`、`data:image/webp`。SVG data URL、
`javascript:` 等协议会被拒绝。渲染器不拉取图片，只嵌入 URL；
`--no-external-images` 让 CLI 拒绝 http(s) 引用。

## 缺失图标仍可渲染

<ExampleCard id="icon-missing" :example="data.examples['icon-missing']" />

无法解析的引用是 warning，不是坏文档。节点保留声明的图标尺寸，Scene 绘制
问号字形，warning 指出引用和元素。无效图片（虚线占位）与被清洗的图标
（`W_ICON_SIMPLIFIED`）遵循同一策略。

## 加载图标包

CLI 可以预加载任意 Iconify JSON，也可以由扩展提供图标包：

```bash
pnpm exec drawdown build cloud.draw \
  --icon-pack logos=./packs/logos.json \
  --theme icons

pnpm exec drawdown build cloud.draw \
  --extension @drawdown/plugin-icons --theme icons
```

`@drawdown/plugin-icons` 是声明式扩展包：提供 `drawdown` 基础包和可选的
`icons` 主题。它不是 core 包的依赖，也不包含 Mermaid 语法或 Mermaid 依赖。
