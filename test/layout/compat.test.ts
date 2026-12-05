import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { compileText } from "@drawdown/compiler";
import { layout } from "@drawdown/layout";
import { present } from "@drawdown/pipeline";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { project, type Direction } from "@drawdown/view";

const registry = createRegistry(builtinVocabularies());

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((key) => [
          key,
          canonical((value as Record<string, unknown>)[key]),
        ]),
    );
  }

  return value;
}

function fingerprint(value: unknown) {
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex")
    .slice(0, 16);
}

const CHAIN =
  'graph {\n  a: service "A"\n  b: service "B"\n  c: service "C"\n  a -> b -> c\n}\n';

const MIXED = [
  'graph "Mixed" {',
  '  a: service "A"',
  '  b: database "B"',
  '  c: queue "C"',
  "  a -> b",
  "  b -- c",
  "  c -> c",
  "}",
  "",
].join("\n");

const LAYER_GROUPS = [
  'graph "Layers" {',
  '  view "Layers" {',
  "    direction: right",
  "    groups: [",
  '      { name: "Clients", members: [mobile, admin] },',
  '      { name: "Services", members: [api, orders] },',
  '      { name: "Storage", members: [db, cache] }',
  "    ]",
  "  }",
  '  mobile: application "Mobile"',
  '  admin: application "Admin"',
  '  api: service "API Gateway"',
  '  orders: service "Orders"',
  '  db: database "Primary DB"',
  '  cache: database "Cache"',
  "  mobile -> api",
  "  admin -> api",
  "  api -> orders",
  "  orders -> db",
  "  orders -> cache",
  "}",
  "",
].join("\n");

const ALIGN = [
  'graph "Observability" {',
  '  view "Side by side" {',
  "    direction: right",
  '    align: [["gateway", "metrics"]]',
  "  }",
  '  client: application "Client"',
  '  gateway: service "Gateway"',
  '  metrics: service "Metrics"',
  '  store: database "Store"',
  "  client -> gateway",
  "  gateway -> store",
  "  metrics -> store",
  "}",
  "",
].join("\n");

const ORDER_PIN = [
  'graph "Intake" {',
  '  view "Ordered" {',
  "    direction: right",
  '    order: [["audit", "validate"]]',
  '    pin: [["enrich", end]]',
  "  }",
  '  ingest: service "Ingest"',
  '  validate: service "Validate"',
  '  enrich: service "Enrich"',
  '  audit: service "Audit"',
  '  metrics: service "Metrics"',
  "  ingest -> validate",
  "  ingest -> enrich",
  "  ingest -> audit",
  "  ingest -> metrics",
  "}",
  "",
].join("\n");

interface Case {
  readonly name: string;
  readonly source: string;
  readonly view?: string;
  readonly expected: Readonly<Record<Direction, string>>;
}

const CASES: readonly Case[] = [
  {
    name: "chain",
    source: CHAIN,
    expected: {
      down: "ba04ce840c38fe04",
      right: "640472da30522c93",
      left: "9e1e185d4646b1ce",
      up: "2e26aaa461578b1d",
    },
  },
  {
    name: "mixed",
    source: MIXED,
    expected: {
      down: "ee11def39c8efc2a",
      right: "bafcca9d2b52bb4c",
      left: "a83e7b9b3dd01f43",
      up: "92efb919a96c9518",
    },
  },
  {
    name: "view groups",
    source: LAYER_GROUPS,
    view: "Layers",
    expected: {
      down: "fd6ae2b636cc4fe1",
      right: "670a11383be2eb93",
      left: "ffb3cbba03ad3324",
      up: "ff36343f9c39f3e9",
    },
  },
  {
    name: "align",
    source: ALIGN,
    view: "Side by side",
    expected: {
      down: "a2ab9e9cc166121e",
      right: "74f240dada2985c0",
      left: "d92ef3119e3d3503",
      up: "fe483ff0fc8e0baa",
    },
  },
  {
    name: "order and pin",
    source: ORDER_PIN,
    view: "Ordered",
    expected: {
      down: "228973384d5ab6f6",
      right: "fd35987b1b334ab4",
      left: "c601d379da815cf8",
      up: "161687c8258d89d7",
    },
  },
];

const DIRECTIONS: readonly Direction[] = ["down", "right", "left", "up"];

function layoutOf(testCase: Case, direction: Direction) {
  const compiled = compileText(testCase.source, { path: "compat.draw" });

  assert.equal(compiled.state.status, "valid");

  if (testCase.view === undefined) {
    assert.ok(compiled.state.status === "valid");

    return layout(project(compiled.state.document, { registry, direction }));
  }

  const presented = present(compiled, {
    registry,
    direction,
    view: testCase.view,
  });

  assert.equal(presented.status, "rendered");

  if (presented.status !== "rendered") throw new Error("unreachable");

  return presented.layout;
}

void test("flat documents keep their V1.5 geometry", () => {
  for (const testCase of CASES) {
    for (const direction of DIRECTIONS) {
      assert.equal(
        fingerprint(layoutOf(testCase, direction)),
        testCase.expected[direction],
        `${testCase.name} (${direction}) drifted from V1.5 geometry`,
      );
    }
  }
});

void test("the empty document keeps its 80x80 canvas", () => {
  const compiled = compileText("graph {}\n", { path: "empty.draw" });

  assert.equal(compiled.state.status, "valid");

  if (compiled.state.status !== "valid") throw new Error("unreachable");

  const result = layout(
    project(compiled.state.document, { registry, direction: "down" }),
  );

  assert.equal(result.width, 80);

  assert.equal(result.height, 80);

  assert.deepEqual(result.nodes, []);

  assert.deepEqual(result.edges, []);

  assert.deepEqual(result.groups, []);
});
