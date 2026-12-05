# Declarative extensions · V1.8 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/extensions` and the CLI)
- Corresponding decisions: E-001, E-002, E-006, E-012, E-018, V-019
- Related: [RFC 0007 extensions and AI protocol](../rfc/0007-extensions-ai.md), [V1.1 property schema](property-schema.md), [V1.4 theme DSL](theme-dsl.md), [V1 IR](ir.md)

This specification defines declarative extension loading: a host reads an
extension package's `package.json` manifest, validates the vocabulary and theme
files it provides, and composes them into the `CapabilityRegistry` and the
theme set used by compilation and rendering. Extensions are data. The compiler
still depends only on the injected registry and never imports an extension.

## 1. Purpose

The five-layer core is complete for a single document. The next ecosystem step
is letting a third party add types, traits, property schemas and themes without
changing the core syntax or the compiler. RFC 0007 already defines the package
manifest, the extension kinds, the version handshake and the trust boundary;
the repository had the registry injection point but no host loader.

This specification closes that gap for the declarative half: vocabularies,
themes and icon packs. Code extensions — renderers, layout engines, importers,
exporters — and the sandbox remain deferred.

## 2. Scope

Goals:

- One extension unit is an npm package with a `drawdown` field in
  `package.json`.
- A manifest can provide vocabulary JSON files, theme JSON files and Iconify
  JSON icon packs.
- The host loads extensions explicitly, validates them, and composes a single
  `CapabilityRegistry` plus lists of `ThemeSpec` and `IconPack` values.
- An extension is all-or-nothing: a failed vocabulary, theme or icon pack never
  leaves a partial registration behind.
- Incompatible extensions are skipped with a warning; a requested extension that
  cannot be loaded is an error.
- Loading is deterministic and path-confined. No code from the extension runs.
- Existing documents, diagnostics, goldens and byte output are unchanged when
  no extension is requested.

Non-goals:

- Code extensions: renderer, layout engine, importer, exporter, component.
- A sandbox, permissions enforcement or Worker execution.
- Automatic discovery by scanning dependencies; only explicit specifiers load.
- Extension-provided shapes, components, renderers or layout engines. Icon
  packs are the first asset kind; a general asset registry remains deferred. A
  manifest may declare other provide kinds, but they warn and are ignored.
- Document themes extending extension themes, or document theme keys naming a
  namespaced type. Both are future work.
- Per-view themes, `ViewState` or the interactive runtime.
- Changing the DSL, the CST, the Typed IR, the Layout or the Scene Graph.

## 3. Terms

| Term            | Meaning                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| Extension       | A package whose `package.json` has a `drawdown` manifest.                                            |
| Manifest        | The `drawdown` field: API version, id, engines and provide lists.                                    |
| Vocabulary      | A JSON document with a prefix, types, traits and optional property schemas.                          |
| Extension theme | A JSON theme option object, named by the manifest, parsed by the existing theme collector.           |
| Icon pack       | An Iconify JSON icon set, named by the manifest, validated by `@drawdown/icons`.                     |
| Host            | The environment that resolves specifiers and reads files. The CLI provides the Node host.            |
| Transaction     | One extension's vocabularies commit only if every vocabulary in it validates and registers.          |
| Incompatible    | `apiVersion` or `engines.drawdown` does not match the host; the extension is skipped with a warning. |

## 4. Public API

`@drawdown/extensions` exports a small, host-agnostic surface:

```ts
import {
  DEFAULT_HOST_VERSION,
  EXTENSION_API_VERSION,
  loadExtensions,
  type ExtensionHost,
  type ExtensionLoadOptions,
  type ExtensionLoadResult,
} from "@drawdown/extensions";

const host: ExtensionHost = {
  resolve(specifier) {
    return { root: "/abs/path/to/extension", packageJson };
  },
  readJson(root, relativePath) {
    return JSON.parse(readFileSync(join(root, relativePath), "utf8"));
  },
};

const result = loadExtensions(host, ["@acme/drawdown-aws"], {
  hostVersion: "0.1.0",
  apiVersion: "0.1",
});

result.registry; // composed CapabilityRegistry
result.themes; // extension ThemeSpec[]
result.iconPacks; // extension IconPack[]
result.loaded; // metadata for each accepted extension
result.diagnostics; // core Diagnostic[]
```

