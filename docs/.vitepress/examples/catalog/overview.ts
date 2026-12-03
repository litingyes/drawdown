import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const OVERVIEW_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "tour-order-system",
    page: "overview",
    level: "intermediate",
    title: {
      en: "An order system, end to end",
      zh: "端到端订单系统",
    },
    summary: {
      en: "Groups, types, traits, properties and relationships in one reference document.",
      zh: "组、类型、Trait、属性与关系，全部在一份参考文档里。",
    },
    source: dedent(`
      graph "Order System" {
        customer: person "Customer"
        web: application "Web App"

        backend: group "Backend" {
          api: service "Order API" with critical {
            runtime: "nodejs"
            memory: 1024
          }
          worker: service "Worker"
          db: database "PostgreSQL"
        }

        customer -> web: "places order"
        web -> backend.api: "POST /orders"
        backend.api -> backend.db: "save"
        backend.api -> backend.worker: "enqueue"
        backend.worker -- backend.db: "reads"
      }
    `),
    gallery: true,
  },
];
