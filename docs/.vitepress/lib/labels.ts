export interface LocalizedText {
  readonly en: string;
  readonly zh: string;
}

export interface Labels {
  readonly common: {
    readonly copy: string;
    readonly copied: string;
    readonly copyFailed: string;
    readonly download: string;
    readonly reset: string;
    readonly format: string;
    readonly source: string;
    readonly before: string;
    readonly after: string;
    readonly noResult: string;
    readonly close: string;
    readonly fullSize: string;
  };
  readonly status: {
    readonly valid: string;
    readonly invalid: string;
    readonly incomplete: string;
    readonly error: string;
    readonly warning: string;
    readonly info: string;
  };
  readonly example: {
    readonly open: string;
    readonly intentional: string;
    readonly diagnostics: string;
    readonly noDiagnostics: string;
    readonly levelBasic: string;
    readonly levelIntermediate: string;
    readonly levelAdvanced: string;
  };
  readonly panel: {
    readonly diagram: string;
    readonly svg: string;
    readonly ir: string;
    readonly view: string;
    readonly layout: string;
    readonly scene: string;
    readonly session: string;
  };
  readonly options: {
    readonly direction: string;
    readonly auto: string;
    readonly right: string;
    readonly left: string;
    readonly up: string;
    readonly down: string;
    readonly theme: string;
    readonly defaultTheme: string;
    readonly blueprintTheme: string;
    readonly strict: string;
    readonly draftMode: string;
    readonly strictMode: string;
    readonly preset: string;
    readonly stable: string;
    readonly view: string;
  };
  readonly playground: {
    readonly title: string;
    readonly loading: string;
    readonly engineError: string;
    readonly editorLabel: string;
    readonly rebuilt: string;
    readonly hint: string;
    readonly nodes: string;
    readonly edges: string;
    readonly groups: string;
    readonly canvas: string;
    readonly compile: string;
    readonly presentation: string;
    readonly layout: string;
    readonly scene: string;
    readonly initial: string;
    readonly movedLayout: string;
    readonly noDiagram: string;
    readonly copySvg: string;
    readonly downloadSvg: string;
    readonly formatError: string;
  };
  readonly modes: {
    readonly cached: string;
    readonly patched: string;
    readonly assembled: string;
    readonly full: string;
    readonly projected: string;
    readonly relaid: string;
    readonly reused: string;
    readonly recomputed: string;
    readonly rebuilt: string;
    readonly none: string;
    readonly invalid: string;
  };
  readonly incremental: {
    readonly step: string;
    readonly next: string;
    readonly runAll: string;
    readonly reset: string;
    readonly state: string;
    readonly viewReuse: string;
    readonly sceneReuse: string;
    readonly patch: string;
    readonly added: string;
    readonly updated: string;
    readonly removed: string;
  };
  readonly stability: {
    readonly cold: string;
    readonly stable: string;
    readonly moved: string;
  };
  readonly compiler: {
    readonly document: string;
    readonly draft: string;
    readonly locations: string;
    readonly strictCaveat: string;
  };
  readonly operations: {
    readonly operations: string;
    readonly caveat: string;
  };
  readonly theme: {
    readonly caveat: string;
    readonly sameLayout: string;
  };
  readonly table: {
    readonly type: string;
    readonly capabilities: string;
    readonly properties: string;
    readonly shape: string;
    readonly extends: string;
    readonly traits: string;
    readonly description: string;
    readonly id: string;
  };
}

const EN: Labels = {
  common: {
    after: "After",
    before: "Before",
    close: "Close",
    copy: "Copy",
    copyFailed: "Copy failed",
    copied: "Copied",
    download: "Download",
    format: "Format",
    fullSize: "Full size",
    noResult: "No result",
    reset: "Reset",
    source: "Source",
  },
  compiler: {
    document: "Document",
    draft: "Draft",
    locations: "Locations",
    strictCaveat:
      "Strict turns unresolved references and unknown types into errors.",
  },
  example: {
    diagnostics: "Diagnostics",
    intentional: "Intentional error",
    levelAdvanced: "Advanced",
    levelBasic: "Basic",
    levelIntermediate: "Intermediate",
    noDiagnostics: "No diagnostics",
    open: "Open in playground",
  },
  stability: {
    cold: "Cold layout",
    moved: "moved",
    stable: "Stable layout",
  },
  incremental: {
    added: "added",
    next: "Next edit",
    patch: "Scene patch",
    removed: "removed",
    reset: "Reset",
    runAll: "Run all",
    sceneReuse: "Scene reuse",
    state: "State",
    step: "Step",
    updated: "updated",
    viewReuse: "View reuse",
  },
  modes: {
    assembled: "assembled",
    cached: "cached",
    full: "full",
    invalid: "invalid",
    none: "none",
    patched: "patched",
    projected: "projected",
    rebuilt: "rebuilt",
    recomputed: "recomputed",
    relaid: "relaid",
    reused: "reused",
  },
  operations: {
    caveat:
      "The browser playground does not run semantic operations: revision hashing uses Node crypto. These results are produced by the same engine and verified by tests.",
    operations: "Operations",
  },
  options: {
    auto: "Auto",
    blueprintTheme: "Blueprint",
    stable: "Stable layout",
    defaultTheme: "Default",
    direction: "Direction",
    down: "Down",
    draftMode: "Draft",
    left: "Left",
    preset: "Example",
    right: "Right",
    strict: "Strict",
    strictMode: "Strict",
    theme: "Theme",
    up: "Up",
    view: "View",
  },
  panel: {
    diagram: "Diagram",
    ir: "IR",
    layout: "Layout",
    scene: "Scene",
    session: "Session",
    svg: "SVG",
    view: "View",
  },
  playground: {
    canvas: "Canvas",
    compile: "Compile",
    copySvg: "Copy SVG",
    downloadSvg: "Download SVG",
    editorLabel: "Drawdown source editor",
    edges: "edges",
    engineError:
      "The compiler could not be loaded. Run the docs site from the repository with pnpm dev.",
    formatError: "Cannot format while the document has syntax errors.",
    groups: "groups",
    hint: "Edits are local to this page. Use an example preset to start again.",
    initial: "Initial build",
    layout: "Layout",
    movedLayout: "Layout movement",
    loading: "Loading compiler...",
    noDiagram: "No diagram for this document",
    nodes: "nodes",
    presentation: "Presentation",
    rebuilt: "Session rebuilt",
    scene: "Scene",
    title: "Playground",
  },
  status: {
    error: "Error",
    incomplete: "Incomplete",
    info: "Info",
    invalid: "Invalid",
    valid: "Valid",
    warning: "Warning",
  },
  theme: {
    caveat:
      "Blueprint is a built-in theme. Declared themes are applied by default; use the Theme control to compare them. A theme with a geometry object also moves the layout.",
    sameLayout: "Same layout, different paint",
  },
  table: {
    capabilities: "Capabilities",
    extends: "Extends",
    properties: "Properties",
    shape: "Shape",
    description: "Description",
    id: "id",
    traits: "Traits",
    type: "Type",
  },
};

