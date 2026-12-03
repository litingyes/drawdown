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
