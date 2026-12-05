# Drawdown view selection · V1.2 specification

- Version: 0.1
- Status: Accepted (consistent with `packages/compiler`, `packages/view` and `packages/pipeline`)
- Corresponding decisions: S-015, S-018, L-017, L-018

This specification defines named views, `include` / `exclude` selectors and
view-level grouping. The feature is a projection concern: it never enters the
Typed IR, the grammar version or the format version.

## 1. Scope

A document may declare any number of views inside its graph block:

```draw
graph "Platform" {
  view "All" {
    direction: down
  }

  view "Clients and services" {
    direction: right
    include: [
      { type: application },
      { type: service },
      { type: database }
    ]
    exclude: [{ trait: deprecated }]
  }
}
```

Goals:

- Select a subset of a model and organize it without changing the model.
- Let one model produce several diagrams.
- Keep the projection deterministic and incrementally reusable.
- Keep the DSL change minimal: selectors are ordinary object values, so the
  lexer, parser, CST and formatter need no new syntax.

Non-goals:

- Cross-file imports, multiple models or multi-document identity.
- Property or label predicates, relationship include selectors.
- Nested view groups. View-level layout constraints landed in V1.5; see the
  [layout constraints specification](layout-constraints.md).
- Persisting a selected view in the document or in `ViewState`.

## 2. View declaration

`view "Name" { ... }` accepts:

| Option      | Type   | Meaning                                                   |
| ----------- | ------ | --------------------------------------------------------- |
| `direction` | string | `right` / `left` / `up` / `down` layout intent            |
| `include`   | array  | selectors to project; absent means every element          |
| `exclude`   | array  | selectors to remove; applied after `include`              |
| `groups`    | array  | view-level groups; presence replaces semantic containment |

The V1.5 options `align`, `order` and `pin` are layout constraints rather than
selection; they are specified in the
[layout constraints specification](layout-constraints.md).

Unknown options are reported as `W_UNSUPPORTED_VIEW_OPTION` and ignored. An
invalid `direction` is also reported as `W_UNSUPPORTED_VIEW_OPTION` and falls
back to `down`.

View names must be unique across the document. A duplicate is
`E_DUPLICATE_VIEW` and the document is invalid; the first declaration is kept.
A view may be declared inside a group block; it still applies to the whole
model, but its selectors resolve from the scope where it is declared.

## 3. Selecting a view

Callers select a view by name. If the name does not match, the generated id
(`view-1`, `view-2`, …) is tried. If no selector is provided, the first
declared view is used. If the document declares no view, the default
show-everything view is used with `direction: down`.

Direction precedence is:

1. an explicit caller override (`present({ direction })`, a Playground control);
2. the selected view's `direction`;
3. `down`.

A selected view that cannot be resolved is a caller error, not a compile
diagnostic:

- `present` returns `{ status: "unknown-view", selector }`;
- `PipelineSession` returns `viewError` and reports `mode: "no-view"`;
- the CLI exits with a non-zero code and does not write an output file.

## 4. Selectors

A selector is an object with exactly one key. The value must be a non-empty
string.

| Selector                | Matches                                                 | Subtree |
| ----------------------- | ------------------------------------------------------- | ------- |
| `{ type: service }`     | an element whose Type equals the normalized value       | yes     |
| `{ trait: critical }`   | an element that carries the normalized Trait            | yes     |
| `{ id: "backend.api" }` | an element id (scope-qualified alias or explicit `id:`) | yes     |
| `{ group: backend }`    | the same id lookup, written for a container root        | yes     |

Normalization follows TYPE-001:

- `service` → `graph:service`;
- `cloud.aws.lambda` → `cloud:aws.lambda`;
- `critical` → `graph:critical`.

`id` and `group` are resolved when the document is compiled. Resolution tries
the declaring scope first, then the root, then a direct match against an
explicit id. The selector stores the resolved object id, so later type or
label edits do not invalidate it; structural changes that change ids already
force the incremental session to rebuild the view.

`group` is a readable form of "select this subtree root". It does not check
the container capability and therefore emits no capability-dependent
diagnostics; a non-container target simply selects that element.

Unknown Type or Trait values are reported as `W_UNKNOWN_TYPE` /
`W_UNKNOWN_TRAIT`; the canonical value is still kept, so an extension that
registers the Type later can match it.

Malformed selectors — a non-array value, a non-object item, zero or multiple
keys, an unknown key, an empty value, or an unknown `id` / `group` target — are
reported as `W_VIEW_INVALID` and dropped. The V1.5 constraint options report the
same code for malformed items, unknown, relationship or container targets, and
duplicate or contradictory entries; see the
[layout constraints specification](layout-constraints.md).

## 5. Selection algebra

1. If `include` is absent, start with every element.
2. If `include` is present, start with the union of every selector match. An
   empty list (`include: []`) therefore selects nothing.
