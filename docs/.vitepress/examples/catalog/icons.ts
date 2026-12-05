import { dedent } from "../../lib/text.ts";
import { type ExampleSpec } from "./types.ts";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJUlEQVR42mP8z8BQz0AEYBxVSF+FjIOs0MYhgwwy1KAwqoBxCBgAAM0ABZ9l0a0AAAAASUVORK5CYII=";

const FORM_THEME = dedent(`
  graph "Forms" {
    theme "Assets" {
      geometry: { iconSize: 40, iconPadding: 6, iconLabelGap: 6 }
      types: {
        service: { icon: "drawdown:server", iconForm: "square", iconPosition: "bottom" },
        database: { icon: "drawdown:database", iconForm: "circle", iconPosition: "top" },
        queue: { icon: "drawdown:queue", iconForm: "rounded", iconPosition: "bottom" }
      }
    }

    api: service "API"
    db: database "DB"
    events: queue "Events"
    api -> db: "save"
    api -> events: "publish"
  }
`);

const TYPE_ICONS = dedent(`
  graph "Cloud" {
    theme "Assets" {
      types: {
        application: { icon: "drawdown:window" },
        service: { icon: "drawdown:server" },
        database: { icon: "drawdown:database" },
        external: { icon: "drawdown:cloud" }
      }
    }

    web: application "Web"
    api: service "API"
    db: database "DB"
    mail: external "Mail"
    web -> api: "POST"
    api -> db: "read"
    api -> mail: "send"
  }
`);

export const ICON_EXAMPLES: readonly ExampleSpec[] = [
  {
    id: "icon-node",
    page: "icons",
    level: "basic",
    title: {
      en: "A node can carry an icon",
      zh: "节点可以携带图标",
    },
    summary: {
      en: "icon is a content reference (drawdown:server); the Theme decides its form, size and label position.",
      zh: "icon 是内容引用（drawdown:server）；形态、尺寸和标签位置由主题决定。",
    },
    source: dedent(`
      graph "Icons" {
        api: service "API" { icon: "drawdown:server" }
        db: database "DB" { icon: "drawdown:database" }
        cache: queue "Cache" { icon: "drawdown:queue" }
        api -> db: "save"
        api -> cache: "publish"
      }
    `),
    gallery: true,
  },
  {
    id: "icon-forms",
    page: "icons",
    level: "intermediate",
    title: {
      en: "Forms and label positions",
      zh: "形态与标签位置",
    },
    summary: {
      en: "A type style can add a square, circle or rounded frame and put the label above or below the icon.",
      zh: "类型样式可以添加方形、圆形或圆角底框，并把标签放在图标上方或下方。",
    },
    source: FORM_THEME,
    theme: "Assets",
    gallery: true,
  },
  {
    id: "icon-type-theme",
    page: "icons",
    level: "intermediate",
    title: {
      en: "Type becomes an icon",
      zh: "类型变成图标",
    },
    summary: {
      en: "The Theme can map every semantic type to an icon, so the model stays free of visual choices.",
      zh: "主题可以把每个语义类型映射到图标，模型本身不包含视觉选择。",
    },
    source: TYPE_ICONS,
    theme: "Assets",
  },
  {
    id: "icon-image",
    page: "icons",
    level: "intermediate",
    title: {
      en: "An image is an asset node",
      zh: "图片是资产节点",
    },
    summary: {
      en: "image embeds a validated URL or data:image; the Theme sets the box, fit and label position.",
      zh: "image 嵌入经过校验的 URL 或 data:image；主题设置盒子、填充方式与标签位置。",
    },
    source: dedent(`
      graph "Preview" {
        theme "Assets" {
          types: {
            node: { imageWidth: 120, imageHeight: 72, imageFit: "contain", iconPosition: "bottom" }
          }
        }

        shot: node "Screenshot" { image: "${TINY_PNG}" }
        caption: note "A captured view"
        shot -> caption: "annotate"
      }
    `),
    theme: "Assets",
  },
  {
    id: "icon-missing",
    page: "icons",
    level: "advanced",
    title: {
      en: "A missing icon warns and still renders",
      zh: "缺失图标会告警但仍可渲染",
    },
    summary: {
      en: "An unknown pack or icon draws the deterministic unknown glyph and reports W_ICON_UNKNOWN.",
      zh: "未知图标包或图标绘制确定性的问号字形，并报告 W_ICON_UNKNOWN。",
    },
    source: dedent(`
      graph "Missing" {
        api: service "API" { icon: "missing:server" }
        db: database "DB" { icon: "drawdown:database" }
        api -> db: "read"
      }
    `),
    diagnosticCodes: ["W_ICON_UNKNOWN"],
  },
];
