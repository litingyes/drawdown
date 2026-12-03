<script setup>
import Demo from "../.vitepress/theme/components/IncrementalDemo.vue";
</script>

# Incremental sessions

A `PipelineSession` keeps parsing, compilation, View projection, layout and
Scene rendering in step with text edits. It is a conservative reuse layer, not
a second renderer: every update must equal a cold compile → project → layout →
render chain.

<Demo />

## The edit sequence

The demo applies six edits to the same document:

| Step | Edit                     | What it exercises                         |
| ---- | ------------------------ | ----------------------------------------- |
| 1    | comment text             | parse and semantic reuse                  |
| 2    | add a property           | patch the declaration, reuse presentation |
| 3    | rename a node            | relayout and patch the Scene              |
| 4    | add a node and an edge   | full compile, relayout                    |
| 5    | introduce a syntax error | invalid state, no stale Scene             |
| 6    | recover                  | full rebuild after an invalid interval    |

The log records the compiler mode, the presentation mode, the layout decision,
the Scene decision, view reuse and the Scene patch counts. A step that changes
only trivia should reuse everything; a step that changes a label must recompute
geometry.

## Modes

| Compile     | Meaning                                                |
| ----------- | ------------------------------------------------------ |
| `cached`    | syntax and semantics unchanged; previous result reused |
| `patched`   | stable declarations patched in place                   |
| `assembled` | dirty-region assembly through the resolution graph     |
| `full`      | full resolve; the safe fallback                        |

| Presentation | Meaning                                                  |
| ------------ | -------------------------------------------------------- |
| `cached`     | View and geometry unchanged                              |
| `projected`  | View items rebuilt; geometry key unchanged               |
| `relaid`     | geometry key changed; full deterministic layout          |
| `full`       | no previous renderable state; cold projection and layout |
| `invalid`    | no View, no Layout, no Scene                             |

| Scene     | Meaning                                       |
| --------- | --------------------------------------------- |
| `reused`  | every Scene object kept                       |
| `patched` | changed objects replaced; patch lists the ids |
| `rebuilt` | no previous Scene; everything is new          |

`stats.mode` describes the presentation path; `stats.compile.mode` describes
the compiler path. They can differ: a property edit can patch the compiler
result while the presentation is fully cached.

## Scene patch

The Scene is built deterministically from the final Layout. Unchanged objects
keep their previous identity; the patch reports `added`, `updated`, `removed`,
the final z-order and whether the header changed. The SVG backend still
serializes the whole Scene, so the rendered bytes stay identical to a cold
build.

## Equivalence and limits

The session guarantees:

- every update's `state`, AST, CST, source map and diagnostics equal a full
  compile of the final text;
- `view` and `layout` equal a full `project` + `layout` of the final document;
- `scene` equals a cold `buildScene` of the final layout;
- an invalid document returns no presentation at all.

Limits are deliberate:

- lexing is still whole-document; parse windows are top-level statements;
- layout is reused or recomputed, never incrementally repositioned;
- the session is synchronous and not safe for concurrent callers;
- no worker, no LSP, no MCP server yet.

The tests in `test/pipeline` compare every mode against the full chain. The
demo's sequence is also asserted in `test/docs/incremental`.

## What to try

1. Click **Next edit** one step at a time and watch the log change.
2. At step 5 the diagram disappears. This is intentional: an invalid document
   must not show the previous Scene.
3. At step 6 the session returns to a full build, not a reuse of the stale
   state.
4. Click **Reset** and run the sequence again; the modes are deterministic.
