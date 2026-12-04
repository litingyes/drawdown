import test from "node:test";
import assert from "node:assert/strict";
import { compileText } from "@drawdown/compiler";
import { collectThemes, type ThemeSource } from "@drawdown/theme";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";

const registry = createRegistry(builtinVocabularies());

function compiled(source: string, strict = false) {
  return compileText(source, { path: "theme.draw", strict });
}

function codes(source: string, strict = false) {
  return compiled(source, strict).state.diagnostics.map(
    (diagnostic) => diagnostic.code,
  );
}

void test("a theme declaration becomes a renderer-independent spec", () => {
  const result = compiled(`graph "G" {
  theme "Paper" {
    background: "#fffdf7"
    fontFamily: "Georgia, serif"
    types: {
      service: { fill: "#eef2ff", strokeWidth: 2, dash: [4, 3], fillOpacity: 0.9, shape: "diamond" }
    }
    traits: {
      critical: { stroke: "#b91c1c", strokeWidth: 2.5 }
    }
    edge: { stroke: "#94a3b8", labelColor: "#334155" }
    group: { fill: "#f5f5f4", fillOpacity: 0.6 }
  }
  api: service "API"
}`);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.themes, [
    {
      id: "theme-1",
      name: "Paper",
      base: "default",
      background: "#fffdf7",
      fontFamily: "Georgia, serif",
      types: {
        "graph:service": {
          fill: "#eef2ff",
          strokeWidth: 2,
          dash: [4, 3],
          fillOpacity: 0.9,
          shape: "diamond",
        },
      },
      traits: {
        "graph:critical": { stroke: "#b91c1c", strokeWidth: 2.5 },
      },
      edge: { stroke: "#94a3b8", labelColor: "#334155" },
      group: { fill: "#f5f5f4", fillOpacity: 0.6 },
    },
  ]);
});

void test("themes keep declaration order, ids and an explicit base", () => {
  const result = compiled(`graph "G" {
  theme "Paper" {
    background: "#fffdf7"
  }
  theme "Night" {
    extends: "Paper"
    background: "#0f172a"
  }
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(
    result.themes.map((theme) => [theme.id, theme.name, theme.base]),
    [
      ["theme-1", "Paper", "default"],
      ["theme-2", "Night", "Paper"],
    ],
  );
});

void test("theme names are unique and built-in names are reserved", () => {
  const duplicate = compiled(`graph "G" {
  theme "Brand" {}
  theme "Brand" {}
  n: service "N"
}`);

  assert.equal(duplicate.state.status, "invalid");

  assert.equal(duplicate.themes.length, 1);

  assert.ok(
    codes(`graph "G" {
  theme "Brand" {}
  theme "Brand" {}
}`).includes("E_DUPLICATE_THEME"),
  );

  assert.ok(
    codes(`graph "G" {
  theme "default" {}
}`).includes("E_DUPLICATE_THEME"),
  );

  assert.ok(
    codes(`graph "G" {
  theme "blueprint" {}
}`).includes("E_DUPLICATE_THEME"),
  );
});

void test("an empty theme name is rejected without entering the result", () => {
  const result = compiled(`graph "G" {
  theme "" {}
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.themes, []);

  assert.deepEqual(
    codes(`graph "G" {
  theme "" {}
}`),
    ["W_THEME_INVALID"],
  );
});

void test("unknown type and trait keys warn in Draft and fail in Strict", () => {
  const source = `graph "G" {
  theme "T" {
    types: { servce: { fill: "#ffffff" } }
    traits: { criticalx: { stroke: "#000000" } }
  }
  n: servce "N"
}`;

  const draft = compiled(source);

  assert.equal(draft.state.status, "valid");

  assert.ok(draft.state.diagnostics.some((d) => d.code === "W_UNKNOWN_TYPE"));

  assert.ok(draft.state.diagnostics.some((d) => d.code === "W_UNKNOWN_TRAIT"));

  assert.deepEqual(Object.keys(draft.themes[0]?.types ?? {}), ["graph:servce"]);

  assert.deepEqual(Object.keys(draft.themes[0]?.traits ?? {}), [
    "graph:criticalx",
  ]);

  const strict = compiled(source, true);

  assert.equal(strict.state.status, "invalid");

  assert.ok(
    strict.state.diagnostics.some(
      (d) => d.code === "W_UNKNOWN_TYPE" && d.severity === "error",
    ),
  );
});

void test("invalid theme fields are reported and omitted from the spec", () => {
  const source = `graph "G" {
  theme "Bad" {
    background: 3
    fontSize: 20
    types: {
      service: { shape: "star", strokeWidth: -1, fillOpacity: 2, dash: [1, "x"] }
    }
    traits: 4
    edge: 4
    nope: true
  }
  n: service "N"
}`;

  const result = compiled(source);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.themes, [
    {
      id: "theme-1",
      name: "Bad",
      base: "default",
      types: { "graph:service": {} },
      traits: {},
    },
  ]);

  const invalid = result.state.diagnostics.filter(
    (diagnostic) => diagnostic.code === "W_THEME_INVALID",
  );

  assert.equal(invalid.length, 9);

  assert.equal(compiled(source, true).state.status, "invalid");
});

