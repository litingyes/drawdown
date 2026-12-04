# Drawdown Theme DSL · V1.3 specification

- Version: 0.1
- Status: Accepted (consistent with `packages/theme`, `packages/compiler`, `packages/pipeline` and `packages/renderer`)
- Corresponding decisions: S-011, C-020, T-020, T-021
- Related: [RFC 0006 · Theme and rendering](../rfc/0006-theme-renderer.md), [V1 grammar specification](grammar.md), [V1 IR specification](ir.md), [V1.1 incremental scene rendering](incremental-rendering.md)

This specification defines declarative themes: how `theme "Name" { ... }`
blocks are validated, merged and selected, and exactly what they may change.
A theme is a projection input. It never enters the Typed IR.

## 1. Scope

Goals:

- Let a document carry its own visual mapping without touching the model.
- Keep the theme declarative: JSON-like values in a property block, no code.
- Keep the theme layer paint-only in V1.3: changing a theme never changes the
  View, the Layout or a node's geometry.
- Let one model produce several renderings through caller selection.
- Keep default rendering byte-identical when a document declares no theme.

Non-goals:

- Geometry tokens: font size, node sizing, spacing, padding.
- Per-view theme selection (`view { theme: ... }` is not part of V1.3).
- npm extension themes and theme manifests (E-002 remains Deferred).
- Token aliases, semantic token indirection or CSS expressions.
- Component recipes, slots or rich nodes.

## 2. Syntax

The existing `ThemeDeclaration = "theme" String PropertyBlock` grammar is
reused; V1.3 adds no token, keyword or grammar production.

```draw
theme "Paper" {
  extends: "default"
  background: "#fffdf7"
  fontFamily: "Georgia, serif"
  types: {
    service: {
      shape: "rounded-rect",
      fill: "#eef2ff",
      stroke: "#4338ca",
      textColor: "#1e1b4b",
      strokeWidth: 1.5,
      radius: 6,
      dash: [4, 3],
      fillOpacity: 0.9
    },
    queue: { shape: "diamond" }
  }
  traits: {
    critical: { stroke: "#b91c1c", strokeWidth: 2.5 }
  }
  edge: {
    stroke: "#94a3b8",
    strokeWidth: 1.5,
    dash: [4, 3],
    labelColor: "#334155",
    labelBackground: "#fffdf7"
  }
  group: {
    fill: "#f5f5f4",
    fillOpacity: 0.75,
    stroke: "#cbd5e1",
    strokeWidth: 1.5,
    titleColor: "#57534e"
  }
}
```

Property blocks separate entries with a newline, `;` or `,`. Nested object
values follow the object grammar and separate members with commas.

### 2.1 Keys

| Location         | Key                                       | Value                                                                                       |
| ---------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| top level        | `extends`                                 | non-empty string: a built-in or declared theme name                                         |
| top level        | `background`                              | non-empty string                                                                            |
| top level        | `fontFamily`                              | non-empty string                                                                            |
| `types.<type>`   | `shape`                                   | one of `rounded-rect`, `rect`, `person`, `cylinder`, `queue`, `external`, `note`, `diamond` |
| `types.<type>`   | `fill`, `stroke`, `textColor`             | non-empty string                                                                            |
| `types.<type>`   | `strokeWidth`, `radius`                   | finite number ≥ 0                                                                           |
| `types.<type>`   | `dash`                                    | array of finite numbers ≥ 0                                                                 |
| `types.<type>`   | `fillOpacity`                             | finite number between 0 and 1                                                               |
| `traits.<trait>` | `stroke`, `strokeWidth`, `dash`           | as above                                                                                    |
| `edge`           | `stroke`, `labelColor`, `labelBackground` | non-empty string                                                                            |
| `edge`           | `strokeWidth`, `dash`                     | as above                                                                                    |
| `group`          | `fill`, `stroke`, `titleColor`            | non-empty string                                                                            |
| `group`          | `strokeWidth`, `fillOpacity`              | as above                                                                                    |

An unknown key is `W_THEME_INVALID` and is ignored. An invalid value is
`W_THEME_INVALID` and only that field is ignored, so the rest of the theme
still applies.

### 2.2 Names and keys

- Theme names are unique across the document. A duplicate is
  `E_DUPLICATE_THEME`; the first declaration is kept.
- `default` and `blueprint` are built-in theme names and are reserved. A
  declaration with either name is `E_DUPLICATE_THEME`.
- A theme may be declared anywhere inside the graph block, including inside a
  group. Themes are document-level; the declaring scope has no effect.
- `types` and `traits` keys are object keys, so they must be single
  identifiers. They are canonicalized with TYPE-001: `service` becomes
  `graph:service`. Namespaced type keys are not expressible in V1.3 because
  object keys cannot contain `.` or `:`; this arrives with extension
  vocabularies.
- Unknown Type or Trait keys are `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT` in
  Draft and errors in Strict. The canonical key is kept, so an extension that
  registers the Type later can match it.

### 2.3 Geometry tokens are rejected

`fontSize` is a geometry token. It produces a dedicated `W_THEME_INVALID` and
is ignored. Node sizing, spacing and padding are not part of the theme block
in V1.3.

## 3. Selection

Callers resolve a theme through `resolveTheme(themes, option)`:

1. an explicit `Theme` object (fixed for the caller or session);
2. an explicit string: built-in name, declared theme name, or generated id
   (`theme-1`, `theme-2`, …);
3. no option: the first declared theme;
4. no declared theme: the built-in `default`.

Precedence is independent of direction and view selection. A caller can pass
`{ theme }` to `present`, `PipelineSession`, the CLI `--theme` flag or the
Playground control.

An unknown explicit selector is a caller error, not a compile diagnostic:

