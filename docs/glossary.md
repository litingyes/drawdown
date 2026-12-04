# Glossary

| Chinese        | English                    | Definition                                                                                                                                              |
| -------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 模型           | Model                      | The semantic layer that describes facts: elements, relationships, types, properties. No coordinates or visuals.                                         |
| 视图           | View                       | A projection that selects and organizes content from the Model.                                                                                         |
| 布局           | Layout                     | Turns a View into geometry: positions, sizes, paths, constraints.                                                                                       |
| 主题           | Theme                      | The mapping from semantics to visuals: tokens, type styles, shapes, components.                                                                         |
| 主题 DSL       | Theme DSL                  | A declarative `theme` block that overlays paint and opt-in geometry tokens on a built-in or declared base; V1.4 resolves layout geometry before layout. |
| 声明主题       | Declared Theme             | A named `theme` block in the document; a partial overlay, and the first declaration is the default.                                                     |
| 主题选择       | Theme Selection            | The caller-side choice of a Theme object, declared name or built-in name; an unknown selector is a caller error.                                        |
| 渲染器         | Renderer                   | A backend that outputs the Scene Graph as SVG / Canvas / HTML.                                                                                          |
| 元素           | Element                    | A model object with identity. Nodes, groups and relationships are all elements or first-class objects.                                                  |
| 关系           | Relationship               | A first-class object with an ID, a Type, Properties and an ordered list of ends.                                                                        |
| 端点           | RelationshipEnd            | A participating end of a Relationship: `{ role, ref }`.                                                                                                 |
| 角色           | Role                       | The semantic name of an end within a Relationship, such as `source` / `target` / `end`.                                                                 |
| 包含           | Containment                | A parent-child relation in the semantics: a child Element has at most one parent, and cycles are not allowed.                                           |
| 视觉分组       | Visual Grouping            | A presentational grouping at the View level that does not change the Model.                                                                             |
| 视图选择       | View Selection             | Choosing a named View and the elements it projects; a caller-side rendering input, not model data.                                                      |
| 选择器         | Selector                   | A single-key object (`type` / `trait` / `id` / `group`) that selects an element and its subtree in a View.                                              |
| 视图组         | View Group                 | A flat View-level group that replaces semantic containment for one View without changing the Model.                                                     |
| 身份           | ID                         | An opaque, stable identifier. The basis of identity in the IR.                                                                                          |
| 别名           | Alias                      | A symbol in the source used for textual references; it can be renamed.                                                                                  |
| 名称           | Name / Label               | Display text. It can be changed freely and carries no identity.                                                                                         |
| 类型           | Type                       | What an object is, in the canonical form `prefix:name`.                                                                                                 |
| Trait          | Trait                      | Extra semantic capability or classification, independent of Type and Property.                                                                          |
| 属性           | Property                   | Typed structured data.                                                                                                                                  |
| 属性 Schema    | Property Schema            | The JSON Schema subset a vocabulary Type or Trait declares for property values; the compiler validates it.                                              |
| 注解           | Annotation                 | A note attached to one or more Elements; it is not rendered as a node.                                                                                  |
| 草稿           | Draft                      | An intermediate Model that permits unresolved references.                                                                                               |
| 严格模式       | Strict Mode                | A compilation mode in which unresolved references, unknown types and the like are escalated to errors.                                                  |
| 类型化中间表示 | Typed IR                   | The compiled semantic data structure, and the core asset of the system.                                                                                 |
| 无损 CST       | Lossless CST               | A syntax tree that preserves all source text, comments and whitespace. Implemented in V1.1.                                                             |
| 文本投影       | Text Projection            | Turning a semantic operation result back into local `.draw` edits and verifying it by recompiling.                                                      |
| 增量解析       | Incremental Parsing        | Re-parsing only the syntax window affected by an edit and reusing the unchanged statements.                                                             |
| 增量编译       | Incremental Compilation    | Reusing or patching the previous semantic result so an edit equals a full compile without always running it.                                            |
| 语义依赖图     | Semantic Dependency Graph  | A session-only record of each edge/chain site, its lookup probes, resolutions and implicit creations.                                                   |
| 脏区装配       | Dirty-Region Assembly      | Rebuilding the draft while re-resolving only sites whose dependency inputs changed.                                                                     |
| 查找探针       | Lookup Probe               | One ordered step of a name lookup: a scope/name symbol check or a child-scope check.                                                                    |
| 复用计划       | Reuse Plan                 | The clean sites whose previous endpoint resolutions can be injected into the normal resolver.                                                           |
| 稳定单元身份   | Stable Unit Identity       | A session-local unit id kept across edits by mapping statement spans through the change.                                                                |
| 装配模式       | Assembled Mode             | The `assembled` session mode: structural edits with reused resolutions and a full-resolve fallback.                                                     |
| 语法窗口       | Syntax Window              | The contiguous run of top-level statements re-parsed for one text change.                                                                               |
| 拓扑键         | Topology Key               | A fingerprint of stable identity and structure; it decides whether semantic results can be patched in place.                                            |
| 源码映射       | Source Map                 | Compiler output that maps an object id to its declaring statement, scope, alias and chain/anonymous position.                                           |
| 文本编辑       | Text Edit                  | A non-overlapping `{ start, end, newText }` replacement against the original text.                                                                      |
| 隐式元素回收   | Implicit GC                | Removing implicit elements that no longer have any reference, because text cannot declare them.                                                         |
| 匿名 ID 稳定化 | Anonymous ID Stabilization | Materializing explicit ids on later anonymous relationships so a removal does not renumber them.                                                        |
| 语义操作       | Semantic Operation         | A structured modification instruction against the IR; the only change entry point for AI and the canvas.                                                |
| 修订           | Revision                   | A hash of the document content, used for concurrency control and caching.                                                                               |
| 能力           | Capability                 | A semantic behavior a Type can perform: container / connectable / labelable and so on.                                                                  |
| 形状           | Shape                      | A geometry primitive used for rendering.                                                                                                                |
| 组件           | Component                  | A visual component with slots and semantics, composed of Shapes.                                                                                        |
| 场景图         | Scene Graph                | A visual intermediate representation that is independent of the rendering backend.                                                                      |
| 视图状态       | ViewState                  | Interaction state such as layout overrides; independent of the document and the IR.                                                                     |
| 能力清单       | Capability Manifest        | A machine-readable manifest of the language / types / shapes, for AI discovery.                                                                         |
| 增量投影       | Incremental Projection     | Reusing unchanged projected View items and rebuilding only the changed ones.                                                                            |
| 几何键         | Geometry Key               | A fingerprint of every layout input; equal keys prove geometry can be reused.                                                                           |
| 布局状态       | Layout State               | Previous View + Layout + resolved intent, the snapshot an incremental relayout needs.                                                                   |
| 呈现会话       | Pipeline Session           | Compiler session + View projection + Layout + Scene, updated per text change.                                                                           |
| 场景补丁       | Scene Patch                | The delta between two Scene Graphs: added, updated and removed object ids, the final z-order and the reuse count.                                       |
| 稳定场景 ID    | Stable Scene ID            | A Scene object id derived from the semantic id and the object role; it survives edits while the semantic id does.                                       |
