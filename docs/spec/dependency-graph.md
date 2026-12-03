# Semantic dependency graph and dirty-region assembly · V1.1 specification

- Version: 0.1
- Status: Accepted (implemented in `packages/compiler`)
- Corresponding RFC: [0004 compiler architecture](../rfc/0004-compiler.md)
- Related: [V1.1 incremental parsing and compilation](incremental.md), [V1.1 syntax tree](syntax-tree.md)

## 1. Purpose

The incremental session in [incremental.md](incremental.md) reuses syntax and patches topology-stable field edits, but a structural edit used to re-resolve the whole document. This specification adds a session-only resolution graph and a dirty-region assembly path:

```txt
previous semantic result + resolution graph
              │
      structural edit → plan reuse
              │
   resolver: reuse clean site resolutions,
             re-resolve dirty sites
              │
   same result as a full compile
```

The invariant is unchanged:

> Every assembled result is field-for-field equal to compiling the final text from scratch. When reuse cannot be proven safe, the session falls back to a full resolve.

The graph is not part of the Typed IR and is not returned by `compile()`. It is built on demand for a session.

## 2. Units and stable identity

A unit is one statement, including statements nested in groups. Each unit gets a session-local stable id `u<n>`.

On update, the session maps every previous statement span through the change and pairs it with a new statement span:

- an identical mapped span reuses the previous unit id;
- an unmatched or ambiguous new unit gets a fresh id;
- a changed statement may still match when its mapped span covers the replacement, but its topology key is compared separately.

The id is only an identity hint. Semantic reuse always re-checks the unit's topology key, scope path and lookup probes.

The scope path of a statement is the chain of group aliases that contain it; the graph body is the empty path.

## 3. Resolution graph

The resolver records one site per edge or chain statement, in source order:

```ts
interface SiteRecord {
  key: string; // path-free topology: kind, alias, explicit id, operator, endpoint text
  scope: string; // scope path, "" for the graph body
  endpoints: SiteEndpoint[]; // parts, resolved id, ref, lookup probes
  implicits: ImplicitCreation[]; // implicit nodes this site created, with the endpoint index
  relationships: Id[]; // relationship ids this site produced
}
```

A lookup probe records one step of `Scope.lookup`:

- `kind: "symbol"` — `scope + name` was (or was not) found;
- `kind: "child"` — a dotted name crossed (or failed to cross) a child scope;
- found results carry the `id`, `symbolKind` and `implicit` flag.

Probes are recorded in exactly the order the resolver asks them: current scope to root for a single name; root-relative attempt then current-relative attempt for a dotted name.

Implicit nodes are recorded on the site that created them: `{ id, alias, scope, endpoint }`.

## 4. Reuse plan

`planAssembly` runs before the resolver. It returns `null` (full resolve) unless all of the following hold:

- the previous state is valid and the previous parse and resolver diagnostics are empty;
- the current parse has no diagnostics;
- the document still has a graph;
- the previous snapshot has at least one site;
- no view, theme or import unit was added, removed or changed.

It then:

1. Builds a lightweight declared-symbol table from the new AST: scopes, alias → `{ id, kind }`, child scopes, and a global claimed-id set. Duplicate aliases or ids abort the plan.
2. Pairs each new site with its previous site by unit id. A missing record, a different scope path or a different topology key marks the site dirty.
3. Checks every previous probe against the new declared table:
   - declared symbols must have the same id and kind;
   - child-scope probes must have the same presence;
   - a probe that expected an implicit must still miss every declaration, and records a dependency on the previous creator site.
4. Closes over implicit creators: a site whose implicit was created by a dirty or removed site is dirty too.
5. Returns a `WeakMap<Statement, SiteRecord>` for the clean sites. If no site is clean, it returns `null`.

The plan is conservative: it only proves that the **declared-symbol inputs** of a lookup are unchanged. The resolver still performs safety checks while materializing implicit nodes.

## 5. Assembly

The clean path is not a second compiler. `resolveGraph` accepts a reuse map and still runs declare, id assignment, relationship construction, source-map recording and validation. Only endpoint lookup is skipped for clean sites:

