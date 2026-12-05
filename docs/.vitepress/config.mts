import { defineConfig, type DefaultTheme } from "vitepress";
import { fileURLToPath } from "node:url";
import taskLists from "markdown-it-task-lists";

const REPO = "https://github.com/litingyes/drawdown";
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

const WORKSPACE_PACKAGES = [
  "core",
  "language",
  "schema",
  "theme",
  "compiler",
  "view",
  "layout",
  "renderer",
  "pipeline",
] as const;

const WORKSPACE_SPECIFIERS = WORKSPACE_PACKAGES.map(
  (name) => `@drawdown/${name}`,
);

const WORKSPACE_ALIAS = Object.fromEntries(
  WORKSPACE_PACKAGES.map((name) => [
    `@drawdown/${name}`,
    fileURLToPath(
      new URL(`../../packages/${name}/src/index.ts`, import.meta.url),
    ),
  ]),
);

type Locale = "en" | "zh";

interface DocLink {
  readonly link: string;
  readonly en: string;
  readonly zh: string;
}

interface DocSection {
  readonly match: string;
  readonly landing: string;
  readonly en: string;
  readonly zh: string;
  readonly items: readonly DocLink[];
}

const PLAYGROUND: DocLink = {
  link: "/playground",
  en: "Playground",
  zh: "Playground",
};

const SECTIONS: readonly DocSection[] = [
  {
    match: "/guide/",
    landing: "/guide/getting-started",
    en: "Guide",
    zh: "指南",
    items: [
      { link: "/guide/getting-started", en: "Getting started", zh: "快速开始" },
      { link: "/guide/", en: "Documentation guide", zh: "文档导读" },
    ],
  },
  {
    match: "/rfc/",
    landing: "/rfc/0001-foundations",
    en: "Design (RFC)",
    zh: "设计文档（RFC）",
    items: [
      {
        link: "/rfc/0001-foundations",
        en: "0001 · Foundations and architecture",
        zh: "0001 · 基础与架构",
      },
      {
        link: "/rfc/0002-core-model",
        en: "0002 · Core semantic model",
        zh: "0002 · 核心语义模型",
      },
      {
        link: "/rfc/0003-dsl",
        en: "0003 · DSL syntax",
        zh: "0003 · DSL 语法",
      },
      {
        link: "/rfc/0004-compiler",
        en: "0004 · Compiler architecture",
        zh: "0004 · 编译器架构",
      },
      {
        link: "/rfc/0005-view-layout",
        en: "0005 · View and layout",
        zh: "0005 · View 与布局",
      },
      {
        link: "/rfc/0006-theme-renderer",
        en: "0006 · Theme and rendering",
        zh: "0006 · 主题与渲染",
      },
      {
        link: "/rfc/0007-extensions-ai",
        en: "0007 · Extensions, AI protocol and interaction",
        zh: "0007 · 扩展、AI 协议与交互",
      },
      {
        link: "/rfc/0008-icons",
        en: "0008 · Icons and media assets",
        zh: "0008 · 图标与媒体资产",
      },
    ],
  },
  {
    match: "/spec/",
    landing: "/spec/grammar",
    en: "Specification",
    zh: "规范",
    items: [
      {
        link: "/spec/grammar",
        en: "V1 grammar specification",
        zh: "V1 语法规范",
      },
      {
        link: "/spec/syntax-tree",
        en: "V1.1 syntax tree specification",
        zh: "V1.1 语法树规范",
      },
      { link: "/spec/ir", en: "V1 IR specification", zh: "V1 IR 规范" },
      {
        link: "/spec/text-projection",
        en: "V1.1 text projection specification",
        zh: "V1.1 文本投影规范",
      },
      {
        link: "/spec/incremental",
        en: "V1.1 incremental parsing and compilation specification",
        zh: "V1.1 增量解析与增量编译规范",
      },
      {
        link: "/spec/dependency-graph",
        en: "V1.1 semantic dependency graph specification",
        zh: "V1.1 语义依赖图与脏区装配规范",
      },
      {
        link: "/spec/incremental-view-layout",
        en: "V1.1 incremental view and layout specification",
        zh: "V1.1 增量视图投影与布局规范",
      },
      {
        link: "/spec/incremental-rendering",
        en: "V1.1 incremental scene rendering specification",
        zh: "V1.1 增量场景渲染规范",
      },
      {
        link: "/spec/property-schema",
        en: "V1.1 property schema specification",
        zh: "V1.1 属性 Schema 规范",
      },
      {
        link: "/spec/view-selection",
        en: "V1.2 view selection and grouping specification",
        zh: "V1.2 视图选择与视图级分组规范",
      },
      {
        link: "/spec/theme-dsl",
        en: "V1.4 theme DSL specification",
        zh: "V1.4 主题 DSL 规范",
      },
      {
        link: "/spec/layout-constraints",
        en: "V1.5 layout constraints specification",
        zh: "V1.5 布局约束规范",
      },
      {
        link: "/spec/compound-layout",
        en: "V1.6 compound layout specification",
        zh: "V1.6 Compound Layout 规范",
      },
      {
        link: "/spec/stable-layout",
        en: "V1.7 stable layout specification",
        zh: "V1.7 稳定布局规范",
      },
      {
        link: "/spec/extension-manifest",
        en: "V1.8 declarative extension manifest specification",
        zh: "V1.8 声明式扩展清单规范",
      },
      {
        link: "/spec/icon-assets",
        en: "V1.9 icon and image asset specification",
        zh: "V1.9 图标与图片资产规范",
      },
    ],
  },
  {
    match: "/examples/",
    landing: "/examples/",
    en: "Examples",
    zh: "示例",
    items: [
      { link: "/examples/", en: "Overview", zh: "总览" },
      { link: "/examples/model", en: "Model", zh: "模型" },
      {
        link: "/examples/relationships",
        en: "Relationships",
        zh: "关系",
      },
      {
        link: "/examples/views",
        en: "View and layout",
        zh: "视图与布局",
      },
      {
        link: "/examples/themes",
        en: "Theme and rendering",
        zh: "主题与渲染",
      },
      {
        link: "/examples/icons",
        en: "Icons and images",
        zh: "图标与图片",
      },
      {
        link: "/examples/compiler",
        en: "Compiler and diagnostics",
        zh: "编译器与诊断",
      },
      {
        link: "/examples/operations",
        en: "Semantic operations",
        zh: "语义操作",
      },
      {
        link: "/examples/incremental",
        en: "Incremental sessions",
        zh: "增量会话",
      },
      { link: "/examples/tooling", en: "Tooling", zh: "工具链" },
    ],
  },
];

