<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
</script>

# Compiler and diagnostics

The compiler turns text into a Typed IR in three possible states. The state is
not just a boolean: an incomplete document is different from an invalid one,
and the difference is visible to editors and agents.

| State        | Meaning                                      | Renderable |
| ------------ | -------------------------------------------- | ---------- |
| `valid`      | Parsed, resolved and validated               | yes        |
| `invalid`    | Errors; the Draft is kept for diagnostics    | no         |
| `incomplete` | Draft has unresolved references (Draft mode) | no         |

Only a `valid` document produces a View, a Layout and a Scene. An invalid or
incomplete document clears the previous presentation; the Playground never
shows a stale diagram.

## A valid document and its IR

<ExampleCard id="compile-valid" :example="data.examples['compile-valid']" />

<IrPanel
  id="compile-valid"
  :example="data.examples['compile-valid']"
/>

The IR is the stable object model: elements, relationships, ends, traits,
properties and annotations. The source map keeps the other direction: from an
object id back to the statement that declared it, and from every endpoint to
the object it resolved to. Text projection uses this map to rewrite only the
statements that changed.

## Recovery keeps a Draft

A parser error does not throw away the file. The parser synchronizes at
statement boundaries and keeps what it already understood; the document is
invalid, but the Draft is still inspectable.

<ExampleCard id="compile-recover" :example="data.examples['compile-recover']" />

<IrPanel
  id="compile-recover"
  :example="data.examples['compile-recover']"
  default-tab="draft"
/>

Two `E_UNCLOSED_BLOCK` diagnostics point at the unclosed blocks. The Draft
still contains the group and the service. A formatter refuses to format this
document; an editor can still show the tree and the diagnostics.

## Draft can be incomplete

Unresolved dotted references are not guessed. Draft mode keeps the reference
unresolved and reports a warning; the document is incomplete, not valid. Strict
mode upgrades the same situation to an error.

<DraftStrictDemo
  id="compile-incomplete"
  :example="data.examples['compile-incomplete']"
/>

This is the distinction that matters for AI editing: an incomplete document
still has a usable structural skeleton, but it must not be rendered as if the
reference existed.

## Unknown types: warning or error

Unknown types and traits are warnings in Draft. The document is still valid and
renders with the fallback style, which is useful while a vocabulary is being
typed. Strict mode turns them into errors.

<DraftStrictDemo
  id="compile-unknown"
  :example="data.examples['compile-unknown']"
/>

Diagnostic codes are stable even when the severity changes:
`W_UNKNOWN_TYPE` and `W_UNKNOWN_TRAIT` are the codes in both modes; Strict
raises the severity rather than inventing new codes. Editors and agents should
match on codes, not message text.

## Typed properties

A Type or Trait in the vocabulary can declare a property schema. The schema is
not written in the document; it belongs to the registry the compiler runs with.
The built-in graph vocabulary types `tags` on `graph:node` and adds
`runtime`, `memory` and `replicas` to `service`. Other properties stay allowed,
so the schema is a contract without closing the record.

<DraftStrictDemo
  id="compile-properties"
  :example="data.examples['compile-properties']"
/>

Draft reports one `W_PROPERTY_INVALID` per violated constraint and keeps the
document `valid`, so the diagram still renders while values are being edited.
Strict raises the same codes to errors and the document becomes invalid. Each
diagnostic names the schema that declared the constraint, for example
``declared by type `graph:service` ``.

The `id` property is reserved and never validated as data. A vocabulary can
close its schema with `additionalProperties: false`; then an unknown property
is `W_PROPERTY_UNKNOWN`, and a missing `required` property is
`W_PROPERTY_REQUIRED`. The supported subset and the composition rules are in
the [property schema specification](/spec/property-schema).

## Parsed but not applied

Some declarations are accepted by the grammar but have no effect in V1:

<ExampleCard id="compile-warnings" :example="data.examples['compile-warnings']" />

- `import "..."` is parsed and reported as `W_IMPORT_UNSUPPORTED`; imports are
  not resolved.
- Unknown `view` options are `W_UNSUPPORTED_VIEW_OPTION`.
- Malformed view selectors or groups are `W_VIEW_INVALID`; Draft keeps the
  valid parts and Strict escalates the warning to an error.

Warnings do not make a document invalid. They are part of the compatibility
surface: a later version can implement the behaviour without breaking the
grammar.

## Theme diagnostics

Themes are applied, but their values are still validated like any other typed
data. An invalid field is reported and ignored; the rest of the theme applies.

<DraftStrictDemo
  id="compile-theme-invalid"
  :example="data.examples['compile-theme-invalid']"
/>

Theme geometry has one spelling: the `geometry` object. A flat `fontSize` is
rejected explicitly, invalid or unknown geometry tokens are reported, and the
same Draft/Strict rule applies. Unsupported shapes, negative widths and
out-of-range opacity are rejected as before. Unknown Type or Trait keys reuse
`W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`. Duplicate names and the reserved
built-in names are errors, so the document does not render at all:

<ExampleCard
  id="compile-theme-duplicate"
  :example="data.examples['compile-theme-duplicate']"
/>

## Layout constraint diagnostics

Constraint items are validated like selectors. A malformed `align` group, an
unknown or relationship target, a self `order` pair or an unknown `pin` side is
`W_VIEW_INVALID`: Draft drops the item and keeps rendering, Strict rejects the
document.

<DraftStrictDemo
  id="compile-constraints-invalid"
  :example="data.examples['compile-constraints-invalid']"
/>

## What to try

Open [the compiler examples](/playground?example=compile-valid) and:

1. Delete a closing brace. The status flips to invalid and the diagram clears.
2. Change `service` to `servce`. Draft still renders with a warning; toggle
   Strict and it becomes invalid.
3. Open the IR tab and find the named edge id (`read`) in the Document.
4. Add an unresolved dotted reference. The status becomes incomplete in Draft.
5. Set `memory` to a string and open Strict. Draft keeps the diagram with
   `W_PROPERTY_INVALID`; Strict rejects the document.
6. Set a theme `background` to a number and open Strict. Draft keeps the rest
   of the theme and warns; Strict rejects the document.
7. Set `geometry: { nodeHeight: 0 }` and open Strict. Draft drops the field and
   keeps the rest; Strict rejects the document.