`loadExtensions` is synchronous, matching the synchronous compiler. The host
owns all I/O and resolution; the loader never touches the file system, the
network or `import()`.

`ExtensionLoadOptions.base` lets a host start from a custom registry. Without
it the loader starts from the built-in core and graph vocabularies.

## 5. Package manifest

```json
{
  "name": "@acme/drawdown-aws",
  "version": "0.1.0",
  "drawdown": {
    "apiVersion": "0.1",
    "id": "acme.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "themes": [
        { "name": "aws-console", "path": "./themes/aws-console.json" }
      ],
      "iconPacks": [{ "name": "aws", "path": "./icons/aws.json" }]
    }
  }
}
```

- `apiVersion` is required and must equal the host's extension API version.
- `id` is required and unique in one load.
- `engines.drawdown` is optional. When present it is matched against the host
  release (`0.1.0` for this repository).
- `provides.vocabularies` is a list of package-relative JSON paths.
- `provides.iconPacks` is a list of `{ name, path }` objects. `name` overrides
  the pack's own prefix; the file must be valid Iconify JSON. Paths stay inside
  the package, and a duplicate pack name is `E_EXTENSION_CONFLICT`.
- `provides.themes` is a list of `{ name, path }` objects. The name is declared
  in the manifest, not inside the theme file.
- `permissions` is accepted as a string array for forward compatibility but is
  not enforced in this version; there is no code to sandbox.
- Unknown `provides` keys (`shapes`, `components`, `renderers`, `layouts`,
  `importers`, `exporters`) produce `W_EXTENSION_UNSUPPORTED` and are ignored.
- Provide paths must be relative and stay inside the package root; absolute
  paths and `..` segments are rejected.

## 6. Vocabulary files

```json
{
  "prefix": "aws",
  "uri": "https://example.com/drawdown/vocabularies/aws",
  "version": "0.1.0",
  "types": [
    {
      "id": "aws:lambda",
      "extends": "graph:node",
      "capabilities": [],
      "shape": "rounded-rect",
      "description": "A serverless function.",
      "schema": {
        "properties": {
          "runtime": { "type": "string" },
          "memory": { "type": "integer", "minimum": 0 }
        }
      }
    }
  ],
  "traits": [{ "id": "aws:managed", "description": "Managed by the provider." }]
}
```

Rules:

- `prefix` is an identifier and must not collide with a built-in or another
  loaded prefix.
- Every type and trait id must be `prefix:name`; the name may use dots.
- `extends` is resolved after the whole vocabulary is read, so a type may
  extend a later sibling. It may be written as a colon form (`graph:node`) or a
  dotted/unprefixed form, which is canonicalized.
- `capabilities` is a subset of `container`, `connectable`, `labelable`,
  `annotation-target` and `port`; the default is empty.
- `schema` is the V1.1 property-schema subset and is validated at load time
  with `assertPropertySchema`. Inheritance and traits keep composing at
  compile time.
- `shape` is a string. Loading does not restrict it to the current shape
  registry; the renderer keeps its existing fallback.
- Type and trait ids are unique across the base registry and all loaded
  vocabularies. A duplicate is `E_EXTENSION_CONFLICT`.
- The loader fills `vocabulary` on every definition from `prefix`; extension
  authors do not repeat it.

## 7. Theme files

```json
{
  "extends": "default",
  "background": "#f8fafc",
  "geometry": { "nodeGap": 28 },
  "types": {
    "aws:lambda": { "fill": "#fef3c7", "stroke": "#b45309" },
    "aws:s3": { "fill": "#e0f2fe", "stroke": "#0369a1" }
  },
  "traits": { "aws:managed": { "stroke": "#db2777" } }
}
```

- A theme file is a theme option object, the same shape as the body of a
  `theme "Name" { ... }` block. The manifest supplies the name.
- The loader reuses `collectThemes` from `@drawdown/theme`, so paint and
  geometry validation, inheritance, cycle detection, reserved built-in names
  and duplicate detection are identical to document themes.
- Extension theme type and trait keys are JSON strings, so a namespaced key
  such as `aws:lambda` is writable. A document theme block still cannot write
  that key, because its keys are identifiers.
- Extension themes may extend a built-in theme or another extension theme.
  Document themes cannot extend an extension theme in this version.