const REFERENCE: readonly DocLink[] = [
  { link: "/decisions", en: "Decision log", zh: "决策日志" },
  { link: "/glossary", en: "Glossary", zh: "术语表" },
  { link: "/roadmap", en: "Roadmap", zh: "路线图" },
];

const LABELS = {
  en: {
    reference: "Reference",
    outline: "On this page",
    docFooter: { prev: "Previous page", next: "Next page" },
    lastUpdated: "Last updated",
    editLink: "Edit this page on GitHub",
    footer: {
      message: "Released under the MIT License",
      copyright: "© 2026 Drawdown · v0.1 experimental",
    },
    notFound: {
      title: "Page not found",
      quote: "This page may have been moved or deleted.",
      linkLabel: "Back to home",
      linkText: "Home",
    },
    darkModeSwitchLabel: "Appearance",
    lightModeSwitchTitle: "Switch to light theme",
    darkModeSwitchTitle: "Switch to dark theme",
    sidebarMenuLabel: "Menu",
    returnToTopLabel: "Return to top",
    langMenuLabel: "Change language",
    skipToContentLabel: "Skip to content",
  },
  zh: {
    reference: "参考",
    outline: "本页目录",
    docFooter: { prev: "上一篇", next: "下一篇" },
    lastUpdated: "最后更新",
    editLink: "在 GitHub 上编辑此页",
    footer: {
      message: "基于 MIT 许可证发布",
      copyright: "© 2026 Drawdown · v0.1 实验性",
    },
    notFound: {
      title: "页面不存在",
      quote: "这个页面可能已被移动或删除。",
      linkLabel: "回到首页",
      linkText: "首页",
    },
    darkModeSwitchLabel: "外观",
    lightModeSwitchTitle: "切换到浅色模式",
    darkModeSwitchTitle: "切换到深色模式",
    sidebarMenuLabel: "菜单",
    returnToTopLabel: "回到顶部",
    langMenuLabel: "切换语言",
    skipToContentLabel: "跳到主要内容",
  },
} as const;

function localized(locale: Locale, link: string) {
  return locale === "zh" ? `/zh${link}` : link;
}

