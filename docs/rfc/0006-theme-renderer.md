# RFC 0006 · Theme and rendering

- Status: Accepted (V1 implements built-in themes + SVG; V1.3 adds the declarative Theme DSL; V1.4 adds opt-in geometry tokens)
- Stage: sixth stage of the design conversation
- Corresponding decisions: T-001 … T-022
- Implementation: `packages/theme/src/*`, `packages/renderer/src/*`

## 1. Theme is a semantic visual mapping

Theme is not a set of color variables; it answers:

> What visual object should the semantic type `service`, the Trait `critical`, or the relationship type `directed-edge` become?

So Theme contains:

- Design Token (raw values)
- Semantic Mapping (Type → Component/Shape/style)
- Shape Registry
- Style inheritance and variants
- Component Slots
- Geometry Token (corner radius, spacing, font size)
- Visual description independent of the Renderer

The same model under different themes can produce three visuals — technical documentation, a slide deck, a whiteboard sketch — while the model's identity stays unchanged.

## 2. Token system

Tokens fall into four categories:

| Type      | Example                     | Purpose                 |
| --------- | --------------------------- | ----------------------- |
| Primitive | `#3b82f6`, `13`             | Raw values              |
| Semantic  | `color.accent`, `font.body` | Semantic alias          |
| Component | `card.radius`               | Internal to a Component |
| Geometry  | `node.minWidth`             | Available to Layout     |

Tokens are independent of CSS: CSS is merely the output carrier for the SVG/HTML backends, not the source of truth.

## 3. Style resolution

Deterministic precedence (low to high):

1. Renderer Defaults
2. Base Theme
3. Type Mapping
4. Trait Rules
5. Variant Rules
6. View Overrides
7. Element Overrides

Runtime states (hover / selected / focused) are a separate State Overlay:

- they change paint style only;
- they do not change size or padding;
- otherwise every selection would trigger a layout recompute.

V1 implements 1–4. V1.3 adds declarative theme overlays on top of the built-in themes: type paint, Trait accents, edge and group paint, and shape mapping. V1.4 adds an explicit `geometry` object for font size, spacing, padding and node sizing; layout-relevant tokens resolve before layout. There are still no View/Element Overrides and no state overlay; the full contract is in the [theme DSL specification](../spec/theme-dsl.md).

## 4. Geometry style and paint style are separate

They must stay separate:

- Geometry style: size, padding, font size, corner radius — affects Layout.
- Paint style: fill, stroke, shadow, opacity — does not affect Layout.

This constraint guarantees “a theme swap does not reflow and a selection does not deform”.

V1.4 makes the split explicit in the DSL: `geometry` carries `fontSize`, `labelFontSize`, `nodeGap`, `layerGap`, `padding`, `groupPadding`, `groupTitleHeight`, `minNodeWidth` and `nodeHeight`, and only those tokens can move the Layout. `shape`, `radius`, `strokeWidth`, `dash` and colors stay paint-only so existing documents keep their geometry.

## 5. Shape Registry

Shapes are extensible resources, not an enum:

- Built-in: `rounded-rect`, `rect`, `person`, `cylinder`, `queue`, `external`, `note`, `diamond`.
- The built-in `default` theme maps six of them; a declared theme may map any node type to any of the eight. The registry's shape hint is used when neither the base theme nor the declared theme sets a shape.
- Shape Definition describes the path/component contract and the geometry contract (minimum size, text area).
- Component is not the same as Shape: Component is a visual component with slots and semantics, Shape is a geometry primitive.

V1 has no Component / Slot; node text is drawn directly, centered.

## 6. Scene Graph

A Renderer-independent visual intermediate representation:

```ts
interface SceneObject {
  id: string; // scene id
  kind:
    | "group"
    | "rect"
    | "ellipse"
    | "cylinder"
    | "diamond"
    | "note"
    | "path"
    | "text";
  bounds: Rect;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  dash?: number[];
  text?: string;
  textColor?: string;
  fontSize?: number;
  points?: Point[];
  marker?: "end" | "both" | "none";
  semanticId?: string;
  a11y?: { role: string; label: string };
}
```

- Scene ID and Semantic ID are separate: `node:api` is the scene object, `api` is the semantic id.
- A Scene carries no business semantics, only the information needed to draw.
- Incremental rendering is implemented with a Scene Patch and stable Scene IDs: the Scene is built deterministically, unchanged objects keep their identity, and the patch reports added, updated and removed ids plus the final z-order. The SVG backend still serializes the whole Scene. See the [incremental scene rendering specification](../spec/incremental-rendering.md).

## 7. Renderer backends

| Backend      | Role                                       | Status                        |
| ------------ | ------------------------------------------ | ----------------------------- |
| SVG          | Documentation, export, accessibility first | The only implementation in V1 |
| Canvas       | Large-scale interaction, performance       | Deferred                      |
| HTML Overlay | Rich text, forms, interactive components   | Deferred                      |

Hybrid Rendering is recommended: Canvas/SVG for static graphics, HTML Overlay for richly interactive nodes. V1 starts SVG-first.

The Renderer owns no business state; `render(scene) → string` is a pure function, which guarantees determinism.

## 8. Accessibility

Accessibility enters the Scene Graph rather than being patched in at the end:

- Each object can carry `a11y.role` and `a11y.label`.
- The Renderer emits `role`, `aria-label`, `data-semantic-id`.
- The top-level SVG has `<title>` and `<desc>`.
- Future keyboard navigation, focus management, and screen-reader order belong to the interaction runtime.

## 9. Export and determinism

- Export is a separate API: SVG, PNG/WebP, PDF, JSON.
- SVG is the V1 export format.
- Deterministic rendering requires: same input + same theme → byte-identical output; no time, random numbers, or locale-dependent formatting.
- Numbers are uniformly rounded to 2 decimal places.

## 10. V1 implementation status

| Item                                                    | Status                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------ |
| Built-in `default` and `blueprint` themes               | Implemented                                                        |
| Type → Shape/color mapping                              | Implemented                                                        |
| Declared Theme DSL, inheritance and selection           | Implemented (V1.3, [spec](../spec/theme-dsl.md))                   |
| Theme geometry tokens (font size, spacing, node sizing) | Implemented (V1.4, [spec](../spec/theme-dsl.md))                   |
| Trait emphasis (critical/deprecated/externally-visible) | Implemented (changes stroke/dash)                                  |
| Scene Graph + semanticId + a11y                         | Implemented                                                        |
| Incremental Scene Patch + stable Scene ID               | Implemented (`patchScene`, `PipelineSession.scene`)                |
| SVG Renderer                                            | Implemented (including arrow markers, grouping, label backgrounds) |
| Icon / image asset nodes (V1.9)                         | Implemented (node properties + type tokens; see RFC 0008)          |
| Component / Slot / general Asset Registry               | Deferred (icons/images are the first asset slice)                  |
| Canvas / HTML Renderer                                  | Deferred                                                           |
| Export API                                              | Deferred                                                           |

## 11. Known limitations

- Text measurement is approximate; SVG visual widths may differ slightly across font environments.
- Long labels do not wrap and are not truncated; node width is estimated for a single line. `nodeHeight` is fixed and must be paired with a larger `fontSize` manually.
- Edge label backgrounds are simple rectangles that do not avoid collisions.
- There are two built-in themes. Declared themes support paint and opt-in geometry tokens; per-view selection, per-element overrides and `ViewState` remain deferred.
