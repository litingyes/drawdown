import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

const CUSTOM_THEME = dedent(`
  graph "Paper and Night" {
    theme "Paper" {
      background: "#fffdf7"
      fontFamily: "Georgia, serif"
      types: {
        service: { fill: "#eef2ff", stroke: "#4338ca", radius: 4 },
        database: { shape: "rect", fill: "#f0fdf4", stroke: "#15803d" },
        queue: { shape: "diamond", fill: "#fef3c7", stroke: "#b45309" }
      }
      traits: {
        critical: { stroke: "#b91c1c", strokeWidth: 2.5 }
      }
      edge: { stroke: "#94a3b8", labelColor: "#334155", labelBackground: "#fffdf7" }
      group: { fill: "#f5f5f4", fillOpacity: 0.6, stroke: "#d6d3d1", titleColor: "#57534e" }
    }

    theme "Night" {
      extends: "Paper"
      background: "#0f172a"
      types: {
        service: { fill: "#1e293b", stroke: "#38bdf8", textColor: "#e2e8f0" },
        database: { shape: "rect", fill: "#022c22", stroke: "#34d399", textColor: "#d1fae5" },
        queue: { shape: "diamond", fill: "#451a03", stroke: "#fbbf24", textColor: "#fef3c7" }
      }
      edge: { stroke: "#64748b", labelColor: "#cbd5e1", labelBackground: "#0f172a" }
      group: { fill: "#111827", fillOpacity: 0.7, stroke: "#334155", titleColor: "#cbd5e1" }
    }

    core: group "Core" {
      api: service "API" with critical
      db: database "DB"
    }
    events: queue "Events"
    api -> db: "save"
    api -> events: "publish"
  }
`);

const GEOMETRY_THEME = dedent(`
  graph "Geometry" {
    theme "Compact" {
      geometry: {
        fontSize: 11,
        labelFontSize: 10,
        nodeGap: 28,
        layerGap: 64,
        padding: 20,
        groupPadding: 12,
        groupTitleHeight: 20,
        minNodeWidth: 88,
        nodeHeight: 36
      }
    }

    theme "Roomy" {
      extends: "Compact"
      geometry: {
        nodeGap: 64,
        layerGap: 140,
        minNodeWidth: 140,
        nodeHeight: 56
      }
    }

    view "Right" {
      direction: right
    }

    core: group "Core" {
      api: service "Order API"
      db: database "PostgreSQL"
    }
    client: application "Client"
    client -> core.api: "POST /orders"
    core.api -> core.db: "save"
  }
`);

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
  {
    id: "theme-custom",
    page: "themes",
    level: "intermediate",
    title: {
      en: "Declare a theme",
      zh: "声明主题",
    },
    summary: {
      en: "A theme block is a partial overlay: the first declared theme is applied by default.",
      zh: "theme 块是局部覆盖层：默认应用文档中第一个声明的主题。",
    },
    source: CUSTOM_THEME,
    gallery: true,
  },
  {
    id: "theme-custom-night",
    page: "themes",
    level: "advanced",
    title: {
      en: "Select a declared theme",
      zh: "选择已声明的主题",
    },
    summary: {
      en: "The same source and layout rendered with the Night theme, which extends Paper.",
      zh: "同一份源文件与布局，使用继承 Paper 的 Night 主题渲染。",
    },
    source: CUSTOM_THEME,
    theme: "Night",
  },
  {
    id: "theme-geometry",
    page: "themes",
    level: "intermediate",
    title: {
      en: "Geometry tokens move the layout",
      zh: "几何 token 移动布局",
    },
    summary: {
      en: "An explicit geometry object sets font size, spacing and node sizing before layout.",
      zh: "显式 geometry 对象在布局前设置字号、间距与节点尺寸。",
    },
    source: GEOMETRY_THEME,
    gallery: true,
  },
  {
    id: "theme-geometry-roomy",
    page: "themes",
    level: "advanced",
    title: {
      en: "Geometry inherits field by field",
      zh: "几何按字段继承",
    },
    summary: {
      en: "Roomy extends Compact and overrides only the gaps and node size; the rest is inherited.",
      zh: "Roomy 继承 Compact，只覆盖间距与节点尺寸，其余字段继承。",
    },
    source: GEOMETRY_THEME,
    theme: "Roomy",
  },
];
