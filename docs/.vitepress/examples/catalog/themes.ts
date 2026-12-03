import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

export const THEME_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "theme-shapes",
    page: "themes",
    level: "basic",
    title: {
      en: "Type becomes shape",
      zh: "类型变成形状",
    },
    summary: {
      en: "The built-in theme maps each semantic type to a shape, fill, stroke and text color.",
      zh: "内置主题把每个语义类型映射到形状、填充、描边与文字颜色。",
    },
    source: dedent(`
      graph "Shapes" {
        p: person "Person"
        a: application "Application"
        d: database "Database"
        q: queue "Queue"
      }
    `),
    variants: { themes: ["default", "blueprint"] },
    gallery: true,
  },
  {
    id: "theme-traits",
    page: "themes",
    level: "intermediate",
    title: {
      en: "Traits add visual accents",
      zh: "Trait 增加视觉强调",
    },
    summary: {
      en: "critical, deprecated and externally-visible are semantic traits with theme accents.",
      zh: "critical、deprecated、externally-visible 都是带主题强调的语义 Trait。",
    },
    source: dedent(`
      graph "Traits" {
        public: application "Public" with externally-visible
        api: service "API" with critical
        legacy: service "Legacy" with deprecated

        public -> api
        api -> legacy
      }
    `),
  },
];
