# Incremental scene rendering · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/renderer` and `packages/pipeline`)
- Corresponding RFC: [0006 theme and rendering](../rfc/0006-theme-renderer.md)
- Related: [V1.1 incremental view and layout](incremental-view-layout.md), [V1.1 incremental parsing and compilation](incremental.md)

## 1. Purpose

Compilation, View projection and Layout are incremental, but the Scene Graph and its SVG output used to restart from scratch on every edit. This specification extends the session to the render layer:

```txt
previous View + Layout + Scene
          │
   text edit → compile (incremental)
          │
   dirty View projection
          │
   geometry-keyed layout reuse
          │
   value-keyed scene patch
          │
   same Scene as a full build
```

The invariant is:

> For every update, the Scene Graph equals building the Scene from the final Layout from scratch. Unchanged Scene objects keep their previous identity; the patch lists every added, updated and removed Scene object id plus the final z-order.

The Scene Patch is a Render IR contract, not a text-editing feature; it is unrelated to the `@drawdown/patch` text projection package. The SVG backend still serializes the whole Scene in V1.1; the patch is what a future DOM, Canvas or HTML backend consumes.

## 2. Scene identity

Scene objects are keyed by an id derived from the semantic id and the object's role:

| Semantic object | Scene objects                   | Scene id                                         |
| --------------- | ------------------------------- | ------------------------------------------------ |
| group           | frame, title                    | `group:<semanticId>`, `group-label:<semanticId>` |
| node            | shape, label                    | `node:<semanticId>`, `label:<semanticId>`        |
| relationship    | path, label (only when labeled) | `edge:<semanticId>`, `edge-label:<semanticId>`   |

The id is stable across edits as long as the semantic id is stable. `semanticId` is exposed separately on every object for selection and accessibility; it is not the patch key.

The z-order is the construction order of `buildScene`:

1. group frames;
2. edge paths;
3. node shapes and their labels, node by node;
4. edge labels;
5. group titles.

The patch never reorders objects on its own; `patch.order` reports the current z-order.

## 3. Patch API

```ts
import { patchScene } from "@drawdown/renderer";

const update = patchScene(layout, theme, {
  previous: previousScene,
  title: "Orders",
});

update.scene; // SceneGraph, equal to a cold buildScene(layout, theme, options)
update.patch.mode; // "reused" | "patched" | "rebuilt"
update.patch.header; // "reused" | "updated"
update.patch.added; // Scene object ids, in the new z-order
update.patch.updated; // Scene object ids, in the new z-order
update.patch.removed; // Scene object ids, in the previous z-order
update.patch.order; // every current id, in z-order
update.patch.reordered; // relative order of surviving ids changed
update.patch.reused; // how many objects kept their previous identity
```

`buildScene(layout, theme, options)` remains the cold reference path. `patchScene` calls it, compares the result with `previous`, and returns a fresh `SceneGraph` whose unchanged objects are the previous instances. `previous` is optional; a first patch is a `rebuilt` patch and every object is added.

## 4. Reuse rules

### 4.1 Object fingerprint

Each Scene object is fingerprinted with `canonicalJson(object)`. Two objects with the same id and an equal fingerprint are reused by identity. A same-id object with a different fingerprint is `updated`; a new id is `added`; an id present only in the previous Scene is `removed`.

`removed` follows the previous Scene order. `added` and `updated` follow the new Scene order.

### 4.2 Header

The Scene header is compared separately:

- `width`, `height`;
- `background`, `markerColor`, `fontFamily`;
- `title` (absent and `undefined` are the same).

A header-only change produces `header: "updated"` with no object changes. A title change or a viewport size change therefore never rebuilds objects.

### 4.3 Mode and counts

| Mode      | Condition                                                                                 |
| --------- | ----------------------------------------------------------------------------------------- |
| `rebuilt` | there is no previous Scene                                                                |
| `reused`  | no added, updated or removed object, the header is unchanged and the order did not change |
| `patched` | any other difference                                                                      |

`reused + added.length + updated.length` is the current object count. `removed` is not part of it. A patch can report `reused` for every object while still being `patched` because the header or the z-order changed.

`reordered` compares only ids present in both Scenes: inserting or removing an object does not count as a reorder, swapping two surviving objects does.

### 4.4 What a change usually touches

| Edit                  | Scene effect                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------ |
| trait or type style   | the shape object is updated; the label may be reused                                       |
| label text            | the shape (accessibility label and bounds) and the label object are updated                |
| edge label            | the path (accessibility label) and the edge label object are updated                       |
| group label           | the group frame (accessibility label) and the group title are updated                      |
| position only         | the objects whose bounds or points moved are updated                                       |
| title or canvas size  | header only                                                                                |
| pure reorder          | every object is reused, `reordered` is true                                                |
| theme paint change    | the header and every object whose fields use the changed token; View and Layout are reused |
| theme layout geometry | the header and the affected objects; View is reused, the Layout is recomputed              |
| theme label font size | the text objects and their label boxes; View and Layout are reused                         |

