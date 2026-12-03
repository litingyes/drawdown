import { type LocalizedText } from "../lib/labels.ts";
import { dedent } from "../lib/text.ts";

export interface OperationCase {
  readonly id: string;
  readonly title: LocalizedText;
  readonly summary: LocalizedText;
  readonly before: string;
  readonly operations: readonly Record<string, unknown>[];
  readonly after: string;
}

export const OPERATION_CASES: readonly OperationCase[] = [
  {
    id: "ops-rename",
    title: {
      en: "Rename one label",
      zh: "改一个标签",
    },
    summary: {
      en: "updateElement changes the name in the model; projection rewrites only that declaration.",
      zh: "updateElement 改模型中的 name；文本投影只重写那条声明。",
    },
    before: dedent(`
      graph "Ops" {
        api: service "API"
        db: database "DB"
        api -> db: "read"
      }
    `),
    operations: [
      {
        op: "updateElement",
        id: "api",
        patch: { name: "Order API" },
      },
    ],
    after: dedent(`
      graph "Ops" {
        api: service "Order API"
        db: database "DB"
        api -> db: "read"
      }
    `),
  },
  {
    id: "ops-move",
    title: {
      en: "Move a node into a group",
      zh: "把节点移进组",
    },
    summary: {
      en: "The id would change with the scope, so projection writes an explicit id and rewrites the endpoint.",
      zh: "作用域变化会改 id，因此投影写入显式 id，并重写引用它的端点。",
    },
    before: dedent(`
      graph "Ops" {
        api: service "API"
        db: database "DB"
        backend: group "Backend" {
          worker: service "Worker"
        }
        api -> db: "read"
      }
    `),
    operations: [
      {
        op: "moveElement",
        id: "db",
        parentId: "backend",
      },
    ],
    after: dedent(`
      graph "Ops" {
        api: service "API"
        backend: group "Backend" {
          worker: service "Worker"
          db: database "DB" {
            id: "db"
          }
        }
        api -> backend.db: "read"
      }
    `),
  },
  {
    id: "ops-remove",
    title: {
      en: "Remove an element and its edges",
      zh: "删除元素与关联边",
    },
    summary: {
      en: "Removing the database removes the relationship that pointed at it; the rest of the text is untouched.",
      zh: "删除数据库会一并删除指向它的关系；其余文本不动。",
    },
    before: dedent(`
      graph "Ops" {
        api: service "API"
        db: database "DB"
        api -> db: "read"
      }
    `),
    operations: [
      {
        op: "removeElement",
        id: "db",
      },
    ],
    after: dedent(`
      graph "Ops" {
        api: service "API"
      }
    `),
  },
  {
    id: "ops-annotate",
    title: {
      en: "Annotate an element",
      zh: "给元素加 Annotation",
    },
    summary: {
      en: "annotate adds an Annotation to the model; projection appends it as metadata on the declaration.",
      zh: "annotate 在模型中增加 Annotation；投影把它追加为声明上的元数据。",
    },
    before: dedent(`
      graph "Ops" {
        api: service "API"
        db: database "DB"
        api -> db: "read"
      }
    `),
    operations: [
      {
        op: "annotate",
        annotation: {
          id: "~ann:1",
          motivation: "note",
          targetIds: ["api"],
          text: "owned by platform",
        },
      },
    ],
    after: dedent(`
      graph "Ops" {
        api: service "API" @note("owned by platform")
        db: database "DB"
        api -> db: "read"
      }
    `),
  },
];