const ZH: Labels = {
  common: {
    after: "之后",
    before: "之前",
    close: "关闭",
    copy: "复制",
    copyFailed: "复制失败",
    copied: "已复制",
    download: "下载",
    format: "格式化",
    fullSize: "原始大小",
    noResult: "暂无结果",
    reset: "重置",
    source: "源码",
  },
  compiler: {
    document: "文档",
    draft: "草稿",
    locations: "源位置",
    strictCaveat: "Strict 会把未解析引用和未知类型升级为错误。",
  },
  example: {
    diagnostics: "诊断",
    intentional: "这是有意的错误",
    levelAdvanced: "进阶",
    levelBasic: "基础",
    levelIntermediate: "中级",
    noDiagnostics: "没有诊断",
    open: "在 Playground 中打开",
  },
  stability: {
    cold: "冷布局",
    moved: "移动",
    stable: "稳定布局",
  },
  incremental: {
    added: "新增",
    next: "下一步编辑",
    patch: "Scene Patch",
    removed: "移除",
    reset: "重置",
    runAll: "全部执行",
    sceneReuse: "Scene 复用",
    state: "状态",
    step: "步骤",
    updated: "更新",
    viewReuse: "View 复用",
  },
  modes: {
    assembled: "assembled",
    cached: "cached",
    full: "full",
    invalid: "invalid",
    none: "none",
    patched: "patched",
    projected: "projected",
    rebuilt: "rebuilt",
    recomputed: "recomputed",
    relaid: "relaid",
    reused: "reused",
  },
  operations: {
    caveat:
      "浏览器中的 Playground 不执行语义操作：Revision 哈希依赖 Node crypto。这里的输出由同一引擎在构建期生成，并由测试验证。",
    operations: "操作",
  },
  options: {
    auto: "自动",
    blueprintTheme: "Blueprint",
    stable: "稳定布局",
    defaultTheme: "默认",
    direction: "方向",
    down: "向下",
    draftMode: "Draft",
    left: "向左",
    preset: "示例",
    right: "向右",
    strict: "Strict",
    strictMode: "Strict",
    theme: "主题",
    up: "向上",
    view: "视图",
  },
  panel: {
    diagram: "图",
    ir: "IR",
    layout: "布局",
    scene: "场景",
    session: "会话",
    svg: "SVG",
    view: "视图",
  },
  playground: {
    canvas: "画布",
    compile: "编译",
    copySvg: "复制 SVG",
    downloadSvg: "下载 SVG",
    editorLabel: "Drawdown 源码编辑器",
    edges: "条边",
    engineError: "编译器加载失败。请在仓库根目录通过 pnpm dev 启动文档站。",
    formatError: "文档还有语法错误，无法格式化。",
    groups: "个组",
    hint: "编辑只保留在当前页面。想重新开始，可以载入一个示例。",
    initial: "初始构建",
    layout: "布局",
    movedLayout: "布局位移",
    loading: "正在加载编译器……",
    noDiagram: "当前文档没有可渲染的图",
    nodes: "个节点",
    presentation: "呈现",
    rebuilt: "会话已重建",
    scene: "场景",
    title: "Playground",
  },
  status: {
    error: "错误",
    incomplete: "不完整",
    info: "信息",
    invalid: "无效",
    valid: "有效",
    warning: "警告",
  },
  theme: {
    caveat:
      "Blueprint 是内置主题。文档声明的主题默认生效；用 Theme 控件比较不同主题。带 geometry 对象的主题会同时移动布局。",
    sameLayout: "布局相同，绘制不同",
  },
  table: {
    capabilities: "能力",
    extends: "继承",
    properties: "属性",
    shape: "形状",
    description: "说明",
    id: "id",
    traits: "Trait",
    type: "类型",
  },
};

export function labelsFor(lang: string) {
  return lang.toLowerCase().startsWith("zh") ? ZH : EN;
}

export function pickText(text: LocalizedText, lang: string) {
  return lang.toLowerCase().startsWith("zh") ? text.zh : text.en;
}

export function isChinese(lang: string) {
  return lang.toLowerCase().startsWith("zh");
}