The exact set is decided by the fingerprint, not by a table in the code.

## 5. Pipeline integration

`PipelineSession` keeps the previous Scene in addition to the previous View and Layout:

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, {
  path: "diagram.draw",
  theme: "Night", // optional: a Theme object, a declared name or a built-in name
  // without it, the first declared theme (or `default`) is resolved on every update
  title: "Orders", // optional; defaults to the graph name
});

const update = session.update(change);

update.scene; // SceneGraph | undefined
update.scenePatch; // ScenePatch | undefined
update.stats.scene; // "reused" | "patched" | "rebuilt" | "none"
update.stats.reusedSceneObjects;
update.stats.rebuiltSceneObjects; // added + updated
update.stats.removedSceneObjects;
```

The one-shot `present` entry point returns the Scene too:

```ts
const presented = present(compiled, { registry, theme, title });
presented.scene; // present when status === "rendered"
```

The Scene title is the explicit `title`, otherwise the graph name. The CLI keeps its own fallback to the file name.

The presentation mode and the Scene mode are independent:

| Presentation | Typical Scene mode | Meaning                                         |
| ------------ | ------------------ | ----------------------------------------------- |
| `cached`     | `reused`           | View, geometry and values are unchanged         |
| `projected`  | `patched`          | metadata or style changed, geometry is reused   |
| `relaid`     | `patched`          | geometry changed, many objects move             |
| `full`       | `rebuilt`          | the first render after a cold start or recovery |
| `invalid`    | `none`             | no View, no Layout, no Scene                    |

A `cached` update can still produce a `patched` Scene when only the title changed, because the title lives in the Scene header. A `projected` update can produce a `reused` Scene when the changed View field does not reach the Scene.

## 6. Invalid documents and recovery

- Only a `valid` compilation produces a Scene.
- An edit that makes the document `invalid` or `incomplete` clears the cached View, Layout and Scene. The session never returns the previous Scene as if it were current.
- The next valid edit is a `rebuilt` patch: every object is added again.
- An out-of-range change throws `RangeError` and leaves the Scene untouched.

## 7. Equivalence and diagnostics

The public result of every update remains an ordinary `CompileResult` plus optional `view`, `layout`, `scene` and, for updates, a `scenePatch`. The test suite compares every update against a fresh chain:

- `view` deep-equals `project(...)`;
- `layout` deep-equals `layout(view, layoutOptions)` for the resolved theme;
- `scene` deep-equals `buildScene(layout, theme, options)`;
- `scenePatch` describes exactly the delta between the previous and the current Scene;
- unchanged Scene objects are the same object references as the previous result.

No test asserts wall-clock duration; equivalence, identity and no-stale-results are the requirements.

## 8. Limits

V1.1 intentionally stops at the Render IR:

- the SVG backend rebuilds the whole string; there is no SVG, DOM or Canvas patch protocol yet;
- `patchScene` builds every candidate object before fingerprinting it; it reuses objects, not traversal, and it does not consume Layout dirty information;
- a session resolves its theme from the document on every update; an explicit `Theme` object stays fixed. A paint edit reuses the Layout and is applied through `patchScene`; a layout geometry edit recomputes the Layout first;
- the z-order is the Scene array order; no separate paint-order model exists;
- there is no Canvas backend or HTML overlay yet;
- stable layout repositioning remains a separate M2 milestone (L-012).

## 9. Tests and metrics

The implementation is covered by:

- renderer tests for the first patch, unchanged reuse, trait/type/label/edge-label/group-label changes, title and size changes, synthetic add/remove/reorder, theme changes, empty Scenes and unique stable ids;
- a scripted edit sequence whose Scene equals a cold build after every step;
- pipeline tests for every presentation mode, graph rename, theme and title options, invalid documents, recovery and out-of-range changes;
- deterministic value and structural fuzz that compares every update with the full chain and exercises the `reused`, `patched`, `rebuilt` and `none` Scene modes;
- the checked-in golden SVG, which must stay byte-identical.

The quality bar:

| Metric                   | Target                                                                |
| ------------------------ | --------------------------------------------------------------------- |
| Scene patch ≡ cold scene | Every update's Scene equals `buildScene` of the final Layout          |
| Scene object identity    | Unchanged objects are returned by identity                            |
| Patch exactness          | `added` / `updated` / `removed` / `order` match the actual difference |
| No stale Scene           | An invalid document returns no Scene                                  |
| Render parity            | Patching never changes the SVG bytes                                  |
