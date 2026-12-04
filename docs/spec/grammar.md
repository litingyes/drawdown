# Drawdown DSL · V1 grammar specification

- Version: 0.1
- Status: Accepted (consistent with the `packages/language` implementation)
- Grammar version: `grammarVersion = "0.1"`

This document is the normative grammar description for V1. See [RFC 0003](../rfc/0003-dsl.md) for the design rationale.

## 1. Lexical structure

### 1.1 Characters and whitespace

- Source files are UTF-8.
- Whitespace: space, tab, vertical tab, form feed, BOM.
- Line breaks: `\n`, `\r\n`, `\r`.
- Whitespace and line breaks are trivia and produce no tokens; they determine statement boundaries and formatting. The lossless syntax tree keeps every trivia item; see the [syntax tree specification](syntax-tree.md).

### 1.2 Comments

```
Line comment: // to end of line
Block comment: /* ... */ (may span lines; unclosed reports E_SYNTAX)
```

Comments are trivia and attach to the next token; the formatter preserves statement-level comments.

### 1.3 Identifiers

```
identifier = (letter | "_") , { letter | digit | "_" | inner-hyphen } ;
inner-hyphen = "-" , (letter | digit | "_") ;
letter = "A".."Z" | "a".."z" ;
digit  = "0".."9" ;
```

- Case-sensitive.
- Inner hyphens are allowed: `externally-visible`.
- Leading or trailing `-` is not allowed.

### 1.4 Strings

```
string = '"' , { character | escape } , '"' ;
escape = "\\" , ('"' | "\\" | "/" | "n" | "t" | "r" | "b" | "f" | unicode) ;
unicode = "u" , 4 * hex-digit ;
```

- Strings cannot contain bare line breaks; a line break is treated as unterminated (`E_UNTERMINATED_STRING`).

### 1.5 Numbers

```
number = [ "-" ] , digit , { digit } ,
         [ "." , digit , { digit } ] ,
         [ ("e" | "E") , [ "+" | "-" ] , digit , { digit } ] ;
```

### 1.6 Punctuation

```
{ } [ ] ( ) : ; , . = @
->  <-  <->  --
```

Other characters produce `E_SYNTAX` and are preserved as punct tokens for recovery.

### 1.7 Reserved words

```
graph group view theme import with true false null
```

Reserved words cannot be top-level aliases; as property values, `true` / `false` / `null` have literal meaning. The V1 parser still allows reserved words in type, Trait and property name positions; such usage should be avoided and will be tightened in a later version.

## 2. Grammar

```ebnf
Document        = GraphDeclaration , EOF ;

GraphDeclaration
                = "graph" , [ String ] , Block ;

Block           = "{" , { Statement } , "}" ;

Statement       = NodeDeclaration
                | GroupDeclaration
                | EdgeDeclaration
                | ChainExpression
                | ViewDeclaration
                | ThemeDeclaration
                | ImportDeclaration ;

NodeDeclaration = Alias , ":"
                  , [ TypeReference ]
                  , [ String ]
                  , [ TraitClause ]
                  , { MetaClause }
                  , [ PropertyBlock ]
                | Alias ;                     (* bare node declaration *)

GroupDeclaration
                = Alias , ":" , "group", [ String ]
                  , { MetaClause }
                  , Block ;

EdgeDeclaration = [ Alias , "=" ]
                  , Endpoint , EdgeOperator , Endpoint
                  , [ ":" , String ]
                  , [ TraitClause ]
                  , { MetaClause }
                  , [ PropertyBlock ] ;

ChainExpression = Endpoint , EdgeOperator , Endpoint
                  , { EdgeOperator , Endpoint } ;

EdgeOperator    = "->" | "<-" | "<->" | "--" ;
Endpoint        = QualifiedName ;
QualifiedName   = Identifier , { "." , Identifier } ;
TypeReference  = QualifiedName ;
Alias           = Identifier ;

TraitClause     = "with" , Identifier , { "," , Identifier } ;
MetaClause      = "@" , Identifier , [ "(" , Value , ")" ] ;

PropertyBlock   = "{" , { Property } , "}" ;
Property        = Identifier , ":" , Value ;

ViewDeclaration = "view" , String , PropertyBlock ;
ThemeDeclaration= "theme" , String , PropertyBlock ;
ImportDeclaration = "import" , String ;

Value           = String
                | Number
                | "true" | "false" | "null"
                | BareWord
                | Array
                | Object ;

Array           = "[" , [ Value , { "," , Value } , [ "," ] ] , "]" ;
Object          = "{" , [ Property , { "," , Property } , [ "," ] ] , "}" ;
BareWord        = Identifier ;   (* as a string value *)
```

