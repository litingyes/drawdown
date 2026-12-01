# RFC 0001 · Foundations and architecture

- Status: Accepted
- Stage: first stage of the design conversation (positioning, layering, domain model boundaries)
- Corresponding decisions: D-001 … D-006

## 1. What this is

Drawdown is a **semantic visual language**, not yet another Flowchart DSL.

The problem it solves:

> Describe structured information in human-readable text, and turn that information into visual expression that is understandable, editable, composable, and interactive.

It serves three kinds of users at once:

| User         | Core need                                                            |
| ------------ | -------------------------------------------------------------------- |
| Human author | Express clear diagrams with as little text as possible               |
| AI Agent     | Reliably generate, understand, validate, and locally modify diagrams |
| Developer    | Extend the whole system through APIs, plugins, and Schema            |

So optimizing the surface syntax alone is not enough: the data model, the compiler, and the extension protocol are design objects too.

## 2. Why not another Mermaid

Mermaid's fundamental problem is not the length of its syntax but its structure:

1. **One language contains several mutually incompatible sub-languages**: flowchart, sequence, class, ER, and gantt each have their own syntax.
2. **Semantics, layout, styling, and render instructions are mixed into the same layer**: changing a color can affect structure, and adjusting layout requires editing text.
3. **Extension means adding keywords and symbols**: arrow styles, shapes, and label positions keep accumulating into syntactic noise.
4. **AI can only rewrite whole blocks of text**: without stable object identity, there is no reliable local modification.

Drawdown's answer is not “shorter arrows” but a re-layering.

## 3. Five-layer architecture

```
Model      Describe facts: what exists, how things relate
  ↓
View       Describe presentation: what to select, how to organize
  ↓
Layout     Describe geometry: where, how big, how connected
  ↓
Theme      Describe visuals: how semantic types become shapes, colors, fonts
  ↓
Renderer   Describe output: SVG / Canvas / HTML / PNG
```

| Layer    | Responsible for                                                   | Explicitly not responsible for          |
| -------- | ----------------------------------------------------------------- | --------------------------------------- |
| Model    | Nodes, relationships, events, fields, data                        | Does not know where nodes end up        |
| View     | What to select from the model, how to project it, how to group it | Does not define SVG details             |
| Layout   | Position, size, paths, constraint solving                         | Does not decide business semantics      |
| Theme    | Mapping semantic types to visual language                         | Does not change data relationships      |
| Renderer | Concrete output formats and backend capabilities                  | Does not reinterpret the business model |

Key corollaries:

- One model can produce several diagrams (architecture, dependency, deployment) without redefining objects.
- Changing the theme does not change structure; changing the layout does not change relationships.
- AI can operate on the semantic model directly without having to understand SVG.

This is not a demand that users write five layers every time. For a simple diagram, write only the Model and leave the rest to defaults; complex capabilities unfold layer by layer.

## 4. Document Core + domain models

Forcing every diagram into `Node + Edge` is a common trap:

| Diagram       | The real core semantics                     |
| ------------- | ------------------------------------------- |
| Flowchart     | Nodes, relationships, branches              |
| Architecture  | Systems, components, dependencies           |
| Sequence      | Participants, messages, temporal order      |
| State machine | States, events, transitions                 |
| ER            | Entities, fields, constraints, associations |
| Timeline      | Points in time, intervals, events           |
| Chart         | Data, dimensions, visual encoding           |

Drawdown adopts:

```
Document Core
  Files, identity, metadata, references, imports, extension mechanism
      │
      ├── Graph Model     nodes / relationships / containers   ← the only domain V1 implements
      ├── Sequence Model  participants / messages
      ├── State Model     states / transitions
      ├── Schema Model    entities / fields
      ├── Timeline Model  points in time / intervals
      └── Data Model      datasets / encodings
      │
Shared Infrastructure
  Parser · Typed IR · View · Layout · Theme · Renderer
```

Domain models share the identity system, metadata, compiler, and plugin mechanism, but keep their own semantics and validation rules.

## 5. Design principles

| Dimension   | Principle                                               |
| ----------- | ------------------------------------------------------- |
| Syntax      | Concise, readable, derivable from relationships         |
| Semantic    | Semantic model before graphic shape                     |
| Composition | Unified base syntax, extensible domain semantics        |
| Layout      | Automatic layout first, constraint expression second    |
| Styling     | Thoroughly separated from the data model                |
| Compiler    | AST → Typed IR → Layout → Renderer                      |
| AI          | Stable ID, local Patch, Schema, incremental compilation |
| Ecosystem   | Plugins, imports, exports, multiple render backends     |

The most important judgment among them:

> Text is only the human-editable source format; Typed IR is the core asset of the system; a diagram is one projection of the semantic model.

## 6. Naming

| Module               | Name                                           |
| -------------------- | ---------------------------------------------- |
| Project              | Drawdown                                       |
| Description language | Drawdown DSL                                   |
| Compiler             | Drawdown Compiler                              |
| Core model           | Drawdown Core                                  |
| Layout engine        | Drawdown Layout                                |
| Visual engine        | Drawdown Renderer                              |
| File extension       | `.draw` (candidate, verify before release)     |
| npm scope            | `@drawdown/*` (private, verify before release) |

Brand line: **Express ideas. Draw structures.**

## 7. Non-goals (V1)

- Do not build a replacement for every Mermaid diagram type.
- Do not invent layout algorithms; start with a deterministic built-in engine, then bring in ELK.
- Do not chase “fewest characters”; chase stable expression and the ability to modify locally.
- Do not make a diagram editor the first step; freeze the language and the IR first.

## 8. V1 implementation status

| Item                           | Status                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------ |
| Five-layer layering            | Implemented (5 packages + view/layout separation)                              |
| Document Core                  | Partial: identity, references, annotations; imports/multi-model are parse-only |
| Graph domain model             | Implemented                                                                    |
| Other domain models            | Deferred                                                                       |
| Text → IR → SVG vertical slice | Implemented, with tests                                                        |

## 9. Open questions

- Whether Document Core needs an explicit multi-model syntax (`model "x" { }`).
- How registration and discovery of domain extensions are exposed at the text layer (see RFC 0007).
- The semantics and versioning strategy for cross-file imports.
