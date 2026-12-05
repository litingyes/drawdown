---
layout: home

hero:
  name: Drawdown
  text: 表达想法，画出结构
  tagline: 面向人类与 AI 的语义化图形描述语言。文本只是入口，Typed IR 才是核心资产。
  actions:
    - theme: brand
      text: 快速开始
      link: /zh/guide/getting-started
    - theme: alt
      text: Playground
      link: /zh/playground
    - theme: alt
      text: 设计文档
      link: /zh/rfc/0001-foundations

features:
  - icon: 🧱
    title: 五层架构
    details: 模型、视图、布局、主题、渲染彼此解耦。换主题不改结构，换布局不改关系。
  - icon: 🧠
    title: 语义优先
    details: 描述有什么、彼此什么关系，而不是坐标、颜色与形状。布局与视觉交给引擎。
  - icon: 🎯
    title: 确定性
    details: 同样的源码与注册表产出同样的 IR 与布局，便于 golden 测试与可复现的自动化。
  - icon: 🤖
    title: AI-native
    details: 稳定的对象身份与语义操作协议，让 AI 局部修改结构，而不是整段重写文本。
---

## 先看效果

每个已落地功能都有可编译的示例；Playground 在浏览器里运行同一个编译器、投影器、布局引擎和 SVG 渲染器。

- [浏览示例](/zh/examples/)：模型、关系、视图与布局、主题与渲染、编译器诊断、语义操作、增量会话与工具链。
- [打开 Playground](/zh/playground)：改文档、看 IR/Layout/Scene，观察增量会话模式的变化。
- 想从一个具体起点读起：[模型页](/zh/examples/model)。

## 当前状态

**v0.1 · 实验性。** 语言、IR、编译器与 SVG 纵切已经可运行，结构文本投影已可用，词汇表属性 Schema 可以校验类型化数据，命名视图可以选择并重组模型，声明主题可以控制绘制，也可以用几何 token 控制字号、间距与节点尺寸，增量 session 已覆盖解析、编译、View 投影、布局与 Scene 渲染，语义容器也已作为布局块参与布局，嵌套容器不再重叠；可选的稳定布局让存活块在编辑之间保持原来的层与顺序；声明式扩展清单可以添加 vocabulary 与 theme，而不修改编译器；交互运行时仍在设计中，详见[路线图](/zh/roadmap)。

## 从这里开始

- 想先跑起来：[快速开始](/zh/guide/getting-started)
- 想先看效果：[示例](/zh/examples/) 与 [Playground](/zh/playground)
- 想理解设计：[RFC 0001 · 基础与架构](/zh/rfc/0001-foundations)
- 想查语法与数据结构：[V1 语法规范](/zh/spec/grammar)、[V1.1 语法树规范](/zh/spec/syntax-tree)、[V1.1 文本投影规范](/zh/spec/text-projection)、[V1.1 增量规范](/zh/spec/incremental)、[V1.1 依赖图规范](/zh/spec/dependency-graph)、[V1.1 增量视图投影与布局规范](/zh/spec/incremental-view-layout)、[V1.1 增量场景渲染规范](/zh/spec/incremental-rendering)、[V1.1 属性 Schema 规范](/zh/spec/property-schema)、[V1.2 视图选择规范](/zh/spec/view-selection)、[V1.4 主题 DSL 规范](/zh/spec/theme-dsl)、[V1.5 布局约束规范](/zh/spec/layout-constraints)、[V1.6 Compound Layout 规范](/zh/spec/compound-layout)、[V1.7 稳定布局规范](/zh/spec/stable-layout)、[V1.8 声明式扩展清单规范](/zh/spec/extension-manifest)、[V1.9 图标与图片资产规范](/zh/spec/icon-assets)、[V1 IR 规范](/zh/spec/ir)
- 想了解文档全貌：[文档导读](/zh/guide/)
