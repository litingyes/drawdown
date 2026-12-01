import { defineConfig } from "vitepress";
import taskLists from "markdown-it-task-lists";

const REPO = "https://github.com/litingyes/drawdown";

export default defineConfig({
  lang: "zh-CN",
  title: "Drawdown",
  description: "面向人类与 AI 的语义化图形描述语言。",
  lastUpdated: true,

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

  themeConfig: {
    nav: [
      { text: "指南", link: "/guide/getting-started", activeMatch: "/guide/" },
      { text: "设计文档", link: "/rfc/0001-foundations", activeMatch: "/rfc/" },
      { text: "规范", link: "/spec/grammar", activeMatch: "/spec/" },
      {
        text: "参考",
        items: [
          { text: "决策日志", link: "/decisions" },
          { text: "术语表", link: "/glossary" },
          { text: "路线图", link: "/roadmap" },
        ],
      },
    ],

    sidebar: {
      "/guide/": [
        {
          text: "指南",
          items: [
            { text: "快速开始", link: "/guide/getting-started" },
            { text: "文档导读", link: "/guide/" },
          ],
        },
      ],
      "/rfc/": [
        {
          text: "设计文档（RFC）",
          items: [
            { text: "0001 · 基础与架构", link: "/rfc/0001-foundations" },
            { text: "0002 · 核心语义模型", link: "/rfc/0002-core-model" },
            { text: "0003 · DSL 语法", link: "/rfc/0003-dsl" },
            { text: "0004 · 编译器架构", link: "/rfc/0004-compiler" },
            { text: "0005 · View 与布局", link: "/rfc/0005-view-layout" },
            { text: "0006 · 主题与渲染", link: "/rfc/0006-theme-renderer" },
            {
              text: "0007 · 扩展、AI 协议与交互",
              link: "/rfc/0007-extensions-ai",
            },
          ],
        },
      ],
      "/spec/": [
        {
          text: "规范",
          items: [
            { text: "V1 语法规范", link: "/spec/grammar" },
            { text: "V1 IR 规范", link: "/spec/ir" },
          ],
        },
      ],
      "/": [
        {
          text: "参考",
          items: [
            { text: "决策日志", link: "/decisions" },
            { text: "术语表", link: "/glossary" },
            { text: "路线图", link: "/roadmap" },
          ],
        },
      ],
    },

    socialLinks: [{ icon: "github", link: REPO }],

    outline: { level: [2, 3], label: "本页目录" },
    docFooter: { prev: "上一篇", next: "下一篇" },
    lastUpdated: { text: "最后更新" },

    editLink: {
      pattern: `${REPO}/edit/release/docs/:path`,
      text: "在 GitHub 上编辑此页",
    },

    footer: {
      message: "基于 MIT 许可证发布",
      copyright: "© 2026 Drawdown · v0.1 实验性",
    },

    search: {
      provider: "local",
      options: {
        locales: {
          root: {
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
  },
});
