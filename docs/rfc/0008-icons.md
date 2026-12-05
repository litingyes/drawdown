# RFC 0008 · Icons and media assets

- Status: Accepted (V1.9 implements the core slice; the Mermaid compatibility layer stays in an optional extension package)
- Stage: eighth design conversation
- Corresponding decisions: T-023, T-024, T-025
- Implementation: `packages/icons`, `packages/theme`, `packages/layout`, `packages/renderer`, `packages/pipeline`, `packages/extensions`, `packages/cli`, `packages/plugin-icons`

## 1. The question

Mermaid's icons are useful in practice: architecture diagrams are mostly icons,
flowcharts can turn a node into an icon or an image, and mindmap/kanban nodes can
carry an icon. But Mermaid puts the icon into a diagram-specific syntax, mixes it
with shape keywords, and resolves packs through global registration.

Drawdown needs the capability without taking Mermaid's syntax, its global
registration, or a Mermaid dependency into the core packages. The working question
is therefore:

> What are the basic icon capabilities Mermaid offers, and what is the smallest
> drawdown-native model that keeps them, while presentation stays in the Theme
> and Mermaid-specific data stays in a plugin?

## 2. What Mermaid supports today

Checked against the current Mermaid documentation and the v12 sources
(`packages/plugin-icons`, flowchart `render/assets.ts`, architecture
`render/assets.ts`, mindmap/kanban/treeView icon helpers).

### 2.1 Icon packs

