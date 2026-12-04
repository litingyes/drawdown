import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const COMPILER_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "compile-valid",
    page: "compiler",
    level: "basic",
    title: {
      en: "A valid document and its IR",
      zh: "有效文档与它的 IR",
    },
    summary: {
      en: "The same source produces a Typed IR, a source map and a deterministic Scene.",
      zh: "同一份源码产出 Typed IR、源位置映射与确定性的 Scene。",
    },
    source: dedent(`
      graph "IR" {
        api: service "API"
        db: database "DB"

        read = api -> db: "read"
      }
    `),
    inspect: true,
    gallery: true,
  },
  {
    id: "compile-recover",
    page: "compiler",
    level: "intermediate",
    title: {
      en: "Recovery keeps a Draft",
      zh: "错误恢复保留 Draft",
    },
    summary: {
      en: "An unclosed block is invalid, but the parser keeps the declarations it already saw.",
      zh: "未闭合的块是无效的，但解析器会保留已经读到的声明。",
    },
    source: dedent(`
      graph "Recover" {
        backend: group "Backend" {
          api: service "API"
    `),
    expect: "invalid",
    diagnosticCodes: ["E_UNCLOSED_BLOCK"],
    inspect: true,
    gallery: true,
  },
  {
    id: "compile-incomplete",
    page: "compiler",
    level: "intermediate",
    title: {
      en: "Draft can be incomplete",
      zh: "Draft 可以不完整",
    },
    summary: {
      en: "An unresolved dotted reference keeps the Draft and warns; Strict turns it into an error.",
      zh: "未解析的点引用会保留 Draft 并给出警告；Strict 把它升级为错误。",
    },
    source: dedent(`
      graph "Incomplete" {
        api -> unknown.node
      }
    `),
    expect: "incomplete",
    diagnosticCodes: ["W_UNRESOLVED_REFERENCE"],
    variants: { strict: true },
  },
  {
    id: "compile-unknown",
    page: "compiler",
    level: "intermediate",
    title: {
      en: "Unknown types are warnings in Draft",
      zh: "未知类型在 Draft 里只是警告",
    },
    summary: {
      en: "Unknown types and traits compile with warnings; Strict rejects them.",
      zh: "未知类型与 Trait 在 Draft 下带警告通过；Strict 会拒绝。",
    },
    source: dedent(`
      graph "Unknown" {
        api: servce "API" with critcal
      }
    `),
    diagnosticCodes: ["W_UNKNOWN_TYPE", "W_UNKNOWN_TRAIT"],
    variants: { strict: true },
  },
  {
    id: "compile-properties",
    page: "compiler",
    level: "intermediate",
    title: {
      en: "Typed properties",
      zh: "类型化属性",
    },
    summary: {
      en: "The vocabulary declares property schemas: Draft warns and keeps rendering, Strict rejects the same values.",
      zh: "词汇表声明属性 Schema：Draft 给出警告并继续渲染，Strict 拒绝同一批值。",
    },
    source: dedent(`
      graph "Typed" {
        api: service "API" {
          runtime: "nodejs"
          memory: "a lot"
          replicas: 0
          tags: [backend, backend]
        }

        db: database "DB"
        api -> db
      }
    `),
    diagnosticCodes: ["W_PROPERTY_INVALID"],
    variants: { strict: true },
  },
  {
    id: "compile-warnings",
    page: "compiler",
    level: "advanced",
    title: {
      en: "Parsed but not applied",
      zh: "能解析，但暂不生效",
    },
    summary: {
      en: "import declarations parse and warn; imports are not resolved in V1.",
      zh: "import 声明可以解析并给出警告；V1 不解析导入。",
    },
    source: dedent(`
      graph "Warnings" {
        import "base.draw"

        a: service "A"
      }
    `),
    diagnosticCodes: ["W_IMPORT_UNSUPPORTED"],
  },
  {
    id: "compile-theme-invalid",
    page: "compiler",
    level: "advanced",
    title: {
      en: "Theme values are validated",
      zh: "主题值会校验",
    },
    summary: {
      en: "Invalid theme values warn in Draft and are ignored; Strict rejects the document.",
      zh: "非法主题值在 Draft 中警告并被忽略；Strict 拒绝文档。",
    },
    source: dedent(`
      graph "Broken theme" {
        theme "Broken" {
          background: 3
          fontSize: 18
          geometry: { fontSize: 0, nodeGap: -4 }
          types: { service: { shape: "star", strokeWidth: -1 } }
        }

        api: service "API"
      }
    `),
    diagnosticCodes: ["W_THEME_INVALID"],
    variants: { strict: true },
  },
  {
    id: "compile-theme-duplicate",
    page: "compiler",
    level: "advanced",
    title: {
      en: "Theme names are unique",
      zh: "主题名必须唯一",
    },
    summary: {
      en: "A duplicate theme name is an error, so nothing renders.",
      zh: "主题重名是错误，因此不渲染。",
    },
    source: dedent(`
      graph "Duplicate theme" {
        theme "Brand" { background: "#ffffff" }
        theme "Brand" { background: "#000000" }

        a: service "A"
      }
    `),
    expect: "invalid",
    diagnosticCodes: ["E_DUPLICATE_THEME"],
  },
  {
    id: "compile-constraints-invalid",
    page: "compiler",
    level: "advanced",
    title: {
      en: "Layout constraints are validated",
      zh: "布局约束会校验",
    },
    summary: {
      en: "A single-member align group, a self order pair and an unknown pin side warn in Draft and are dropped; Strict rejects the document.",
      zh: "单成员 align 组、自环 order 与非法 pin 边在 Draft 中警告并丢弃；Strict 拒绝文档。",
    },
    source: dedent(`
      graph "Broken constraints" {
        view "Broken" {
          align: [["a"]]
          order: [["b", "b"]]
          pin: [["a", middle]]
        }

        a: service "A"
        b: service "B"
      }
    `),
    diagnosticCodes: ["W_VIEW_INVALID"],
    variants: { strict: true },
  },
];