### 2.1 Statement separation

- Statements are separated by line breaks or `;`.
- `}` and EOF can end the last statement; no extra separator is required.
- Inside a property block, properties are separated by line breaks, `;` or `,`.
- Inside array and object values, items are separated by `,`.

### 2.2 Optional constructs

- The `graph` name may be omitted: `graph { … }`.
- The node type may be omitted: `customer: "Customer"`.
- The Label may be omitted: `customer: person`.
- Trait, metadata and property blocks may all be omitted.
- `view` / `theme` / `import` may appear anywhere inside the graph block.

## 3. Semantics

### 3.1 Implicit nodes

When an edge endpoint references an undeclared single-name alias, the compiler creates an implicit node in the current scope:

- Type: `graph:node`
- Label: alias
- No properties, no Trait

A later declaration augments the same node; declaring before or after use must yield the same semantic model.

An undeclared dotted reference (`a.b`) creates no node: Draft Mode keeps the unresolved reference and warns, while Strict Mode reports an error.

### 3.2 Scope

- The graph block is the root scope.
- Each group establishes a child scope; the group itself is an element of the parent scope.
- An alias is unique within its scope; a duplicate reports `E_DUPLICATE_SYMBOL` and the first declaration is kept.
- Single-name reference: current scope → parent scope chain.
- Dotted reference: root scope first, then the current scope.

### 3.3 Relationship direction

| Operator  | Relationship type          | ends               |
| --------- | -------------------------- | ------------------ |
| `A -> B`  | `graph:directed-edge`      | source=A, target=B |
| `A <- B`  | `graph:directed-edge`      | source=B, target=A |
| `A <-> B` | `graph:bidirectional-edge` | source=A, target=B |
| `A -- B`  | `graph:undirected-edge`    | end=A, end=B       |

- Operators express only semantic direction, not line style; dashes and thickness belong to the Theme.
- Named relationship: `read = api -> db: "read"`.
- Chain expressions connect in textual order, and direction is resolved link by link; chain expressions do not allow labels (`E_CHAIN_LABEL`).
- Named relationships cannot appear in chain expressions.
- Edge declarations accept the same `with` TraitClause as node declarations; chain expressions cannot carry traits.

### 3.4 Type and Trait

- Unprefixed types normalize to `graph:<name>`.
- Dotted notation `cloud.aws.lambda` normalizes to `cloud:aws.lambda`.
- Trait is normalized the same way, and a Trait clause accepts qualified names:
  `with critical, demo.audited`.
- Unknown type / Trait: warning in Draft (`W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT`), error in Strict.
- The actual capabilities of a type and Trait are determined by the Schema Registry; the grammar layer does not hard-code them.

### 3.5 Properties and metadata

- Property values are JSON-like data; V1 allows bare words as strings (`direction: right`).
- The vocabulary may declare a property schema for a Type or Trait. A
  violation is a Draft warning and a Strict error; the raw value still enters
  the IR. See the [property schema specification](property-schema.md).
