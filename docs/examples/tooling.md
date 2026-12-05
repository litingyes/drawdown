<script setup>
import { data } from "../.vitepress/examples/examples.data.ts";
import {
  CST_SAMPLE,
  FORMAT_SAMPLE,
} from "../.vitepress/examples/tooling.ts";
</script>

# Tooling

Drawdown runs its TypeScript sources directly in development, tests and the
docs site. The packages also have an opt-in ESM build with declarations and
source maps; `vp pack` is Vite+'s tsdown integration, configured by the `pack`
block in `vite.config.ts`. The CLI is the same compiler and renderer the
Playground uses.

## CLI

| Command                                        | What it does                                           |
| ---------------------------------------------- | ------------------------------------------------------ |
| `pnpm exec drawdown build <file> --out <path>` | Compile to SVG                                         |
| `pnpm exec drawdown check <file>`              | Validate only                                          |
| `pnpm exec drawdown fmt <file> --write`        | Format the source                                      |
| `pnpm exec drawdown ir <file>`                 | Print the Typed IR                                     |
| `pnpm exec drawdown apply <file> --ops <json>` | Apply semantic operations and print the projected text |
| `pnpm exec drawdown schema`                    | Print the capability manifest                          |

## Packages

`pnpm -r build` writes `dist/index.js`, `dist/index.d.ts` and source maps for
every package. Inside the workspace `exports` keeps resolving `src`;
`publishConfig` points `pnpm pack` / `pnpm publish` at the build (and the CLI
`bin` at `dist/index.js`). The build is ESM-only and targets Node 24, matching
`engines`.

```bash
pnpm -r build
pnpm --filter @drawdown/core build -- --watch
```

## Formatting

Formatting is canonical and idempotent: two-space indentation, one statement
per line, fixed clause order, double-quoted strings. Comments are kept before
their statements.

<FormatCompare
  :before="FORMAT_SAMPLE.before"
  :after="FORMAT_SAMPLE.after"
/>

`format(format(x)) === format(x)` is a test invariant. A file with syntax
errors is refused rather than partially formatted.

## Lossless CST

The parser exposes a CST that keeps every byte, including comments,
whitespace and semicolons. `printCst(parse(x).cst)` returns the original text
exactly. The AST is a semantic view on top; the CST is what the editor uses for
local splicing.

<CodeBlock :code="CST_SAMPLE" label="source and trivia" />

The round trip is checked for every example and benchmark input, including
CRLF, BOM and malformed documents. This is what makes local edits safe: the
parts that did not change are not reprinted from the AST.

## Capability manifest

`drawdown schema` prints a machine-readable description of the vocabulary:
types, traits, capabilities, shapes, property schemas and limits. An agent can
read it instead of being prompted with the whole language reference.

<TypeTable :manifest="data.manifest" />

```bash
pnpm exec drawdown schema
```

The manifest is generated from the same registry the compiler uses. If a type
is not in the manifest, it is not in the compiler. In the properties column a
`*` marks a required property; a type without a schema accepts any property,
and the built-in graph schemas are open by design.

## Declarative extensions

An extension is an npm package with a `drawdown` field. The host loads it
explicitly with `--extension`; the compiler keeps receiving the same
`CapabilityRegistry` interface.

```json
{
  "drawdown": {
    "apiVersion": "0.1",
    "id": "acme.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "themes": [{ "name": "aws-console", "path": "./themes/aws.json" }]
    }
  }
}
```

```bash
pnpm exec drawdown build examples/extensions/aws/aws.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

pnpm exec drawdown schema --extension examples/extensions/aws
```

Vocabulary files add types, traits and property schemas; theme files use the
same paint and geometry rules as a `theme` block. `schema --extension` includes
the extension vocabulary, so an agent sees the same capabilities the compiler
uses. Extensions are declarative in this version: no shapes, components,
renderers, importers or sandbox. See the [V1.8 specification](/spec/extension-manifest).

## Determinism and tests

- Two renders of the same source are byte-identical.
- `printCst(parse(x).cst) === x` for every input.
- `format(format(x)) === format(x)`.
- A document with syntax errors is refused by `fmt` and `build`.
- The examples in this section are compiled during the docs build.

## What to try

1. Copy a source sample into a file and run `drawdown fmt` on it.
2. Run `drawdown schema` and find the `graph:group` capabilities. `container`
   is what turns an element into a group.
3. Find `graph:service` in the manifest and read its `memory` schema.
4. Run `drawdown ir` on the same file and compare the result with the IR tab
   in the Playground.
