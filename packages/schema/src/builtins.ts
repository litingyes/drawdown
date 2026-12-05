import {
  type TraitDefinition,
  type TypeDefinition,
  type Vocabulary,
} from "./registry.ts";
import { type PropertySchema } from "./properties.ts";

const ICON_REFERENCE = "^(?:none|[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+)$";

const ASSET_PROPERTIES: Readonly<Record<string, PropertySchema>> = {
  icon: {
    type: "string",
    minLength: 1,
    maxLength: 128,
    pattern: ICON_REFERENCE,
    description:
      "Icon reference as `pack:name`, or `none` to suppress a type icon.",
  },
  image: {
    type: "string",
    minLength: 1,
    maxLength: 100000,
    description:
      "Image URL embedded in the SVG; the renderer validates the scheme.",
  },
};

const CORE_TYPES: TypeDefinition[] = [
  {
    id: "core:element",
    vocabulary: "core",
    capabilities: ["labelable", "annotation-target"],
    description: "Anything with identity that can appear in a model.",
  },
  {
    id: "core:relationship",
    vocabulary: "core",
    capabilities: ["annotation-target"],
    description: "A first-class relation between model elements.",
  },
  {
    id: "core:annotation",
    vocabulary: "core",
    capabilities: ["annotation-target"],
    description: "A note attached to one or more elements.",
  },
];

const GRAPH_TYPES: TypeDefinition[] = [
  {
    id: "graph:node",
    vocabulary: "graph",
    capabilities: ["connectable", "labelable", "annotation-target"],
    shape: "rounded-rect",
    schema: {
      properties: {
        tags: {
          type: "array",
          items: { type: "string" },
          uniqueItems: true,
          description: "Free-form labels attached to the element.",
        },
        ...ASSET_PROPERTIES,
      },
    },
    description: "The default graph node.",
  },
  {
    id: "graph:group",
    vocabulary: "graph",
    capabilities: ["container", "labelable", "annotation-target"],
    shape: "group",
    description: "A semantic container; children belong to it.",
  },
  {
    id: "graph:person",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "person",
    description: "A human actor.",
  },
  {
    id: "graph:application",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "rounded-rect",
    description: "A user-facing application.",
  },
  {
    id: "graph:service",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "rounded-rect",
    schema: {
      properties: {
        runtime: {
          type: "string",
          description: "Runtime or implementation language.",
        },
        memory: {
          type: "integer",
          minimum: 0,
          description: "Memory limit in MiB.",
        },
        replicas: {
          type: "integer",
          minimum: 1,
          description: "Desired replica count.",
        },
      },
    },
    description: "A backend service or component.",
  },
  {
    id: "graph:database",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "cylinder",
    description: "A data store.",
  },
  {
    id: "graph:queue",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "queue",
    description: "A message queue or stream.",
  },
  {
    id: "graph:external",
    vocabulary: "graph",
    extends: "graph:node",
    capabilities: [],
    shape: "external",
    description: "A third-party or out-of-scope system.",
  },
  {
    id: "graph:note",
    vocabulary: "graph",
    capabilities: ["labelable", "annotation-target"],
    shape: "note",
    schema: {
      properties: {
        ...ASSET_PROPERTIES,
      },
    },
    description: "A visible note rendered as a node.",
  },
  {
    id: "graph:directed-edge",
    vocabulary: "graph",
    capabilities: ["annotation-target"],
    description: "A relationship with source and target roles.",
  },
  {
    id: "graph:undirected-edge",
    vocabulary: "graph",
    capabilities: ["annotation-target"],
    description: "A relationship with two `end` roles.",
  },
  {
    id: "graph:bidirectional-edge",
    vocabulary: "graph",
    capabilities: ["annotation-target"],
    description: "A relationship pointing in both directions.",
  },
];

const GRAPH_TRAITS: TraitDefinition[] = [
  {
    id: "graph:critical",
    vocabulary: "graph",
    description: "Marks a component whose failure is business critical.",
  },
  {
    id: "graph:deprecated",
    vocabulary: "graph",
    description: "Marks a component that is being phased out.",
  },
  {
    id: "graph:externally-visible",
    vocabulary: "graph",
    description: "Marks a component reachable from outside the system.",
  },
];

const CORE_VOCABULARY: Vocabulary = {
  prefix: "core",
  uri: "https://drawdown.dev/vocab/core",
  version: "0.1",
  types: CORE_TYPES,
  traits: [],
};

const GRAPH_VOCABULARY: Vocabulary = {
  prefix: "graph",
  uri: "https://drawdown.dev/vocab/graph",
  version: "0.1",
  types: GRAPH_TYPES,
  traits: GRAPH_TRAITS,
};

export function builtinVocabularies() {
  return [CORE_VOCABULARY, GRAPH_VOCABULARY];
}
