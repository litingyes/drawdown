# Drawdown Theme DSL · V1.4 specification

- Version: 0.1
- Status: Accepted (consistent with `packages/theme`, `packages/compiler`, `packages/pipeline` and `packages/renderer`)
- Corresponding decisions: S-011, C-020, T-020, T-021, T-022
- Related: [RFC 0006 · Theme and rendering](../rfc/0006-theme-renderer.md), [V1 grammar specification](grammar.md), [V1 IR specification](ir.md), [V1.1 incremental scene rendering](incremental-rendering.md)

This specification defines declarative themes: how `theme "Name" { ... }`
blocks are validated, merged and selected, and exactly what they may change. A
theme is a projection input. It never enters the Typed IR.

## 1. Scope

Goals:

- Let a document carry its own visual mapping without touching the model.
- Keep the theme declarative: JSON-like values in a property block, no code.
- Keep paint and geometry as two independent token sets. Paint tokens never
  change geometry; a theme that declares no geometry over the built-in default
  base therefore changes only the Scene and the SVG.
- Resolve layout-relevant geometry before layout, and scene-only text sizing in
  the renderer.
- Let one model produce several renderings through caller selection.
- Keep default rendering byte-identical when a document declares no theme or a
  theme that resolves to the default geometry.

Non-goals:

- Per-view theme or geometry selection (`view { theme: ... }` is not part of
  V1.4).
- Per-element geometry overrides, dragging or `ViewState`.
- extension themes are loaded from declarative manifests (V1.8); theme manifests that need code remain deferred.
- Token aliases, semantic token indirection or CSS expressions.
- Component recipes, slots or rich nodes.

## 2. Syntax

The existing `ThemeDeclaration = "theme" String PropertyBlock` grammar is
reused; V1.4 adds no token, keyword or grammar production. Geometry is an
ordinary object value:

```draw
theme "Paper" {
  extends: "default"
  background: "#fffdf7"
  fontFamily: "Georgia, serif"
  geometry: {
    fontSize: 12,
    labelFontSize: 11,
    nodeGap: 32,
    layerGap: 72,
    padding: 24,
    groupPadding: 16,
    groupTitleHeight: 22,
    minNodeWidth: 96,
    nodeHeight: 40
  }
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
| top level        | `geometry`                                | object of geometry tokens (section 2.2)                                                     |
| `types.<type>`   | `shape`                                   | one of `rounded-rect`, `rect`, `person`, `cylinder`, `queue`, `external`, `note`, `diamond` |
| `types.<type>`   | `fill`, `stroke`, `textColor`             | non-empty string                                                                            |
| `types.<type>`   | `strokeWidth`, `radius`                   | finite number ≥ 0                                                                           |
| `types.<type>`   | `dash`                                    | array of finite numbers ≥ 0                                                                 |
| `types.<type>`   | `fillOpacity`                             | finite number between 0 and 1                                                               |
| `types.<type>`   | `icon`                                    | `none`, a `pack:name` string, or `null` (clear an inherited icon)                           |
| `types.<type>`   | `iconForm`                                | `none`, `square`, `circle` or `rounded`                                                     |
| `types.<type>`   | `iconPosition`                            | `top` or `bottom`                                                                           |
| `types.<type>`   | `iconSize`, `imageWidth`, `imageHeight`   | finite number > 0                                                                           |
| `types.<type>`   | `imageFit`                                | `contain` or `stretch`                                                                      |
| `traits.<trait>` | `stroke`, `strokeWidth`, `dash`           | as above                                                                                    |
| `edge`           | `stroke`, `labelColor`, `labelBackground` | non-empty string                                                                            |
| `edge`           | `strokeWidth`, `dash`                     | as above                                                                                    |
| `group`          | `fill`, `stroke`, `titleColor`            | non-empty string                                                                            |
| `group`          | `strokeWidth`, `fillOpacity`              | as above                                                                                    |

An unknown key is `W_THEME_INVALID` and is ignored. An invalid value is
`W_THEME_INVALID` and only that field is ignored, so the rest of the theme
still applies.

### 2.2 Geometry tokens

`geometry` accepts the following optional numbers:

| Token              | Default | Validation | Effect                                                                |
| ------------------ | ------- | ---------- | --------------------------------------------------------------------- |
| `fontSize`         | 13      | > 0        | Node label size; also feeds node-width text measurement               |
| `labelFontSize`    | 12      | > 0        | Edge-label and group-title text size; their label boxes scale with it |
| `nodeGap`          | 56      | ≥ 0        | Gap between nodes in the same layer (cross axis)                      |
| `layerGap`         | 120     | ≥ 0        | Gap between layers (layout axis)                                      |
| `padding`          | 40      | ≥ 0        | Canvas inset around all content                                       |
| `groupPadding`     | 24      | ≥ 0        | Group frame padding around its members                                |
| `groupTitleHeight` | 26      | ≥ 0        | Title band reserved above group members                               |
| `minNodeWidth`     | 120     | > 0        | Node width floor                                                      |
| `nodeHeight`       | 48      | > 0        | Fixed single-line node height                                         |
| `iconSize`         | 48      | > 0        | Icon glyph square side                                                |
| `iconPadding`      | 6       | ≥ 0        | Room around a glyph inside its frame, per side                        |
| `iconLabelGap`     | 6       | ≥ 0        | Gap between an asset box and its label band                           |
| `imageWidth`       | 80      | > 0        | Default image box width                                               |
| `imageHeight`      | 80      | > 0        | Default image box height                                              |

Node width is
`max(minNodeWidth, round(measureText(label, fontSize) + 36))`; node height is
`nodeHeight`. Label boxes scale by `labelFontSize / 12`, so the default values
reproduce the V1.3 geometry exactly.

A node with an icon or image property, or a type icon, is an **asset node**: it
bypasses `minNodeWidth` and `nodeHeight`, and uses the asset box plus the label
band. The exact formula is in the [icon asset specification](icon-assets.md).

`nodeHeight` is fixed because labels do not wrap. A large `fontSize` should be
paired with a larger `nodeHeight` and `groupTitleHeight`; the theme is
responsible for a readable combination and values are not clamped.

### 2.3 Names and keys

- Theme names are unique across the document. A duplicate is
  `E_DUPLICATE_THEME`; the first declaration is kept.
- `default` and `blueprint` are built-in theme names and are reserved. A
  declaration with either name is `E_DUPLICATE_THEME`.
- A theme may be declared anywhere inside the graph block, including inside a
  group. Themes are document-level; the declaring scope has no effect.
- `types` and `traits` keys are object keys, so they must be single
  identifiers. They are canonicalized with TYPE-001: `service` becomes
  `graph:service`. Namespaced type keys are not expressible in a document theme because
  object keys cannot contain `.` or `:`; V1.8 extension theme JSON can write
  them directly, while document theme syntax remains future work.
- Unknown Type or Trait keys are `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT` in
  Draft and errors in Strict. The canonical key is kept, so an extension that
  registers the Type later can match it.

### 2.4 Flat geometry tokens are rejected

Geometry has one spelling: the `geometry` object. A flat `fontSize` at the
theme root produces a dedicated `W_THEME_INVALID` that points at `geometry`;
other flat geometry names are ordinary unknown keys. This keeps the paint and
geometry sets visibly separate.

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
3. `geometry` merges field by field over the base chain. A token that is absent
   keeps the base value; the built-in `default` geometry is the final fallback.
4. `edge` and `group` merge field by field.
5. A type style starts from the base theme's style for the same Type; when the
   base has no entry for it, it starts from the base theme's `fallback`. The
   explicit fields then replace the corresponding fields. `dash` replaces the
   whole array.
6. A Trait accent starts from the base theme's accent for the same Trait (or
   an empty accent) and merges its fields.
7. `fallback` is inherited from the base and cannot be set by the DSL.
8. A type style with no explicit `shape` inherits the base style's shape. If
   neither defines one, the registry's shape hint for the Type is used by the
   Scene builder.
9. An unknown base is `W_THEME_INVALID`; the theme falls back to `default`.
10. An inheritance cycle is `W_THEME_INVALID`. The edge that closes the cycle
    is reset to `default`, and resolution continues deterministically.
11. Resolution is a pure function of the declared specs and the built-in
    themes. Repeated calls are deep-equal and never mutate the built-ins.

`Theme.id` is the declared theme name; built-in ids are their names. A resolved
`Theme` always carries a complete `geometry`; a declared `ThemeSpec` carries a
partial one. V1.4 replaces the flat `Theme.fontSize` with
`Theme.geometry.fontSize`.

## 5. Paint and geometry contract

A theme has two independent token sets:

- **Paint**: `background`, `fontFamily`, type colors, `strokeWidth`, `radius`,
  `dash`, `fillOpacity`, edge/group paint and `shape`.
- **Geometry**: every token under `geometry` (section 2.2).
- **Asset**: `icon`, `iconForm`, `iconPosition`, `iconSize`, `imageWidth`,
  `imageHeight` and `imageFit`. These tokens can change node sizes and are
  therefore layout-affecting; a theme that sets them is not paint-only.

Rules:

- Paint tokens do not change node rectangles, edge polylines, group frames or
  canvas size. A theme whose resolved geometry is unchanged therefore reuses
  the View and the Layout; only the Scene and the SVG change.
- Layout geometry tokens (`fontSize`, `nodeGap`, `layerGap`, `padding`,
  `groupPadding`, `groupTitleHeight`, `minNodeWidth`, `nodeHeight`) resolve into
  `LayoutIntent` before layout. A change to any resolved value recomputes the
  Layout; the View is unchanged.
- `labelFontSize` is scene-only. It changes text and label boxes but never the
  View, the Layout or the geometry key.
- A theme that declares no geometry tokens inherits the geometry of its base.
  Over the built-in default base it is geometry-neutral; over a geometry theme
  it keeps that theme's layout unless it overrides a token.
- The one intentional visual override stays in the Scene: `buildScene` uses
  `style.shape ?? node.shape ?? "rounded-rect"`. The Layout still carries the
  registry's shape hint as metadata; the Scene is the rendering authority.
- Geometry precedence is: an explicit `LayoutOptions` field passed to the
  layout layer > the resolved theme geometry > the built-in defaults,
  `DEFAULT_INTENT`. Direction is not a theme token; caller overrides still beat
  the selected view.
- A document that declares no theme, or a theme that resolves to the default
  geometry, renders exactly as before this feature.

## 6. Diagnostics

| Code                | Draft   | Strict | Cause                                                                                                                                                                              |
| ------------------- | ------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `E_DUPLICATE_THEME` | error   | error  | duplicate name; a built-in reserved name                                                                                                                                           |
| `W_THEME_INVALID`   | warning | error  | invalid key/value, unknown base, inheritance cycle, empty name, unsupported shape, flat geometry token, non-object geometry, invalid or unknown geometry token, duplicate property |
| `W_UNKNOWN_TYPE`    | warning | error  | `types` key is not a registered Type                                                                                                                                               |
| `W_UNKNOWN_TRAIT`   | warning | error  | `traits` key is not a registered Trait                                                                                                                                             |

Diagnostics point at the theme declaration or the property entry that caused
them; nested style spans are not tracked. Messages are deterministic and never
end with a period.

In Draft an invalid value is ignored and the rest of the theme applies. In
Strict the same code becomes an error, so the document is invalid and nothing
renders.

## 7. Security and determinism

All theme-provided strings are paint values. The SVG backend escapes every
attribute value it writes (`fill`, `stroke`, text color, background, marker
color, font family). A theme value cannot introduce a new attribute, element
or script. Geometry values are finite numbers validated before they enter the
Layout Intent, so they cannot inject markup either. The Renderer remains a
pure `scene → string` function.

The same source, registry and theme selection produce the same Theme, Layout,
Scene and SVG. There is no time, randomness or locale-dependent formatting.
Numbers are rounded to two decimals by the Layout, Scene and SVG layers.

## 8. Incremental invariants

- A theme statement is a semantic unit. Editing it changes the unit's topology
  key, so cached and patched compiler paths never carry a stale theme spec;
  assembled and full paths recompute the specs.
- `PipelineSession` resolves the active theme on every update. A paint edit
  whose resolved geometry is unchanged updates the Scene through `patchScene`;
  the View and Layout are reused because paint tokens do not enter the geometry
  key.
- A change to any resolved layout geometry token recomputes the Layout and then
  patches the Scene. The View may still be reused.
- A change to `labelFontSize` alone reuses the Layout and patches the Scene.
- When the selected theme disappears, the session reports `no-theme`, clears
  the presentation and never returns the previous Scene. When the theme is
  declared again, the session recovers with a full presentation.
- A `Theme` object passed to a session is fixed; document theme edits do not
  replace it.
- Every session result equals a cold `compile → present` chain with the same
  theme option.

## 9. Limits

- No per-view theme or geometry selection, and no `ViewState` persistence.
- Node labels do not wrap. `nodeHeight` is fixed, so a large `fontSize` needs a
  manually larger `nodeHeight` and `groupTitleHeight`. Asset nodes use the label
  band instead of `nodeHeight`.
- Icon/image presentation is per type, not per node; group icons, inline label
  icons and element overrides are deferred.
- No node padding, per-type sizing or per-edge label size tokens.
- Extension themes are available through declarative manifests (V1.8). A document theme cannot extend an extension theme, and document theme keys are identifiers, so a namespaced type such as `aws:lambda` is only writable in an extension theme JSON.
- Colors are not validated as CSS; theming accepts any non-empty string and
  relies on SVG attribute escaping.
- Group frames always use the `group` section; a `graph:group` type style is
  not used for the frame.

## 10. Implementation status

| Item                                             | Status                                                |
| ------------------------------------------------ | ----------------------------------------------------- |
| `theme` block collection and validation          | Implemented (`@drawdown/theme`, `@drawdown/compiler`) |
| Built-in `default` and `blueprint` themes        | Implemented                                           |
| Partial overlay, inheritance and cycle handling  | Implemented                                           |
| Type/Trait/edge/group styles and shape overrides | Implemented                                           |
| Geometry tokens resolved before layout           | Implemented (`@drawdown/theme`, `@drawdown/pipeline`) |
| Geometry-aware Scene text and label boxes        | Implemented (`@drawdown/renderer`)                    |
| Selection by name, id or `Theme` object          | Implemented (`present`, `PipelineSession`)            |
| CLI `--theme` and Playground selection           | Implemented                                           |
| Paint tokens never change geometry               | Implemented and tested                                |
| SVG attribute escaping                           | Implemented                                           |
| Per-view themes, ViewState                       | Deferred                                              |
| Extension themes through manifests               | Available (V1.8); document themes cannot extend them  |