function navFor(locale: Locale) {
  return [
    ...SECTIONS.map((section) => ({
      text: section[locale],
      link: localized(locale, section.landing),
      activeMatch: localized(locale, section.match),
    })),
    {
      text: PLAYGROUND[locale],
      link: localized(locale, PLAYGROUND.link),
      activeMatch: localized(locale, "/playground"),
    },
    {
      text: LABELS[locale].reference,
      items: REFERENCE.map((item) => ({
        text: item[locale],
        link: localized(locale, item.link),
      })),
    },
  ] satisfies DefaultTheme.NavItem[];
}

function sidebarFor(locale: Locale) {
  const sidebar: Record<string, DefaultTheme.SidebarItem[]> = {};

  for (const section of SECTIONS) {
    sidebar[localized(locale, section.match)] = [
      {
        text: section[locale],
        items: section.items.map((item) => ({
          text: item[locale],
          link: localized(locale, item.link),
        })),
      },
    ];
  }

  sidebar[localized(locale, "/")] = [
    {
      text: LABELS[locale].reference,
      items: REFERENCE.map((item) => ({
        text: item[locale],
        link: localized(locale, item.link),
      })),
    },
  ];

  return sidebar;
}

function labelsFor(locale: Locale) {
  const labels = LABELS[locale];

  return {
    outline: { level: [2, 3] as [number, number], label: labels.outline },
    docFooter: labels.docFooter,
    lastUpdated: { text: labels.lastUpdated },
    editLink: {
      pattern: `${REPO}/edit/release/docs/:path`,
      text: labels.editLink,
    },
    footer: labels.footer,
    notFound: labels.notFound,
    darkModeSwitchLabel: labels.darkModeSwitchLabel,
    lightModeSwitchTitle: labels.lightModeSwitchTitle,
    darkModeSwitchTitle: labels.darkModeSwitchTitle,
    sidebarMenuLabel: labels.sidebarMenuLabel,
    returnToTopLabel: labels.returnToTopLabel,
    langMenuLabel: labels.langMenuLabel,
    skipToContentLabel: labels.skipToContentLabel,
  };
}

export default defineConfig({
  lang: "en-US",
  title: "Drawdown",
  description: "A semantic diagram language for humans and AI.",
  lastUpdated: true,

  locales: {
    root: {
      label: "English",
      lang: "en-US",
    },
    zh: {
      label: "简体中文",
      lang: "zh-CN",
      link: "/zh/",
      description: "面向人类与 AI 的语义化图形描述语言。",
      themeConfig: {
        nav: navFor("zh"),
        sidebar: sidebarFor("zh"),
        ...labelsFor("zh"),
      },
    },
  },

  markdown: {
    config(md) {
      md.use(taskLists);

      const highlight = md.options.highlight;

      md.options.highlight = (code, lang, attrs) => {
        const mapped = lang === "draw" || lang === "ebnf" ? "txt" : lang;

        return highlight?.(code, mapped, attrs) ?? "";
      };
    },
  },

  vite: {
    esbuild: {
      target: "es2022",
      tsconfigRaw: {
        compilerOptions: {
          target: "ES2022",
        },
      },
    },
    build: {
      target: "es2022",
      rollupOptions: {
        output: {
          hoistTransitiveImports: false,
          manualChunks(id: string) {
            if (
              id.includes("/packages/") ||
              id.includes("/.vitepress/lib/drawdown.ts") ||
              id.includes("/.vitepress/lib/themes.ts")
            ) {
              return "drawdown-engine";
            }

            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: WORKSPACE_ALIAS,
    },
    optimizeDeps: {
      exclude: WORKSPACE_SPECIFIERS,
    },
    ssr: {
      noExternal: WORKSPACE_SPECIFIERS,
    },
    server: {
      fs: {
        allow: [ROOT],
      },
    },
  },

  themeConfig: {
    nav: navFor("en"),
    sidebar: sidebarFor("en"),
    socialLinks: [{ icon: "github", link: REPO }],

    ...labelsFor("en"),

    search: {
      provider: "local",
      options: {
        locales: {
          zh: {
            translations: {
              button: {
                buttonText: "搜索",
                buttonAriaLabel: "搜索",
              },
              modal: {
                displayDetails: "显示详细列表",
                resetButtonTitle: "重置搜索",
                backButtonTitle: "关闭搜索",
                noResultsText: "没有结果",
                footer: {
                  selectText: "选择",
                  selectKeyAriaLabel: "输入",
                  navigateText: "导航",
                  navigateUpKeyAriaLabel: "上箭头",
                  navigateDownKeyAriaLabel: "下箭头",
                  closeText: "关闭",
                  closeKeyAriaLabel: "esc",
                },
              },
            },
          },
        },
      },
    },
  },
});
