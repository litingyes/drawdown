<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Icons and images

An icon or image is a **content reference**, not paint. A node writes
`icon: "pack:name"` or `image: "url"`; the Theme decides the frame, the size
and whether the label sits above or below it. The model stays free of colors,
coordinates and shape keywords.

Mermaid's icon capabilities and the deliberate differences are analysed in
[RFC 0008](/rfc/0008-icons); the normative contract is the
[V1.9 icon and image asset specification](/spec/icon-assets).

## A node can carry an icon

<ExampleCard id="icon-node" :example="data.examples['icon-node']" />

The source writes a `pack:name` reference. The example page loads the basic
`drawdown` pack; a name that no pack resolves is drawn as the deterministic
unknown glyph and reported as `W_ICON_UNKNOWN`.

```draw
api: service "API" { icon: "drawdown:server" }
```

`icon: "none"` suppresses an icon that the Theme would otherwise apply, so the
node keeps its type shape.

## Forms and label positions

<ExampleCard id="icon-forms" :example="data.examples['icon-forms']" />

`iconForm` selects the background shape and `iconPosition` puts the label above
or below the icon. Both are Theme tokens, so one model can be rendered as a
bare icon architecture diagram or as framed cards:

| Token          | Values                                | Default   |
| -------------- | ------------------------------------- | --------- |
| `icon`         | `pack:name`, `none`, `null`           | none      |
| `iconForm`     | `none`, `square`, `circle`, `rounded` | `none`    |
| `iconPosition` | `top`, `bottom`                       | `bottom`  |
| `iconSize`     | finite number > 0                     | 48        |
| `imageWidth`   | finite number > 0                     | 80        |
| `imageHeight`  | finite number > 0                     | 80        |
| `imageFit`     | `contain`, `stretch`                  | `contain` |

## Type becomes an icon

<ExampleCard
  id="icon-type-theme"
  :example="data.examples['icon-type-theme']"
/>

A Theme can map every semantic type to an icon, so a model written for one
visual language can be rendered as a cloud architecture without editing the
model:

```draw
theme "Assets" {
  types: {
    database: { icon: "drawdown:database" }
    service: { icon: "drawdown:server" }
  }
}
```

A node's own `icon` wins over the type icon; an image wins over both and reports
a conflict. Icon and image tokens participate in layout, so a theme that adds
them is not paint-only.

## An image is an asset node

<ExampleCard id="icon-image" :example="data.examples['icon-image']" />

`image` accepts `https:`/`http:` URLs and embedded `data:image/png`,
`data:image/jpeg`, `data:image/gif` or `data:image/webp` URLs. SVG data URLs,
`javascript:` and other schemes are rejected. The renderer never fetches: the
URL is embedded, and `--no-external-images` asks the CLI to reject http(s)
references.

## Missing icons still render

<ExampleCard id="icon-missing" :example="data.examples['icon-missing']" />

An unresolved reference is a warning, not a broken document. The node keeps the
declared icon size, the Scene draws the unknown glyph, and the warning names the
reference and the element. The same policy covers invalid image URLs (a dashed
placeholder) and simplified icon bodies (`W_ICON_SIMPLIFIED`).

## Loading packs

The CLI can preload any Iconify JSON file, or an extension can provide packs:

```bash
pnpm exec drawdown build cloud.draw \
  --icon-pack logos=./packs/logos.json \
  --theme icons

pnpm exec drawdown build cloud.draw \
  --extension @drawdown/plugin-icons --theme icons
```

`@drawdown/plugin-icons` is a declarative extension package: it ships the
`drawdown` pack and the opt-in `icons` theme. It is not a dependency of the core
packages, and it carries no Mermaid syntax or Mermaid dependency.