- Invalid theme values are warnings and are dropped, as in Draft mode. A
  duplicate name or a reserved built-in name is an error and the offending
  theme is skipped; a cycle or an unknown base is reported as a warning and
  falls back to `default` where possible.
- When a document theme and an extension theme share a name, the document theme
  is found first by the CLI. This collision is not diagnosed; it is a documented
  limit.

## 8. Host interface and CLI

The host interface is intentionally minimal:

```ts
interface ExtensionHost {
  resolve(
    specifier: string,
  ): { root: string; packageJson: unknown } | undefined;
  readJson(root: string, relativePath: string): unknown;
}
```

The CLI implements it with Node file system and module resolution:

- A path-like specifier (`.`, `..`, `./`, `../`, an absolute path, or any
  existing local directory with a `package.json`) resolves locally.
- Any other specifier resolves through `createRequire` from the current working
  directory; the package root is the nearest `package.json` above the resolved
  entry.
- `readJson` rejects absolute paths and paths that escape the package root.

The command line flag is repeatable:

```bash
drawdown build diagram.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

drawdown schema --extension examples/extensions/aws
```

`--extension` is accepted by `build`, `apply`, `check`, `ir` and `schema`.
`fmt` does not load extensions. Extension diagnostics are printed before
document diagnostics. Any error diagnostic from loading makes the command exit
with 1; warnings print and the command continues.

## 9. Loading pipeline

1. Resolve the specifier and read `package.json`.
2. Validate the `drawdown` manifest. `apiVersion` and `engines` decide
   compatibility.
3. Check the extension id against the already loaded ids.
4. Read and validate every provided vocabulary into a staging list. Each
   candidate registry is built from the base, the committed extensions and the
   staged vocabularies; a failure discards the whole extension.
5. Commit the staged vocabularies and the composed registry.
6. Read every provided theme file into a theme entry.
7. After all extensions, collect all theme entries with one `collectThemes`
   call so inheritance and duplicate names work across extensions.
8. Return the registry, theme specs, loaded metadata and diagnostics.

Because theme collection happens after vocabulary composition, an extension
theme can style a type from the same extension or from an earlier extension.
A theme validation failure (a duplicate name, an invalid value, an unknown
base) does not remove committed vocabularies; it removes or falls back the
affected theme. A theme file that cannot be read or is not a JSON object fails
the extension transaction together with its vocabularies.

## 10. Version compatibility

`apiVersion` is an exact match against `EXTENSION_API_VERSION` (`0.1`).

`engines.drawdown` supports a documented subset:

| Form                      | Meaning                                                |
| ------------------------- | ------------------------------------------------------ |
| omitted, `*`, `x`, `X`    | any host version                                       |
| `0.1.0`                   | exact version                                          |
| `0.1`                     | `>=0.1.0 <0.2.0`                                       |
| `>=`, `>`, `<=`, `<`, `=` | comparators; partial versions expand to the next minor |
| `^0.1.0`, `^0.0.3`, `^0`  | caret ranges with 0.x rules                            |
| `~0.1.0`                  | `>=0.1.0 <0.2.0`                                       |
| space-separated tokens    | conjunction                                            |
| `a                        |                                                        | b`  | union |

Prerelease versions sort below the same release. A range without a prerelease
does not accept a prerelease version. Hyphen ranges and other syntax are
rejected with `E_EXTENSION_INVALID`. The supported forms are part of this
specification; a future version may widen them.

## 11. Diagnostics

| Code                                 | Severity | Trigger                                                                                                                                    |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `E_EXTENSION_INVALID`                | error    | missing package or file, invalid JSON, invalid manifest or vocabulary shape, invalid schema, unknown `extends`, path escape, invalid range |
| `E_EXTENSION_CONFLICT`               | error    | duplicate extension id, prefix, type id or trait id                                                                                        |
| `W_EXTENSION_INCOMPATIBLE`           | warning  | `apiVersion` or `engines.drawdown` does not match; the extension is skipped                                                                |
| `W_EXTENSION_UNSUPPORTED`            | warning  | a provide kind this version does not support; it is ignored                                                                                |
| `E_DUPLICATE_THEME`                  | error    | an extension theme reuses a built-in or another theme name                                                                                 |
| `W_THEME_INVALID`                    | warning  | an invalid theme value, unknown base or cycle; the value or theme falls back                                                               |
| `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT` | warning  | a theme references a type or trait that is not registered                                                                                  |

