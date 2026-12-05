import { type LocalizedText } from "../lib/labels.ts";
import { dedent } from "../lib/text.ts";

export interface StabilityStep {
  readonly id: string;
  readonly label: LocalizedText;
  readonly find: string;
  readonly replace: string;
  readonly expected: {
    readonly layout: "recomputed" | "reused";
    readonly coldMoved: number;
    readonly stableMoved: number;
  };
}

export const STABILITY_SOURCE = dedent(`
  graph "Checkout" {
    customer: person "Customer"
    web: application "Web Store"
    api: service "Orders API"
    pay: service "Payments"
    db: database "Orders DB"
    queue: queue "Events"

    customer -> web
    web -> api
    api -> pay
    api -> db
    api -> queue
  }
`);

export const STABILITY_STEPS: readonly StabilityStep[] = [
  {
    id: "add",
    label: { en: "Add a node to the last layer", zh: "往最后一层加一个节点" },
    find: "  api -> queue",
    replace: '  api -> cache\n  cache: database "Cache"\n  api -> queue',
    expected: { layout: "recomputed", coldMoved: 3, stableMoved: 0 },
  },
  {
    id: "wide",
    label: { en: "Add a wide label", zh: "再加一个很宽的标签" },
    find: "  api -> queue",
    replace:
      '  api -> audit\n  audit: service "Audit log with a very long label"\n  api -> queue',
    expected: { layout: "recomputed", coldMoved: 3, stableMoved: 0 },
  },
  {
    id: "remove",
    label: { en: "Remove an edge", zh: "删掉一条边" },
    find: "  web -> api\n",
    replace: "",
    expected: { layout: "recomputed", coldMoved: 7, stableMoved: 0 },
  },
  {
    id: "property",
    label: { en: "Add a property", zh: "加一个属性" },
    find: '  api: service "Orders API"',
    replace: '  api: service "Orders API" { timeout: 30 }',
    expected: { layout: "reused", coldMoved: 0, stableMoved: 0 },
  },
];