- `id` is a reserved property: it must be a string, is extracted as object identity, and does not enter ordinary properties.
- `@name(value)` produces an Annotation:
  - `type: core:annotation`
  - `motivation: name`
  - `body.value`: string; if value is not a string, canonical JSON is used.

### 3.6 View / Theme / Import

- `view "Name" { … }` supports `direction`, `include`, `exclude`, `groups`, `align`, `order` and `pin`.
  - `direction`: right / left / up / down; invalid values report `W_UNSUPPORTED_VIEW_OPTION`.
  - `include` / `exclude`: arrays of single-key selector objects (`type` / `trait` / `id` / `group`). A match contributes the element and its subtree; exclusion wins. Edges follow visible endpoints.
  - `groups`: flat view-level groups. When present, they replace semantic containment for that view; the model is unchanged.
  - `align` / `order` / `pin`: L2 layout constraints. `align` groups nodes onto one layer, `order` fixes a within-layer sequence, and `pin` puts a node at a layer's cross-axis edge. Invalid items report `W_VIEW_INVALID` and are dropped. See the [layout constraints specification](layout-constraints.md).
  - Unknown options: `W_UNSUPPORTED_VIEW_OPTION`. See the [view selection specification](view-selection.md).
- `theme "Name" { … }` is a projection input: it overlays paint and optional geometry tokens on a built-in or declared base. The first declared theme is applied by default, callers may select another, invalid values report `W_THEME_INVALID`, and duplicate or reserved names report `E_DUPLICATE_THEME`. Geometry is a JSON-like object under `geometry`; layout-relevant tokens resolve before layout. See the [theme DSL specification](theme-dsl.md).
- `import "…"`: parsed and preserved; V1 does not resolve dependencies (`W_IMPORT_UNSUPPORTED`).

### 3.7 Identity

See [IR specification ID-001](ir.md) (section 2, “Identity and references”). In short:

1. An explicit `id:` takes precedence;
2. otherwise, the scope-qualified alias is used;
3. anonymous relationships use a structural ID.

## 4. Error recovery

When the parser encounters an error:

1. Record a diagnostic (with span) without aborting the whole file.
2. Synchronize at statement level: skip to the next line, `;`, or the `}` of the current block.
3. Errors inside a property block: discard the rest of the current line and continue parsing subsequent properties.
4. Unclosed block: report `E_UNCLOSED_BLOCK` at the block start position and keep the parsed content.
5. Chain label: consume the label and continue, reporting `E_CHAIN_LABEL`.

Incomplete inputs that must be supported:

```draw
graph {
  api ->
}
```

```draw
graph {
  backend: group {
    api: service "API"
```

```draw
graph {
  api -> unknown.node
}
```

## 5. Formatting

Canonical output of `drawdown fmt`:

- 2-space indentation.
- One statement per line; property blocks span multiple lines.
- Strings use double quotes; bare-word values are uniformly quoted.
- The order of type, Label, Trait and metadata is fixed: `alias: type "Label" with a, b @meta { … }`; edges use `alias = a -> b: "Label" with a, b @meta { … }`.
- Empty blocks are written `{}`.
- Comments are kept before statements, indented per line.
- Formatting must be idempotent: `format(format(x)) === format(x)`.

## 6. Gaps between V1 and the design draft

| Design draft                        | V1                                  |
| ----------------------------------- | ----------------------------------- |
| Explicit `model { }` block          | Implicit model                      |
| Multiple models / cross-file import | Only parses import                  |
| View filtering, View-level grouping | Named views, selectors and groups   |
| Parameterized Trait                 | Trait without parameters            |
| General expressions / macros        | Not supported                       |
| Lossless CST / text projection      | CST and text projection implemented |

## 7. Compatibility

- Grammar version `0.1`; breaking changes are allowed before 1.0, but must be recorded in `docs/decisions.md`.
- New grammar must not change the semantics of existing valid documents.
- Domain extensions integrate through type registration, without adding keywords.