Extension diagnostics carry a `path` (the manifest, vocabulary or theme file)
but no source line; they are file-level. Document diagnostics keep their spans.

## 12. Security and determinism

- Extensions are JSON data. The loader never evaluates code, imports a module
  or accesses the network.
- Provide paths are confined to the package root. The CLI host rejects
  absolute paths and `..` segments even if the loader already checked.
- Theme strings remain paint values and are escaped by the SVG backend; an
  extension cannot add elements, attributes or scripts.
- Load order is specifier order; vocabulary order is `provides` order; theme
  order is manifest order. Diagnostics preserve that order.
- Loading the same specifiers twice produces the same registry manifest, theme
  specs and diagnostics; there is no time, randomness or locale dependence.

## 13. Limits

- Declarative only: no shapes, components, renderers, layout engines, importers
  or exporters are loaded.
- No automatic discovery, no dependency resolution between extensions. A later
  extension can extend an earlier extension type because load order is
  explicit; the loader does not topologically sort.
- No sandbox or permission enforcement because there is no code.
- Document themes cannot extend extension themes; document theme keys cannot
  address namespaced types. Use the extension theme or its JSON as the styling
  surface.
- A document theme and an extension theme with the same name are not
  diagnosed; the document theme wins in the CLI.
- Extension theme values use the same shape and validation as document themes,
  including the current geometry token set and built-in shape names.
- Extension vocabularies cannot override built-in types or capabilities; a
  conflict skips the extension.
- The CLI host resolves package names from the process working directory; there
  is no project-root discovery yet.

## 14. Worked example

The repository ships a fixture at `examples/extensions/aws`:

- `package.json` declares `id: "examples.aws"`, one vocabulary and one theme.
- `vocabularies/aws.json` adds `aws:lambda`, `aws:s3`, `aws:sqs` and
  `aws:managed`.
- `themes/aws-console.json` styles those types and the trait.
- `aws.draw` uses the extension types.

```bash
pnpm exec drawdown build examples/extensions/aws/aws.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

pnpm exec drawdown schema --extension examples/extensions/aws
```

Without `--extension`, the same document compiles in Draft with
`W_UNKNOWN_TYPE` and `W_UNKNOWN_TRAIT` warnings and renders with fallback
shapes. With `--strict` it is invalid. With the extension it is valid and the
SVG uses the declared fills and trait accent.

## 15. Tests and acceptance

- `test/extensions/version.test.ts`: the supported range subset, partial
  versions, prereleases, invalid ranges.
- `test/extensions/manifest.test.ts`: valid load, missing manifest, incompatible
  API/engine, duplicate ids/prefixes/types, unknown inheritance, invalid
  schema, path escape, unsupported provide kinds, transactional rollback,
  cross-extension inheritance, determinism.
- `test/extensions/theme.test.ts`: namespaced type and trait styling, inheritance,
  duplicate and reserved names, unknown types, invalid values, unknown bases.
- `test/cli/extension.test.ts`: build with and without an extension, strict
  checking, `schema`, `ir`, `apply`, repeatable flags, missing and incompatible
  extensions, theme listing.
- `test/docs/pages.test.ts`: this specification exists in both locales.

Acceptance: `pnpm typecheck`, `pnpm test`, `pnpm exec vp check` and
`pnpm build` are green; the existing 499 tests and golden SVGs are unchanged;
without `--extension` every command behaves as before.

## 16. Implementation status

| Item                              | Status                              |
| --------------------------------- | ----------------------------------- |
| Package manifest and validation   | Implemented (`packages/extensions`) |
| Vocabulary composition            | Implemented                         |
| Extension themes                  | Implemented                         |
| Extension icon packs              | Implemented (V1.9)                  |
| Node host and `--extension` CLI   | Implemented                         |
| `apiVersion` and `engines` subset | Implemented                         |
| Diagnostics and failure isolation | Implemented                         |
| Auto-discovery                    | Deferred                            |
| Shapes / components / renderers   | Deferred                            |
| Sandbox and permissions           | Deferred (no code extensions yet)   |
| MCP server and LSP                | Deferred                            |