void test("an unknown base and an inheritance cycle fall back to default", () => {
  const unknown = compiled(`graph "G" {
  theme "T" {
    extends: "Missing"
    background: "#ffffff"
  }
  n: service "N"
}`);

  assert.equal(unknown.themes[0]?.base, "default");

  assert.ok(
    unknown.state.diagnostics.some((d) => d.code === "W_THEME_INVALID"),
  );

  const cycle = compiled(`graph "G" {
  theme "A" {
    extends: "B"
  }
  theme "B" {
    extends: "A"
  }
  n: service "N"
}`);

  assert.equal(cycle.themes[0]?.base, "B");

  assert.equal(cycle.themes[1]?.base, "default");

  assert.ok(
    cycle.state.diagnostics.some(
      (d) =>
        d.code === "W_THEME_INVALID" && d.message.includes("inheritance cycle"),
    ),
  );

  const self = compiled(`graph "G" {
  theme "A" {
    extends: "A"
  }
  n: service "N"
}`);

  assert.equal(self.themes[0]?.base, "default");
});

void test("theme declarations inside a group still apply to the document", () => {
  const result = compiled(`graph "G" {
  box: group "Box" {
    theme "Inner" {
      background: "#ffffff"
    }
    n: service "N"
  }
}`);

  assert.equal(result.themes[0]?.name, "Inner");
});

void test("duplicate canonical keys are rejected for direct theme sources", () => {
  const span = { start: 0, end: 1 };

  const source: ThemeSource = {
    name: "T",
    span,
    properties: [
      {
        key: "types",
        span,
        value: {
          "graph.service": { fill: "#111111" },
          service: { fill: "#222222" },
        },
      },
    ],
  };

  const diagnostics: string[] = [];

  const specs = collectThemes([source], {
    strict: false,
    registry,
    report: (_severity, code, message) => {
      diagnostics.push(`${code}:${message}`);
    },
  });

  assert.deepEqual(Object.keys(specs[0]?.types ?? {}), ["graph:service"]);

  assert.ok(
    diagnostics.some((entry) => entry.includes("is declared more than once")),
  );
});

void test("geometry tokens compile into a partial spec", () => {
  const result = compiled(`graph "G" {
  theme "Compact" {
    geometry: {
      fontSize: 11,
      labelFontSize: 10,
      nodeGap: 28,
      layerGap: 64,
      padding: 20,
      groupPadding: 12,
      groupTitleHeight: 20,
      minNodeWidth: 88,
      nodeHeight: 36
    }
  }
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.themes[0]?.geometry, {
    fontSize: 11,
    labelFontSize: 10,
    nodeGap: 28,
    layerGap: 64,
    padding: 20,
    groupPadding: 12,
    groupTitleHeight: 20,
    minNodeWidth: 88,
    nodeHeight: 36,
  });
});

void test("an empty geometry object stays paint-only", () => {
  const result = compiled(`graph "G" {
  theme "Paint" {
    geometry: {}
  }
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.equal(result.themes[0]?.geometry, undefined);
});

void test("invalid geometry fields warn and are dropped in Draft", () => {
  const source = `graph "G" {
  theme "Bad" {
    geometry: {
      fontSize: 12,
      labelFontSize: 0,
      nodeGap: -4,
      nodeHeight: "tall",
      nope: 1
    }
  }
  n: service "N"
}`;

  const result = compiled(source);

  assert.equal(result.state.status, "valid");

  assert.deepEqual(result.themes[0]?.geometry, { fontSize: 12 });

  const invalid = result.state.diagnostics.filter(
    (diagnostic) => diagnostic.code === "W_THEME_INVALID",
  );

  assert.equal(invalid.length, 4);

  const strict = compiled(source, true);

  assert.equal(strict.state.status, "invalid");

  assert.ok(
    strict.state.diagnostics.some(
      (d) => d.code === "W_THEME_INVALID" && d.severity === "error",
    ),
  );
});

void test("a non-object geometry value is ignored", () => {
  const result = compiled(`graph "G" {
  theme "Bad" {
    geometry: 12
  }
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.equal(result.themes[0]?.geometry, undefined);

  assert.ok(
    result.state.diagnostics.some(
      (d) =>
        d.code === "W_THEME_INVALID" &&
        d.message.includes("geometry must be an object"),
    ),
  );
});

void test("a flat fontSize still points at the geometry object", () => {
  const result = compiled(`graph "G" {
  theme "Old" {
    fontSize: 20
  }
  n: service "N"
}`);

  assert.equal(result.state.status, "valid");

  assert.equal(result.themes[0]?.geometry, undefined);

  assert.ok(
    result.state.diagnostics.some(
      (d) =>
        d.code === "W_THEME_INVALID" &&
        d.message.includes("must be declared under `geometry`"),
    ),
  );
});
