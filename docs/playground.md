---
layout: page
sidebar: false
aside: false
footer: false
title: Playground
---

<script setup>
import Demo from "./.vitepress/theme/components/Playground.vue";
</script>

<div class="dd-playground-page">
  <section class="dd-playground-intro">
    <h1>Playground</h1>
    <p>
      Edit a <code>.draw</code> document and watch the same compiler, View
      projection, layout engine and SVG renderer used by the CLI run in your
      browser. Open an example from the presets, switch the selected view or
      theme, then inspect the IR, Layout, Scene and incremental session state. Turn on
      <strong>Stable layout</strong> to keep surviving nodes in place between edits.
    </p>
  </section>
  <Demo />
</div>
