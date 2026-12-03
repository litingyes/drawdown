import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const MODEL_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "model-types",
    page: "model",
    level: "basic",
    title: {
      en: "Actors and services",
      zh: "角色与服务",
    },
    summary: {
      en: "The first half of the type gallery: generic, human-facing and service types.",
      zh: "类型图鉴的前一半：通用、面向人与服务的类型。",
    },
    source: dedent(`
      graph "Actors" {
        n: node "Node"
        p: person "Person"
        a: application "Application"
        s: service "Service"
      }
    `),
    gallery: true,
  },
  {
    id: "model-types-data",
    page: "model",
    level: "basic",
    title: {
      en: "Data and edge shapes",
      zh: "数据与边缘形状",
    },
    summary: {
      en: "The second half: storage, streaming, external systems and notes.",
      zh: "后半部分：存储、流、外部系统与便签。",
    },
    source: dedent(`
      graph "Data types" {
        d: database "Database"
        q: queue "Queue"
        e: external "External"
        t: note "Note"
      }
    `),
  },
  {
    id: "model-groups",
    page: "model",
    level: "basic",
    title: {
      en: "Groups are scopes",
      zh: "组就是作用域",
    },
    summary: {
      en: "Nesting creates containment; dotted paths resolve across scopes.",
      zh: "嵌套形成包含关系；点路径可以跨作用域解析。",
    },
    source: dedent(`
      graph "Groups" {
        user: person "User"

        platform: group "Platform" {
          api: service "API"

          core: group "Core" {
            orders: service "Orders"
            db: database "Orders DB"
          }

          api -> core.orders
        }

        user -> platform.api
        platform.core.orders -> platform.core.db
      }
    `),
    gallery: true,
  },
  {
    id: "model-data",
    page: "model",
    level: "intermediate",
    title: {
      en: "Properties, traits and annotations",
      zh: "属性、Trait 与 Annotation",
    },
    summary: {
      en: "Values, trait accents, annotations and an explicit id all live on the element.",
      zh: "值、Trait 强调、Annotation 与显式 id 都挂在元素上。",
    },
    source: dedent(`
      graph "Data" {
        api: service "API" with critical, externally-visible @owner("platform") @note("Owned by platform team") {
          runtime: "nodejs"
          memory: 1024
          replicas: 3
          enabled: true
          tags: [backend, critical]
          limits: { cpu: 2, memory: 4096 }
        }

        db: database "DB" {
          id: "orders-db"
        }

        api -> db: "read"
      }
    `),
    gallery: true,
  },
  {
    id: "model-implicit",
    page: "model",
    level: "intermediate",
    title: {
      en: "Implicit endpoints",
      zh: "隐式端点",
    },
    summary: {
      en: "An edge creates a missing node; a later declaration augments it.",
      zh: "边会补出缺失的节点；后续声明只是在同一个节点上补充。",
    },
    source: dedent(`
      graph "Implicit" {
        a -> b
        b: database "DB"
      }
    `),
  },
];
