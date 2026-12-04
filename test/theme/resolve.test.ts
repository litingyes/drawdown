import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import {
  blueprintTheme,
  createTheme,
  DEFAULT_GEOMETRY,
  defaultTheme,
  resolveTheme,
  type ThemeSpec,
} from "@drawdown/theme";

function specsOf(source: string) {
  const result = compileText(source, { path: "theme.draw" });

  assert.equal(result.state.status, "valid");

  return result.themes;
}

const BASE = `graph "G" {
  theme "Paper" {
    background: "#fffdf7"
    fontFamily: "Georgia, serif"
    types: {
      service: { fill: "#eef2ff" }
    }
    traits: {
      critical: { stroke: "#b91c1c" }
    }
    edge: { stroke: "#94a3b8" }
    group: { fill: "#f5f5f4" }
  }
  theme "Night" {
    extends: "Paper"
    background: "#0f172a"
    types: {
      service: { fill: "#1e293b", shape: "diamond" }
    }
    edge: { labelColor: "#cbd5e1" }
  }
  n: service "N"
}`;

void test("no declared theme resolves to the built-in default", () => {
  assert.deepEqual(resolveTheme([]), {
    status: "resolved",
    theme: defaultTheme,
    name: "default",
  });
});

void test("the first declared theme is the document default", () => {
  const specs = specsOf(BASE);
  const selected = resolveTheme(specs);

  assert.equal(selected.status, "resolved");

  if (selected.status !== "resolved") throw new Error("unreachable");

  assert.equal(selected.name, "Paper");

  assert.equal(selected.theme.id, "Paper");

  assert.equal(selected.theme.background, "#fffdf7");
});

void test("a caller can select a built-in, a declared name, an id or a Theme", () => {
  const specs = specsOf(BASE);

  assert.equal(resolveTheme(specs, "default").status, "resolved");

  assert.equal(resolveTheme(specs, "blueprint").status, "resolved");

  const night = resolveTheme(specs, "Night");

  assert.equal(night.status, "resolved");

  if (night.status !== "resolved") throw new Error("unreachable");

  assert.equal(night.theme.background, "#0f172a");

  assert.equal(night.theme.id, "Night");

  const byId = resolveTheme(specs, "theme-2");

  assert.equal(byId.status, "resolved");

  if (byId.status !== "resolved") throw new Error("unreachable");

  assert.equal(byId.name, "Night");

  const direct = resolveTheme(specs, blueprintTheme);

  assert.equal(direct.status, "resolved");

  if (direct.status !== "resolved") throw new Error("unreachable");

  assert.equal(direct.theme, blueprintTheme);
});

void test("an unknown selector is a caller error", () => {
  const specs = specsOf(BASE);

  assert.deepEqual(resolveTheme(specs, "Missing"), {
    status: "unknown",
    selector: "Missing",
  });
});

void test("a declared theme is a partial overlay on its base", () => {
  const specs = specsOf(BASE);
  const paper = createTheme(specs[0]!, specs);

  assert.equal(paper.background, "#fffdf7");

  assert.equal(paper.fontFamily, "Georgia, serif");

  assert.deepEqual(paper.types["graph:service"], {
    ...defaultTheme.types["graph:service"],
    fill: "#eef2ff",
  });

  assert.deepEqual(paper.traitAccents["graph:critical"], {
    ...defaultTheme.traitAccents["graph:critical"],
    stroke: "#b91c1c",
  });

  assert.deepEqual(paper.edge, {
    ...defaultTheme.edge,
    stroke: "#94a3b8",
  });

  assert.deepEqual(paper.group, {
    ...defaultTheme.group,
    fill: "#f5f5f4",
  });

  assert.equal(paper.fallback, defaultTheme.fallback);

  assert.deepEqual(paper.geometry, defaultTheme.geometry);
});

