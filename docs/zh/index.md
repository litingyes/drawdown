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

## 当前状态

**v0.1 · 实验性。** 语言、IR、编译器与 SVG 纵切已经可运行，结构文本投影已可用，增量 session 已覆盖解析、编译、View 投影、布局与 Scene 渲染；稳定布局与交互运行时仍在设计中，详见[路线图](/zh/roadmap)。

## 从这里开始

- 想先跑起来：[快速开始](/zh/guide/getting-started)
- 想理解设计：[RFC 0001 · 基础与架构](/zh/rfc/0001-foundations)
- 想查语法与数据结构：[V1 语法规范](/zh/spec/grammar)、[V1.1 语法树规范](/zh/spec/syntax-tree)、[V1.1 文本投影规范](/zh/spec/text-projection)、[V1.1 增量规范](/zh/spec/incremental)、[V1.1 依赖图规范](/zh/spec/dependency-graph)、[V1.1 增量视图投影与布局规范](/zh/spec/incremental-view-layout)、[V1.1 增量场景渲染规范](/zh/spec/incremental-rendering)、[V1 IR 规范](/zh/spec/ir)
- 想了解文档全貌：[文档导读](/zh/guide/)
