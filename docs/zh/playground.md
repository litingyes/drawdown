---
layout: page
sidebar: false
aside: false
footer: false
title: Playground
---

<script setup>
import Demo from "../.vitepress/theme/components/Playground.vue";
</script>

<div class="dd-playground-page">
  <section class="dd-playground-intro">
    <h1>Playground</h1>
    <p>
      编辑一份 <code>.draw</code> 文档，看与 CLI 相同的编译器、View 投影、布局引擎和
      SVG 渲染器在浏览器里实时运行。可以从示例载入、切换选中视图或主题，再检查 IR、
      Layout、Scene 与增量会话状态。打开 <strong>稳定布局</strong>，可以在编辑之间让存活节点保持原位。
    </p>
  </section>
  <Demo />
</div>