3. Every match contributes the matched element **and all of its descendants**
   along `Element.parent`.
4. Add the ancestors of every selected element as structural group frames.
5. Remove every `exclude` match and its descendants. Exclusion wins over
   inclusion.
6. Visible nodes are the selected non-container elements.
7. A semantic group is projected when it is selected; its `memberIds` are its
   selected direct children. Empty groups may remain in the View projection
   and are dropped by the Layout.
8. An edge is projected only when both ends are visible nodes and the
   Relationship itself is not excluded. `include` never pulls in an edge on
   its own.

`exclude` selectors apply to relationships as well as elements: `type`,
`trait` and `id` matches remove the edge. A `group` selector is the same id
lookup. This is the supported way to hide a specific edge or every edge of a
type.

An empty projection is valid. It renders an empty canvas with the document
title rather than a compile error.

## 6. View-level grouping

When `groups` is present — including `groups: []` — the view uses its groups
instead of semantic containment frames. The Model is unchanged; only this
view's organization changes.

```draw
view "Layers" {
  direction: right
  groups: [
    { name: "Clients", members: [mobile, admin] },
    { name: "Services", members: [api, orders] },
    { name: "Storage", members: [db, cache] }
  ]
}
```

Rules:

- `groups` is a flat array in V1. Each item has a non-empty `name` and a
  `members` array.
- Members resolve like selector ids. A node joins the group directly. A
  container joins all of its currently visible non-container descendants.
  A relationship is reported as `W_VIEW_INVALID` and ignored.
- A node belongs to at most one view group. The first declaring group wins;
  a later duplicate is reported and ignored by the projection.
- A node filtered out of the view is ignored by grouping.
- A visible node that no group claims stays at the top level.
- An empty view group is omitted from the projection.
- Group ids are `~vg:<view name>:<group name>`, with each name URI-encoded.
  The `~` prefix cannot collide with a source alias. Included nodes get that id
  as their `parentId`; semantic `parentId` is not projected in this view.
- Duplicate group names are reported; the first group with the name is used.

View groups do not participate in semantic operations, identity, source maps
or text projection. They are generated projection objects.

A projected group also carries `kind`. View groups are `kind: "view"` and stay
flat overlays: their frame derives after layout and may span layers. Semantic
containment groups are `kind: "containment"` and are the only source of
compound layout scopes; see the
[V1.6 compound layout specification](compound-layout.md).

## 7. Diagnostics

| Code                        | Severity                     | Cause                                                                                                     |
| --------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| `E_DUPLICATE_VIEW`          | error                        | two views share a name                                                                                    |
| `W_VIEW_INVALID`            | Draft warning / Strict error | malformed selector, group or constraint, unknown id/member, duplicate membership or pin, container target |
| `W_UNKNOWN_TYPE`            | Draft warning / Strict error | selector Type is not registered                                                                           |
| `W_UNKNOWN_TRAIT`           | Draft warning / Strict error | selector Trait is not registered                                                                          |
| `W_UNSUPPORTED_VIEW_OPTION` | warning                      | unknown option or invalid direction                                                                       |

In Draft mode an invalid view is tolerated and the valid parts still project;
the invalid entries are dropped. In Strict mode the escalation makes the
document invalid, so nothing is rendered.

## 8. Incremental invariants

- `project(document, options)` and `reproject(document, options, previous)`
  always return the same View for the same document and options.
- Unchanged projected objects keep identity; changed nodes, groups and edges
  are rebuilt; removed objects are counted.
- `PipelineSession` with a selected view must match a cold
  `present(compileResult, { view })` after every edit.
- A change to a view statement is a semantic change to that statement and
  re-collects views through the normal incremental path.
- Selecting by a resolved id stays valid across label, Type and Trait edits.
  Changes that alter an id (alias, explicit id, containment) change the
  document topology and force re-resolution.
- View selection does not add capability-dependent diagnostics, so a patched
  session cannot accumulate warnings that a full compile would not produce.

## 9. Limits

- No cross-file import or multiple models; only the `main` model is projected.
- No nested view groups, group ordering inside a group, or view-level spacing.
- No property, label or relationship-include selectors.
- A selected view is caller state; it is not persisted in the document or
  `ViewState`.
- View groups are boxes around flattened nodes. Members spread across layers
  can produce wide or overlapping frames, the same known limitation as
  semantic containment.

## 10. Implementation status

| Item                                       | Status      |
| ------------------------------------------ | ----------- |
| Multiple named views and selection         | Implemented |
| `include` / `exclude` selectors            | Implemented |
| Subtree and upward-closure selection       | Implemented |
| Edge filtering by endpoint or relationship | Implemented |
| View-level grouping (flat)                 | Implemented |
| Draft / Strict diagnostics                 | Implemented |
| Incremental reprojection and session       | Implemented |
| CLI `--view` and Playground selection      | Implemented |
| Nested view groups, cross-file, predicates | Deferred    |
