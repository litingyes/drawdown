import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const VIEW_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "view-direction",
    page: "views",
    level: "basic",
    title: {
      en: "One model, four directions",
      zh: "同一模型，四个方向",
    },
    summary: {
      en: "Direction is layout intent, not syntax. The same source is projected four ways.",
      zh: "方向是布局意图，不是语法。同一份源码可以投影成四种排布。",
    },
    source: dedent(`
      graph "Direction" {
        view "Wide" {
          direction: right
        }

        a: service "A"
        b: database "B"
        c: queue "C"

        a -> b: "read"
        b -> c: "emit"
      }
    `),
    variants: { directions: true },
    gallery: true,
  },

  {
    id: "view-select",
    page: "views",
    level: "intermediate",
    view: "Clients and services",
    title: {
      en: "One model, one selected view",
      zh: "同一模型，选中的视图",
    },
    summary: {
      en: "Include types, exclude a deprecated trait, and drop every edge whose endpoint is gone.",
      zh: "按类型包含、按 Trait 排除；端点消失的边一并消失。",
    },
    source: dedent(`
      graph "Platform" {
        view "All" {
          direction: down
        }

        view "Clients and services" {
          direction: right
          include: [
            { type: application },
            { type: service },
            { type: database }
          ]
          exclude: [{ trait: deprecated }]
        }

        mobile: application "Mobile"
        admin: application "Admin"
        api: service "API Gateway" with critical
        orders: service "Orders"
        legacy: service "Legacy" with deprecated
        db: database "Primary DB"
        cache: database "Cache"
        events: queue "Event Bus"

        mobile -> api
        admin -> api
        api -> orders
        orders -> db
        orders -> cache
        orders -> events
        orders -> legacy
      }
    `),
    gallery: true,
  },
  {
    id: "view-layer-groups",
    page: "views",
    level: "intermediate",
    view: "Layers",
    title: {
      en: "View-level groups replace containment",
      zh: "视图级分组替代包含框",
    },
    summary: {
      en: "The same nodes organized as Clients, Services and Storage without touching the model.",
      zh: "同一批节点按 Clients / Services / Storage 重新组织，模型不变。",
    },
    source: dedent(`
      graph "Layers" {
        view "Layers" {
          direction: right
          groups: [
            { name: "Clients", members: [mobile, admin] },
            { name: "Services", members: [api, orders] },
            { name: "Storage", members: [db, cache] }
          ]
        }

        mobile: application "Mobile"
        admin: application "Admin"
        api: service "API Gateway"
        orders: service "Orders"
        db: database "Primary DB"
        cache: database "Cache"

        mobile -> api
        admin -> api
        api -> orders
        orders -> db
        orders -> cache
      }
    `),
    gallery: true,
  },
  {
    id: "view-groups",
    page: "views",
    level: "intermediate",
    title: {
      en: "Containers are layout blocks",
      zh: "容器是布局块",
    },
    summary: {
      en: "A semantic container lays out its interior first and then acts as one block, so sibling frames cannot overlap.",
      zh: "语义容器先排内部，再作为整体参与父级布局，因此同级容器框不会重叠。",
    },
    source: dedent(`
      graph "Platform" {
        mobile: application "Mobile"
        admin: application "Admin"

        edge: group "Edge" {
          api: service "API Gateway" with externally-visible
        }

        core: group "Core" {
          identity: service "Identity"
          orders: service "Orders" with critical
          payments: service "Payments"
        }

        data: group "Data" {
          db: database "Primary DB"
          cache: database "Cache"
          events: queue "Event Bus"
        }

        mobile -> edge.api
        admin -> edge.api
        edge.api -> core.identity
        edge.api -> core.orders
        edge.api -> core.payments
        core.orders -> data.db
        core.orders -> data.events
        core.identity -- data.cache
      }
    `),
    gallery: true,
  },
  {
    id: "view-compound",
    page: "views",
    level: "advanced",
    title: {
      en: "Nested containers",
      zh: "嵌套容器",
    },
    summary: {
      en: "A nested container is laid out inside its parent: the platform wraps its edge and core scopes.",
      zh: "嵌套容器先在父级内部排好：platform 包住 edge 与 core 两个作用域。",
    },
    source: dedent(`
      graph "Nested" {
        view "Wide" {
          direction: right
        }

        client: application "Client"

        platform: group "Platform" {
          edge: group "Edge" {
            gateway: service "Gateway"
          }

          core: group "Core" {
            api: service "API"
            db: database "Primary DB"
          }

          edge.gateway -> core.api
          core.api -> core.db
        }

        client -> platform.edge.gateway
      }
    `),
    gallery: true,
  },
  {
    id: "view-align",
    page: "views",
    level: "intermediate",
    title: {
      en: "Align nodes on one layer",
      zh: "把节点对齐到同一层",
    },
    summary: {
      en: "align pulls metrics forward so it shares the gateway's column instead of starting a second chain.",
      zh: "align 把 metrics 拉到 gateway 同一列，而不是另起一条链。",
    },
    source: dedent(`
      graph "Observability" {
        view "Side by side" {
          direction: right
          align: [["gateway", "metrics"]]
        }

        client: application "Client"
        gateway: service "Gateway"
        metrics: service "Metrics"
        store: database "Store"

        client -> gateway
        gateway -> store
        metrics -> store
      }
    `),
    gallery: true,
  },
  {
    id: "view-order-pin",
    page: "views",
    level: "advanced",
    title: {
      en: "Order and pin inside a layer",
      zh: "层内的顺序与钉边",
    },
    summary: {
      en: "order moves audit before validate; pin then puts enrich at the end of the same layer.",
      zh: "order 把 audit 移到 validate 之前；pin 再把 enrich 钉到同一层的末尾。",
    },
    source: dedent(`
      graph "Intake" {
        view "Ordered" {
          direction: right
          order: [["audit", "validate"]]
          pin: [["enrich", end]]
        }

        ingest: service "Ingest"
        validate: service "Validate"
        enrich: service "Enrich"
        audit: service "Audit"
        metrics: service "Metrics"

        ingest -> validate
        ingest -> enrich
        ingest -> audit
        ingest -> metrics
      }
    `),
    gallery: true,
  },
];