- `present` returns `{ status: "unknown-theme", selector }`;
- `PipelineSession` reports `themeError: { code: "unknown-theme", selector }`,
  `mode: "no-theme"`, and clears View, Layout and Scene;
- the CLI exits with a non-zero code and writes no output;
- the Playground falls back to `auto`.

A document with an invalid compilation state never renders; its theme is not
applied.

## 4. Resolution and inheritance

A declared theme is a partial overlay. It resolves in this order:

```
built-in base  →  declared base chain (root to leaf)  →  current theme
```

Rules:

1. `extends` defaults to `default`. A named base may be a built-in or another
   declared theme. Forward references are allowed.
2. `background` and `fontFamily` replace the base value when present.
3. `edge` and `group` merge field by field.
4. A type style starts from the base theme's style for the same Type; when the
   base has no entry for it, it starts from the base theme's `fallback`. The
   explicit fields then replace the corresponding fields. `dash` replaces the
   whole array.
5. A Trait accent starts from the base theme's accent for the same Trait (or
   an empty accent) and merges its fields.
6. `fallback` and `fontSize` are inherited from the base and cannot be set by
   the DSL.
7. A type style with no explicit `shape` inherits the base style's shape. If
   neither defines one, the registry's shape hint for the Type is used by the
   Scene builder.
8. An unknown base is `W_THEME_INVALID`; the theme falls back to `default`.
9. An inheritance cycle is `W_THEME_INVALID`. The edge that closes the cycle
   is reset to `default`, and resolution continues deterministically.
10. Resolution is a pure function of the declared specs and the built-in
    themes. Repeated calls are deep-equal and never mutate the built-ins.

`Theme.id` is the declared theme name; built-in ids are their names.

## 5. Paint-only contract

A theme changes paint, not structure or geometry:

- `background`, `fontFamily`, `strokeWidth`, `radius`, `dash`, `fillOpacity`,
  colors and `shape` do not change node rectangles, edge polylines, group
  frames or canvas size.
- A theme swap therefore reuses the View and the Layout; only the Scene and
  the SVG change.
- The one intentional visual override is shape: `buildScene` uses
  `style.shape ?? node.shape ?? "rounded-rect"`. The Layout still carries the
  registry's shape hint as metadata; the Scene is the rendering authority.
- A document that declares no theme renders exactly as before this feature.

## 6. Diagnostics

| Code                | Draft   | Strict | Cause                                                                                                             |
| ------------------- | ------- | ------ | ----------------------------------------------------------------------------------------------------------------- |
| `E_DUPLICATE_THEME` | error   | error  | duplicate name; a built-in reserved name                                                                          |
| `W_THEME_INVALID`   | warning | error  | invalid key/value, unknown base, inheritance cycle, empty name, unsupported shape, `fontSize`, duplicate property |
| `W_UNKNOWN_TYPE`    | warning | error  | `types` key is not a registered Type                                                                              |
| `W_UNKNOWN_TRAIT`   | warning | error  | `traits` key is not a registered Trait                                                                            |

`W_THEME_NOT_APPLIED` is retired. Diagnostics point at the theme declaration
or the property entry that caused them; nested style spans are not tracked.
Messages are deterministic and never end with a period.

In Draft an invalid value is ignored and the rest of the theme applies. In
Strict the same code becomes an error, so the document is invalid and nothing
renders.

## 7. Security and determinism

All theme-provided strings are paint values. The SVG backend escapes every
attribute value it writes (`fill`, `stroke`, text color, background, marker
color, font family). A theme value cannot introduce a new attribute, element
or script. The Renderer remains a pure `scene → string` function.

The same source, registry and theme selection produce the same Theme, Scene
and SVG. There is no time, randomness or locale-dependent formatting. Numbers
are rounded to two decimals by the Scene and SVG layers.

## 8. Incremental invariants

- A theme statement is a semantic unit. Editing it changes the unit's topology
  key, so cached and patched compiler paths never carry a stale theme spec;
  assembled and full paths recompute the specs.
- `PipelineSession` resolves the active theme on every update. A document
  theme edit updates the Scene through `patchScene`; the View and Layout are
  reused because paint-only tokens do not enter the geometry key.
- When the selected theme disappears, the session reports `no-theme`, clears
  the presentation and never returns the previous Scene. When the theme is
  declared again, the session recovers with a full presentation.
- A `Theme` object passed to a session is fixed; document theme edits do not
  replace it.
- Every session result equals a cold `compile → present` chain with the same
  theme option.

## 9. Limits

- Paint-only; no font size, spacing, padding or node-size tokens.
- No per-view theme selection and no `ViewState` persistence.
- No extension themes; only document declarations and the built-ins.
- `types`/`traits` keys are identifiers, so namespaced keys are not writable
  yet.
- Colors are not validated as CSS; theming accepts any non-empty string and
  relies on SVG attribute escaping.
- Group frames always use the `group` section; a `graph:group` type style is
  not used for the frame.

## 10. Implementation status

| Item                                               | Status                                                |
| -------------------------------------------------- | ----------------------------------------------------- |
| `theme` block collection and validation            | Implemented (`@drawdown/theme`, `@drawdown/compiler`) |
| Built-in `default` and `blueprint` themes          | Implemented                                           |
| Partial overlay, inheritance and cycle handling    | Implemented                                           |
| Type/Trait/edge/group styles and shape overrides   | Implemented                                           |
| Selection by name, id or `Theme` object            | Implemented (`present`, `PipelineSession`)            |
| CLI `--theme` and Playground selection             | Implemented                                           |
| Paint-only geometry guarantee                      | Implemented and tested                                |
| SVG attribute escaping                             | Implemented                                           |
| Per-view themes, geometry tokens, extension themes | Deferred                                              |
