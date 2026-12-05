---
layout: home

hero:
  name: Drawdown
  text: Express ideas. Draw structures.
  tagline: A semantic diagram language for humans and AI. Text is only the entry point; the Typed IR is the core asset.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Playground
      link: /playground
    - theme: alt
      text: Design documents
      link: /rfc/0001-foundations

features:
  - icon: 🧱
    title: Five-layer architecture
    details: Model, View, Layout, Theme and Renderer are decoupled from one another. Changing the Theme does not change structure; changing the Layout does not change Relationships.
  - icon: 🧠
    title: Semantics first
    details: Describe what exists and how it relates, not coordinates, colors and shapes. Layout and visuals are left to the engine.
  - icon: 🎯
    title: Determinism
    details: The same source and registry produce the same IR and Layout, which makes golden tests and reproducible automation possible.
  - icon: 🤖
    title: AI-native
    details: Stable object identities and a Semantic Operation protocol let AI modify structure locally instead of rewriting whole blocks of text.
---

## See it in action

Every landed feature has a compiled example, and the Playground runs the same
compiler, projector, layout engine and SVG renderer in your browser.

- [Browse the examples](/examples/): model, relationships, view and layout,
  theme and rendering, compiler diagnostics, operations, incremental sessions
  and tooling.
- [Open the Playground](/playground): edit a document, inspect the IR, Layout
  and Scene, and watch the incremental session modes change.
- [Read the model page](/examples/model) if you want one concrete starting
  point.

## Current status

**v0.1 · Experimental.** The language, IR, compiler and the SVG vertical slice already run; structural text projection is available, vocabulary property schemas validate typed data, named views can select and regroup a model, declared themes control paint and opt into geometry tokens for font size, spacing and node sizing, and incremental sessions cover parsing, compilation, View projection, layout and Scene rendering; semantic containers lay out as compound blocks, so nested containers no longer overlap, an opt-in stable layout keeps surviving blocks in their layer and order between edits, and declarative extension manifests add vocabularies and themes without changing the compiler. The interactive runtime is still in design. See the [roadmap](/roadmap) for details.

## Start here

- Want to run something first: [Get started](/guide/getting-started)
- Want to see it working: [Examples](/examples/) and [Playground](/playground)
- Want to understand the design: [RFC 0001 · Foundations and architecture](/rfc/0001-foundations)
- Want syntax and data structures: [V1 grammar spec](/spec/grammar), [V1.1 syntax tree spec](/spec/syntax-tree), [V1.1 text projection spec](/spec/text-projection), [V1.1 incremental spec](/spec/incremental), [V1.1 dependency graph spec](/spec/dependency-graph), [V1.1 incremental view and layout spec](/spec/incremental-view-layout), [V1.1 incremental scene rendering spec](/spec/incremental-rendering), [V1.1 property schema spec](/spec/property-schema), [V1.2 view selection spec](/spec/view-selection), [V1.4 theme DSL spec](/spec/theme-dsl), [V1.5 layout constraints spec](/spec/layout-constraints), [V1.6 compound layout spec](/spec/compound-layout), [V1.7 stable layout spec](/spec/stable-layout), [V1.8 declarative extension manifest spec](/spec/extension-manifest), [V1.9 icon and image asset spec](/spec/icon-assets), [V1 IR spec](/spec/ir)
- Want the full picture of the docs: [Documentation guide](/guide/)
