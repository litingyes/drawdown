import { type LocalizedText } from "../lib/labels.ts";
import { dedent } from "../lib/text.ts";

export interface IncrementalStep {
  readonly id: string;
  readonly label: LocalizedText;
  readonly find: string;
  readonly replace: string;
  readonly expected: {
    readonly state: "valid" | "invalid";
    readonly compile?: string;
    readonly presentation?: string;
    readonly layout?: string;
    readonly scene?: string;
  };
}

export const INCREMENTAL_SOURCE = dedent(`
  graph "Session" {
    // base
    a: service "API"
    b: database "DB"
    a -> b: "read"
  }
`);

export const INCREMENTAL_STEPS: readonly IncrementalStep[] = [
  {
    id: "comment",
    label: { en: "Edit a comment", zh: "改一条注释" },
    find: "// base",
    replace: "// base edited",
    expected: {
      compile: "cached",
      layout: "reused",
      presentation: "cached",
      scene: "reused",
      state: "valid",
    },
  },
  {
    id: "property",
    label: { en: "Add a property", zh: "加一个属性" },
    find: 'a: service "API"',
    replace: 'a: service "API" { timeout: 30 }',
    expected: {
      compile: "patched",
      layout: "reused",
      presentation: "cached",
      scene: "reused",
      state: "valid",
    },
  },
  {
    id: "rename",
    label: { en: "Rename a node", zh: "改节点标签" },
    find: 'service "API"',
    replace: 'service "Order API"',
    expected: {
      compile: "patched",
      layout: "recomputed",
      presentation: "relaid",
      scene: "patched",
      state: "valid",
    },
  },
  {
    id: "add",
    label: { en: "Add a node and an edge", zh: "加一个节点和一条边" },
    find: 'a -> b: "read"',
    replace: 'c: queue "Events"\n  a -> c\n  a -> b: "read"',
    expected: {
      compile: "full",
      layout: "recomputed",
      presentation: "relaid",
      scene: "patched",
      state: "valid",
    },
  },
  {
    id: "break",
    label: { en: "Introduce a syntax error", zh: "制造一个语法错误" },
    find: 'a -> b: "read"',
    replace: 'a -> : "read"',
    expected: {
      compile: "full",
      layout: "none",
      presentation: "invalid",
      scene: "none",
      state: "invalid",
    },
  },
  {
    id: "recover",
    label: { en: "Recover the document", zh: "恢复文档" },
    find: 'a -> : "read"',
    replace: 'a -> b: "read"',
    expected: {
      compile: "full",
      layout: "recomputed",
      presentation: "full",
      scene: "rebuilt",
      state: "valid",
    },
  },
];
