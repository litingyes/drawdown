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
      en: "Containers are derived",
      zh: "容器框是派生的",
    },
    summary: {
      en: "V1 flattens nodes, then expands each group frame around its members.",
      zh: "V1 先扁平化节点，再围绕成员向外扩出组框。",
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
];
