# Drawdown icon and image assets · V1.9 specification

- Version: 0.1
- Status: Accepted (consistent with `packages/icons`, `packages/theme`, `packages/layout`, `packages/renderer`, `packages/pipeline` and `packages/extensions`)
- Related: [RFC 0008 · Icons and media assets](../rfc/0008-icons.md), [V1.4 theme DSL](theme-dsl.md), [V1 IR](ir.md), [V1.8 extension manifest](extension-manifest.md), [V1.1 incremental scene rendering](incremental-rendering.md)

This specification defines how a node carries an icon or an image, how a Theme
presents it, how it participates in layout and how it reaches the Scene and the
SVG. Icons and images are **content references**; they are not paint tokens and
they do not carry coordinates or colors.

## 1. Scope

Goals:

- Let a node name an icon (`pack:name`) or an image URL without adding a shape
  keyword or a new grammar production.
- Keep presentation in the Theme: frame shape, size, label position, image fit.
- Resolve Iconify JSON packs supplied by the caller, an extension manifest or
  the CLI; never fetch at render time.
- Keep rendering deterministic and safe: icon bodies are converted through an
  allow-list, image URLs are validated, and invalid input degrades to a
  documented placeholder.
- Keep documents without icons byte-identical.

Non-goals:

- Mermaid syntax or importers; no `mermaid` dependency.
- Inline icons in label text (`fa:fa-user`) and rich-text label spans.
- Per-node `form` / `position` / `size`; these are Theme tokens.
- Group icons, relationship icons and icon-inside-shape composition.
- TreeView / Kanban / Mindmap diagram types and their file-extension maps.
- Async icon pack loaders or network access inside the renderer.

## 2. Authoring

`icon` and `image` are ordinary properties in an existing node property block.
The grammar, CST, formatter and parser are unchanged.

```draw
graph "Cloud" {
  api: service "API" { icon: "drawdown:server" }
  db: database "DB" { icon: "drawdown:database" }
  shot: node "Preview" { image: "https://example.com/preview.png" }
  iconOnly: service "" { icon: "drawdown:server" }
  plain: service "Plain" { icon: "none" }
}
```

- `icon` is a string matching `none` or `pack:name`; max length 128.
- `image` is a string URL; max length 100000.
- `name: ""` hides the label; the node is an icon or image without text.
- `icon: "none"` suppresses a type icon and keeps the ordinary type shape.
- `image` wins over `icon`; declaring both reports `W_ICON_INVALID`.

The property schema is part of `graph:node` (and therefore every node type that
extends it) and `graph:note`. Draft reports a schema violation as
`W_PROPERTY_INVALID`; Strict makes it an error. A defensive pipeline ignores a
non-string value that still reached a Draft IR and reports `W_ICON_INVALID` at
render time.

## 3. Theme tokens

### 3.1 Type style

| Key            | Value                                 | Default                | Effect                                                     |
| -------------- | ------------------------------------- | ---------------------- | ---------------------------------------------------------- |
| `icon`         | `pack:name`, `none`, `null`           | none                   | Default icon for the type; `null` clears an inherited icon |
| `iconForm`     | `none`, `square`, `circle`, `rounded` | `none`                 | Background frame                                           |
| `iconPosition` | `top`, `bottom`                       | `bottom`               | Label above or below the asset                             |
| `iconSize`     | finite number > 0                     | `geometry.iconSize`    | Glyph square side                                          |
| `imageWidth`   | finite number > 0                     | `geometry.imageWidth`  | Image box width                                            |
| `imageHeight`  | finite number > 0                     | `geometry.imageHeight` | Image box height                                           |
| `imageFit`     | `contain`, `stretch`                  | `contain`              | `preserveAspectRatio` policy                               |

### 3.2 Geometry

| Token          | Default | Validation | Effect                                         |
| -------------- | ------- | ---------- | ---------------------------------------------- |
| `iconSize`     | 48      | > 0        | Glyph square side                              |
| `iconPadding`  | 6       | ≥ 0        | Room around the glyph inside a frame, per side |
| `iconLabelGap` | 6       | ≥ 0        | Gap between the asset box and its label band   |
| `imageWidth`   | 80      | > 0        | Default image box width                        |
| `imageHeight`  | 80      | > 0        | Default image box height                       |

Icon and image tokens are **layout-affecting**. A theme that declares any of
them is not a paint-only theme: changing a resolved size, form or label
presence recomputes the Layout. A change to only `reference`, `href`,
`position` or `fit` reuses the Layout and patches the Scene.

### 3.3 Resolution precedence

For each visible node:

1. a non-`none` `image` property → image node (an icon property alongside it is
   a conflict);
2. a non-`none` `icon` property → icon node;
3. `icon: "none"` → no asset; ordinary shape;
4. the resolved Theme's type `icon` (unless `null` or `none`) → icon node;
5. otherwise → ordinary node.

Presentation is resolved from the type style, then the Theme geometry:
`iconForm ?? "none"`, `iconPosition ?? "bottom"`,
`iconSize ?? geometry.iconSize`, `imageWidth/Height ?? geometry.*`,
`imageFit ?? "contain"`.

## 4. Layout

For an icon with requested glyph size `s`, padding `p`, and label band
`labelH = max(round(fontSize * 1.5), 18)`:

```
frame = form === "none" ? s
      : form === "circle" ? round(s * sqrt(2) + 2p)
      : round(s + 2p)
boxW = boxH = frame
```

For an image: `boxW = imageWidth`, `boxH = imageHeight`.

With a non-empty label:

```
nodeW = max(boxW, round(measureText(label, fontSize) + 8))
nodeH = boxH + iconLabelGap + labelH
```