Mermaid uses Iconify JSON. `registerIconPacks()` takes sync packs (`{ name, icons }`)
or lazy loaders (`{ name, loader }`); `name` overrides the pack's own `prefix`.
Packs are normally registered globally and loaded only when a diagram names them.
A pack can be `pending`, `ready` or `failed`; an icon that does not resolve is
drawn as a fallback (`?` square in architecture and treeView, nothing or a frame
in flowcharts) and reported through warnings. See
[Registering icon packs](https://mermaid.js.org/config/icons.html).

### 2.2 Flowchart icon and image shapes

The `icon` shape accepts `icon`, `form` (`square`, `circle`, `rounded`), `label`,
`pos` (`t`, `b`) and `h` (default 48). A frame adds room around the glyph; the
label sits above or below; edges end on the frame. The `image` shape accepts
`img`, `label`, `pos`, `w`, `h` and `constraint` (`on` uses
`preserveAspectRatio="xMidYMid meet"`, `off` uses `none`); default size is 80×80.
The older inline form `fa:fa-twitter` is a text span the site must style with
Font Awesome CSS; registered `fa`, `fab`, `fas`, `far`, `fal`, `fad` packs can
replace it. See [Flowcharts](https://mermaid.js.org/syntax/flowchart.html).

Mermaid v11.3 also added 30+ process shapes (`cyl`, `hex`, `tri`, `stadium`, …).
Those are shape-library work, not icon work, and are outside this RFC.

### 2.3 Architecture icons

Groups and services declare `(icon-name)` and `[title]`; junctions have no icon.
Seven icons are built in (`database`, `server`, `disk`, `internet`, `cloud`,
`blank`, `unknown`); any other name is an Iconify pack name with the
`mermaid-architecture` fallback pack. `iconSize` controls the square, an
unresolved icon draws the `?` square. See
[Architecture](https://mermaid.js.org/syntax/architecture.html).

### 2.4 Mindmap, kanban and treeView

- Mindmap uses a decoration line `::icon(fa fa-book)` or
  `::icon(mdi mdi-skull-outline)`; it is normalized to `pack:name` and drawn
  outside the label. See [Mindmap](https://mermaid.js.org/syntax/mindmap.html).
- Kanban accepts the same `::icon(…)` decoration on columns and cards; v12 adds
  `@{ icon }` shape data.
- TreeView has built-in `file`/`folder` glyphs, an explicit `icon(name)`,
  `filenameIcons`/`extensionIcons` maps, `defaultIconPack`, `icon(none)` and an
  `iconColor` for `currentColor`. Icons are hidden unless `showIcons` is on. See
  [TreeView](https://mermaid.js.org/syntax/treeView.html).

### 2.5 Rendering and security

Mermaid's icon plugin converts an icon body into allow-listed SVG nodes.
`defs`, gradients, patterns, masks, `clipPath`, `symbol`, `use`, `image`,
`style`, `foreignObject`, scripts and animation are dropped; a `url(…)` paint
becomes `currentColor`; conversion changes are reported as `ICON_SIMPLIFIED`.
Image URLs go through a security check. Warnings use stable codes such as
`ICON_NOT_RENDERED`, and placeholders are deterministic.

## 3. What drawdown keeps, and what it changes

| Capability         | Mermaid                               | Drawdown V1.9                                                               |
| ------------------ | ------------------------------------- | --------------------------------------------------------------------------- |
| Icon data format   | Iconify JSON                          | Iconify JSON (`@drawdown/icons`), no third-party runtime dependency         |
| Pack registration  | global `registerIconPacks`, sync/lazy | caller-provided sync packs (CLI/extension/API); no async in the render path |
| Per-node icon      | diagram-specific syntax               | `icon` node property; native property block, no new grammar                 |
| Per-node image     | flowchart `img` shape                 | `image` node property                                                       |
| Frame form         | per-node `form`                       | Theme `iconForm` (per type)                                                 |
| Label position     | per-node `pos`                        | Theme `iconPosition` (per type)                                             |
| Icon size          | per-node `h`, architecture `iconSize` | Theme `iconSize` (per type) and `geometry.iconSize`                         |
| Image size/fit     | per-node `w`/`h`/`constraint`         | Theme `imageWidth/Height/Fit`                                               |
| Type → icon        | architecture packs / built-ins        | Theme `types.<type>.icon`                                                   |
| Missing icon       | `?` square or nothing                 | built-in unknown glyph + `W_ICON_UNKNOWN`                                   |
| Icon-body safety   | allow-list conversion                 | allow-list conversion + limits (`W_ICON_SIMPLIFIED`)                        |
| Inline label icons | `fa:fa-user` text spans               | not in V1.9                                                                 |
| Group icons        | architecture `group(icon)`            | not in V1.9 (group declarations have no property block)                     |
| TreeView maps      | filename/extension maps               | not in V1.9 (drawdown has no tree diagram)                                  |
| Diagram syntax     | Mermaid                               | drawdown only; no Mermaid parser or dependency                              |

The deliberate trade is: **fewer per-node knobs, stronger layering**. Mermaid's
`form`, `pos` and `h` are presentational; in drawdown they belong to the Theme.
A node's `icon`/`image` is content, so it stays in the model and is editable by
the semantic operations. A type icon lives in the Theme.

## 4. Decisions

- **T-023** — `icon` and `image` are content references in node properties, not
  paint. They carry a reference or a URL, never coordinates, colors or sizes.
- **T-024** — Icon packs are Iconify JSON data provided by the caller or an
  extension. Core implements the format; Mermaid-specific conventions, the basic
  architecture-style pack and the `icons` theme live in
  `@drawdown/plugin-icons`, which no core package depends on.
- **T-025** — Icon/image presentation tokens are layout-affecting. A Theme that
  sets them is not paint-only, and the geometry key includes only the asset
  fields that change sizes.

## 5. Implementation status

| Item                                                               | Status                                 |
| ------------------------------------------------------------------ | -------------------------------------- |
| Iconify JSON resolution, aliases, flips/rotation                   | Implemented                            |
| Icon body allow-list, limits and simplification warning            | Implemented                            |
| Image URL policy                                                   | Implemented                            |
| Node `icon` / `image` properties and schema                        | Implemented                            |
| Theme `icon`, `iconForm`, `iconPosition`, `iconSize`, image tokens | Implemented                            |
| Layout asset boxes, geometry key and resume                        | Implemented                            |
| Scene icon/image objects and SVG rendering                         | Implemented                            |
| `present` / `PipelineSession` warnings                             | Implemented                            |
| CLI icon packs and `--no-external-images`                          | Implemented                            |
| Extension `provides.iconPacks`                                     | Implemented                            |
| Basic `drawdown` pack and `icons` theme                            | Implemented (`@drawdown/plugin-icons`) |
| Inline label icons, group icons, async loaders, Mermaid import     | Deferred                               |

## 6. Non-goals

- Parsing or importing Mermaid syntax.
- A general Asset Registry beyond this first icon/image slice.
- Per-node presentation overrides, View/Element style overrides or ViewState.
- Treating icon packs as a core dependency or fetching them at render time.
- Reproducing every Mermaid shape or diagram type.
