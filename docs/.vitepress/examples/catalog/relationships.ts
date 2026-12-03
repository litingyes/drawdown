import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const RELATIONSHIP_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "rel-operators",
    page: "relationships",
    level: "basic",
    title: {
      en: "Four operators, four semantics",
      zh: "四种操作符，四种语义",
    },
    summary: {
      en: "Arrows express semantic direction; line style and arrowheads belong to the theme.",
      zh: "箭头表达语义方向；线型与箭头样式属于主题。",
    },
    source: dedent(`
      graph "Operators" {
        a: service "A"
        b: database "B"
        c: queue "C"
        d: external "D"

        a -> b: "writes"
        a <- c: "consumes"
        a <-> d
        b -- c
      }
    `),
    gallery: true,
  },
  {
    id: "rel-chain",
    page: "relationships",
    level: "intermediate",
    title: {
      en: "Chains resolve link by link",
      zh: "链式关系逐段定方向",
    },
    summary: {
      en: "A chain is textual order; each operator decides the direction of its own link.",
      zh: "链式关系按文本顺序连接；每个操作符决定自己那一段的方向。",
    },
    source: dedent(`
      graph "Chains" {
        a: service "A"
        b: queue "B"
        c: service "C"
        d: database "D"

        a -> b <- c -> d
      }
    `),
  },
  {
    id: "rel-named",
    page: "relationships",
    level: "intermediate",
    title: {
      en: "A relationship is an object",
      zh: "关系也是对象",
    },
    summary: {
      en: "Name an edge to give it an identity, a label, traits and properties.",
      zh: "给边起名，就能拥有稳定身份、标签、Trait 与属性。",
    },
    source: dedent(`
      graph "Named" {
        api: service "API"
        db: database "DB"

        read = api -> db: "read" with critical {
          latency: 20
        }
      }
    `),
  },
];