1. Verify the reuse record's scope and topology key against the new statement.
2. Validate all implicit creations before mutating anything: the implicit must belong to the site's own scope, its id must equal the qualified alias, and the name must not exist in the scope, its ancestors or the claimed-id set.
3. Materialize the implicit nodes in the recorded order with the new endpoint spans.
4. Reuse each endpoint's `{ id, ref }`; record references with the new name spans.
5. Rebuild the relationship from the new statement's label, traits, properties and operator; allocate anonymous relationship ids globally in site order, so counters stay identical to a full resolve.
6. Record a fresh site record with the copied probes and the new resolutions.

Named edges and explicit ids are checked against the previous relationship id before reuse. A mismatch falls through to normal resolution.

If the resolver emits any diagnostic while assembling, the session discards the result and runs a full compile. Validation diagnostics are rebuilt by the normal `validateDraft` and may appear in an assembled result exactly as they would in a full one.

### Ordering rules

The assembled draft preserves full-compile order:

- declarations in source walk order;
- implicit nodes in site order;
- relationships in site order;
- annotations in declaration order;
- source-map locations and references in the same order as a full resolve.

## 6. Mode selection

| Mode        | Preconditions                                                                             | Work                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `cached`    | clean syntax; semantic unit keys unchanged                                                | reuse state/draft; remap spans; keep the resolution graph                                      |
| `patched`   | clean syntax; topology unchanged; field edits only                                        | patch changed declarations/relationships; keep and prune the resolution graph                  |
| `assembled` | valid clean previous document; clean parse; a non-empty reuse plan; resolver-clean result | rebuild declarations/draft; reuse clean endpoint resolutions; re-resolve dirty sites; validate |
| `full`      | anything else                                                                             | complete resolve + validate on the incrementally parsed AST                                    |

`assembled` is attempted after `patched` fails and before `full`.

### Fallback conditions

The session falls back to `full` when:

- the previous state is not valid, or previous parse/resolver diagnostics exist;
- the current parse reports diagnostics;
- a view, theme or import unit changes;
- the new declaration table has a duplicate alias or id;
- no site can be reused;
- a reused site's implicit cannot be materialized safely;
- the assembled resolve emits any resolver diagnostic;
- the document header/footer or a whole-file replacement prevents safe unit pairing.

## 7. Public queries

The session exposes a read-only graph over the current draft:

```ts
const session = new CompilerSession(text);

session.graph.dependenciesOf("backend.api"); // ["backend"]
session.graph.dependentsOf("backend.api"); // child elements, incident relationships, annotations
session.graph.scopeOf("backend.api"); // ["backend"]
```

Directions:

| Object       | `dependenciesOf`  | `dependentsOf`                                        |
| ------------ | ----------------- | ----------------------------------------------------- |
| element      | parent element    | child elements + incident relationships + annotations |
| relationship | its resolved ends | annotations targeting it                              |
| annotation   | its targets       | —                                                     |
| unknown id   | `[]`              | `[]`                                                  |

The query is rebuilt lazily after each update. Views are whole-model in V1, so view dependencies are not exposed as edges yet.

## 8. Limits

- Only endpoint resolution is reused. Declarations, element/relationship objects, the source map and validation are rebuilt.
- View projection, themes, layout and rendering remain whole-model.
- `assembled` only starts from a valid, resolver-clean document.
- Implicit nodes are materialized, not patched in place.
- No incremental lexing, nested windows, layout or renderer work. View selection is resolved by the normal resolver and does not change this graph.
- The graph is session-only and not part of the IR or the schema manifest.
- Sessions remain synchronous and single-caller.

## 9. Tests and metrics

The test suite asserts:

- every assembled update equals a full compile on `state`, `ast`, `cst`, `source`, `locations`, `references`, `views`, `themes` and `imports`;
- declaration insertion/removal, implicit ↔ declared transitions, anonymous id renumbering, chain edits, group renames and strict mode are exercised;
- `cached` and `patched` edits keep the graph valid for the next structural edit;
- unsupported changes return `full`;
- deterministic structural fuzz sequences compare every field and actually exercise `assembled`;
- `session.graph` follows the current draft and returns deterministic arrays.

No timing assertion is made. Equivalence is the contract; assembly is an architecture step, not a performance claim.
