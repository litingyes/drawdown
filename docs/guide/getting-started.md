# Getting started

Drawdown describes structure with text, and the engine handles layout and visuals. This page gets you from `.draw` to SVG in a few minutes.

## Requirements

- Node.js ≥ 24 (development runs TypeScript directly; building packages is optional)
- pnpm

## Install

```bash
pnpm install
```

## Your first diagram

A valid `.draw` document:

```draw
graph "Order System" {
  customer: person "Customer"
  web: application "Web App"

  backend: group "Backend" {
    api: service "Order API" with critical {
      runtime: "nodejs"
      memory: 1024
    }
    worker: service "Worker"
    db: database "PostgreSQL"
  }

  customer -> web: "places order"
  web -> backend.api: "POST /orders"
  backend.api -> backend.db: "save"
  backend.api -> backend.worker: "enqueue"
  backend.worker -- backend.db: "reads"
}
```

Build it to SVG:

```bash
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg
```

The repository already includes the rendered result: see [order-system.svg](https://github.com/litingyes/drawdown/blob/release/examples/expected/order-system.svg) and [order-system.draw](https://github.com/litingyes/drawdown/blob/release/examples/order-system.draw). More examples under [examples/](https://github.com/litingyes/drawdown/tree/release/examples).

You can also skip the CLI for a moment and open the [Playground](/playground):
it runs the same compiler in the browser and shows the IR, Layout, Scene and
incremental session stats, including the selected view and theme. The
[examples](/examples/) section has a page for each layer.

## CLI commands

| Command                                          | What it does                                                      |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| `pnpm exec drawdown build <file> --out <path>`   | Build to SVG                                                      |
| `pnpm exec drawdown build <file> --view <name>`  | Build a declared named view                                       |
| `pnpm exec drawdown build <file> --theme <name>` | Build with a declared or built-in theme                           |
| `pnpm exec drawdown check <file>`                | Validate only, no output                                          |
| `pnpm exec drawdown fmt <file> --write`          | Format the source                                                 |
| `pnpm exec drawdown ir <file>`                   | Output the Typed IR                                               |
| `pnpm exec drawdown apply <file> --ops <ops>`    | Apply semantic operations and project them back to text           |
| `pnpm exec drawdown schema`                      | Output the machine-readable Capability Manifest (for AI / agents) |

## Development

```bash
pnpm check       # vp check (format + lint + typecheck), then run tests
pnpm test        # node --test test
pnpm typecheck   # tsc --noEmit, as a cross-check for tsrs
```

## Next steps

- [Examples](/examples/): a compiled example for every landed feature
- [Playground](/playground): edit and inspect a document in the browser
- [Documentation guide](/guide/): the full design corpus and its reading order
- [V1 grammar spec](/spec/grammar)
- [V1.1 text projection spec](/spec/text-projection)
- [Roadmap](/roadmap)