Without a label the node is exactly the asset box. Asset nodes bypass
`minNodeWidth` and `nodeHeight`; ordinary nodes keep the V1 geometry. `position`
does not change the box: `bottom` puts the label below the box, `top` above it.

Edges attach to the node rectangle. For a circle frame the rectangle is the
frame's bounding square; the edge does not yet follow the circle arc.

## 5. Scene and SVG

Scene objects:

- `node:<id>` — the frame (`rect` for square/rounded, `ellipse` for circle), only
  when `form !== "none"`.
- `icon:<id>` — the glyph, at the glyph square inside the frame; carries the
  resolved `IconGlyph` and the text color as `color`.
- `image:<id>` — a valid image, with `href` and `preserveAspectRatio`
  (`xMidYMid meet` for `contain`, `none` for `stretch`).
- `image-placeholder:<id>` — a dashed rectangle when the URL is rejected.
- `label:<id>` — the label text band; omitted for an empty label.

The glyph is `{ viewBox, nodes, simplified }`. Each node is one of `g`, `path`,
`rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`,
with checked presentation attributes. The SVG backend writes attributes in
sorted order and scales the view box into the glyph square. A framed glyph is
`aria-hidden`; an unframed glyph carries the node's accessible label.

## 6. Security

Icon bodies are untrusted data. The converter:

- keeps only the allowed elements and attributes;
- drops `defs`, gradients, patterns, masks, `clipPath`, `symbol`, `use`,
  `image`, `style`, `foreignObject`, scripts, animation and links;
- converts a `url(…)` paint to `currentColor` and reports the icon as
  simplified;
- validates path data, point lists, transforms, colors, numeric attributes and
  enums;
- limits body size (100 KB), depth (16), open elements (256) and node count
  (2000).

Image URLs must be absolute. Allowed: `https:`, `http:` (unless external images
are disabled) and `data:image/png|jpeg|gif|webp;base64,…`. Rejected:
`javascript:`, `vbscript:`, `file:`, SVG data URLs, relative paths, control
characters and over-long URLs. The renderer never fetches an image; it embeds
the URL. The CLI flag `--no-external-images` rejects http(s) and keeps embedded
data images.

## 7. Diagnostics

| Code                   | Severity               | Cause                                                                           |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------- |
| `W_PROPERTY_INVALID`   | warning / Strict error | `icon` or `image` violates the property schema                                  |
| `W_ICON_INVALID`       | warning                | a non-string property value, both icon and image, or an invalid theme reference |
| `W_ICON_UNKNOWN`       | warning                | no pack or icon resolves; the unknown glyph is drawn                            |
| `W_ICON_SIMPLIFIED`    | warning                | the converter dropped or repainted drawing content                              |
| `W_IMAGE_INVALID`      | warning                | the URL was rejected or external images are disabled                            |
| `E_EXTENSION_INVALID`  | error                  | an extension icon pack file is invalid                                          |
| `E_EXTENSION_CONFLICT` | error                  | an extension registers a duplicate pack name                                    |

Render warnings are non-fatal, deduplicated per render by code and message, and
carry the source span of the element when the compiler recorded one. `present`
and `PipelineSession` return them as `warnings`.

## 8. Packs and extensions

- `IconifyJSON` packs are validated by `parseIconPack`; icons, aliases, pack and
  icon dimensions, rotation and flips are resolved. Names are looked up as own
  properties only.
- `createIconRegistry(packs)` is synchronous. There is no async loader in the
  render path; the caller preloads packs.
- The CLI accepts `--icon-pack <name>=<path>` (repeatable). A duplicate name is
  an error.
- An extension manifest may declare `provides.iconPacks: [{ name, path }]`.
  Paths stay inside the package; a duplicate name or invalid pack fails the
  extension transaction.
- `@drawdown/plugin-icons` is an optional declarative package that ships the
  `drawdown` pack and the `icons` theme. No core package depends on it.

## 9. Determinism and incremental invariants

- The same source, registry, packs and Theme produce the same Layout, Scene and
  SVG. The renderer does not read time, randomness or the network.
- The geometry key includes the five geometry tokens plus an asset geometry
  subset: `kind`, `form`, icon size or image width/height. It excludes
  `reference`, `href`, `position` and `fit`.
- A relayout recomputes `LayoutNodeAsset` from the current intent; a reused
  layout never carries a stale asset box.
- A `reference` or `href` edit reuses the Layout and patches the Scene. An
  `iconForm`, size or label-presence edit recomputes the Layout.
- Icons and packs are fixed for the lifetime of a `PipelineSession`.

## 10. Limits and implementation status

- No group icons, relationship icons, inline label icons, per-node presentation
  overrides, async loaders or Mermaid import.
- A circle frame's edge attachment is rectangular, not circular.
- Gradient-heavy icon packs render simplified; the warning names the icon.
- An unresolved icon keeps its declared size, so pack availability never changes
  the Layout.

| Item                                            | Status                          |
| ----------------------------------------------- | ------------------------------- |
| Node `icon` / `image` properties and schema     | Implemented                     |
| Iconify JSON resolution and sanitization        | Implemented (`@drawdown/icons`) |
| Theme icon tokens and asset geometry            | Implemented                     |
| Layout asset boxes and geometry key             | Implemented                     |
| Scene icon/image objects and SVG backend        | Implemented                     |
| Render warnings and source spans                | Implemented                     |
| CLI `--icon-pack`, `--no-external-images`       | Implemented                     |
| Extension `provides.iconPacks`                  | Implemented                     |
| `@drawdown/plugin-icons` basic pack and theme   | Implemented                     |
| Inline label icons, group icons, Mermaid import | Deferred                        |