void test("an inheritance chain applies the base first and the leaf last", () => {
  const specs = specsOf(BASE);
  const night = createTheme(specs[1]!, specs);

  assert.equal(night.background, "#0f172a");

  assert.equal(night.fontFamily, "Georgia, serif");

  assert.equal(night.types["graph:service"]?.fill, "#1e293b");

  assert.equal(night.types["graph:service"]?.shape, "diamond");

  assert.equal(night.traitAccents["graph:critical"]?.stroke, "#b91c1c");

  assert.equal(night.edge.stroke, "#94a3b8");

  assert.equal(night.edge.labelColor, "#cbd5e1");

  assert.equal(night.group.fill, "#f5f5f4");
});

void test("dash arrays replace instead of concatenating", () => {
  const specs = specsOf(`graph "G" {
  theme "T" {
    types: {
      external: { dash: [1, 1] }
    }
  }
  n: external "N"
}`);

  const theme = createTheme(specs[0]!, specs);

  assert.deepEqual(theme.types["graph:external"]?.dash, [1, 1]);
});

void test("resolution is deterministic and never mutates built-ins", () => {
  const specs = specsOf(BASE);

  const first = createTheme(specs[1]!, specs);
  const second = createTheme(specs[1]!, specs);

  assert.deepEqual(first, second);

  assert.equal(defaultTheme.background, "#ffffff");

  assert.equal(defaultTheme.types["graph:service"]?.fill, "#eff6ff");
});

void test("a defensive cycle in manually built specs stops at default", () => {
  const cyclic: ThemeSpec[] = [
    {
      id: "theme-1",
      name: "A",
      base: "B",
      types: {},
      traits: {},
      background: "#111111",
    },
    {
      id: "theme-2",
      name: "B",
      base: "A",
      types: {},
      traits: {},
      background: "#222222",
    },
  ];

  const theme = createTheme(cyclic[0]!, cyclic);

  assert.equal(theme.id, "A");

  assert.equal(theme.fontFamily, defaultTheme.fontFamily);
});

void test("an explicit type style keeps the base shape unless it sets one", () => {
  const specs = specsOf(`graph "G" {
  theme "T" {
    types: {
      service: { fill: "#111111" }
    }
  }
  a: service "A"
}`);

  const theme = createTheme(specs[0]!, specs);
  const service = theme.types["graph:service"];

  assert.equal(service?.shape, "rounded-rect");

  assert.equal(service?.stroke, defaultTheme.types["graph:service"]?.stroke);

  assert.equal(service?.fill, "#111111");
});

void test("built-in themes carry the default geometry", () => {
  assert.deepEqual(defaultTheme.geometry, DEFAULT_GEOMETRY);

  assert.deepEqual(blueprintTheme.geometry, DEFAULT_GEOMETRY);
});

void test("declared geometry merges over the base chain field by field", () => {
  const specs = specsOf(`graph "G" {
  theme "Compact" {
    geometry: { fontSize: 11, nodeGap: 28, nodeHeight: 36 }
  }
  theme "Roomy" {
    extends: "Compact"
    geometry: { nodeGap: 64, minNodeWidth: 160 }
  }
  n: service "N"
}`);

  const compact = createTheme(specs[0]!, specs);
  const roomy = createTheme(specs[1]!, specs);

  assert.deepEqual(compact.geometry, {
    ...DEFAULT_GEOMETRY,
    fontSize: 11,
    nodeGap: 28,
    nodeHeight: 36,
  });

  assert.deepEqual(roomy.geometry, {
    ...compact.geometry,
    nodeGap: 64,
    minNodeWidth: 160,
  });
});

void test("an unknown geometry base still inherits the default geometry", () => {
  const specs = specsOf(`graph "G" {
  theme "T" {
    extends: "Missing"
    geometry: { nodeGap: 10 }
  }
  n: service "N"
}`);

  const theme = createTheme(specs[0]!, specs);

  assert.deepEqual(theme.geometry, { ...DEFAULT_GEOMETRY, nodeGap: 10 });
});
