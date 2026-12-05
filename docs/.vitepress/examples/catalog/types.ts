import { type PropertySchema } from "@drawdown/schema";
import { type LocalizedText } from "../../lib/labels.ts";
import {
  type Direction,
  type RenderedDiagnostic,
  type SourceLocationView,
  type ThemeKey,
} from "../../lib/types.ts";

export type ExamplePage =
  | "overview"
  | "model"
  | "relationships"
  | "views"
  | "themes"
  | "icons"
  | "compiler"
  | "operations"
  | "incremental"
  | "tooling";

export type ExampleLevel = "basic" | "intermediate" | "advanced";

export type ExampleStatus = "valid" | "invalid" | "incomplete";

export interface ExampleSpec {
  readonly id: string;
  readonly page: ExamplePage;
  readonly title: LocalizedText;
  readonly summary: LocalizedText;
  readonly level: ExampleLevel;
  readonly source: string;
  readonly expect?: ExampleStatus;
  readonly diagnosticCodes?: readonly string[];
  readonly direction?: Direction;
  readonly strict?: boolean;
  readonly theme?: string;
  readonly view?: string;
  readonly variants?: {
    readonly directions?: boolean;
    readonly themes?: readonly ThemeKey[];
    readonly strict?: boolean;
  };
  readonly inspect?: boolean;
  readonly gallery?: boolean;
}

export interface VariantView {
  readonly status: ExampleStatus;
  readonly diagnostics: readonly RenderedDiagnostic[];
  readonly svg?: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ExampleVariants {
  readonly directions?: Partial<Record<Direction, VariantView>>;
  readonly themes?: Partial<Record<ThemeKey, VariantView>>;
  readonly strict?: {
    readonly draft: VariantView;
    readonly strict: VariantView;
  };
}

export interface ExampleView extends VariantView {
  readonly id: string;
  readonly page: ExamplePage;
  readonly title: LocalizedText;
  readonly summary: LocalizedText;
  readonly level: ExampleLevel;
  readonly source: string;
  readonly view?: string;
  readonly document?: unknown;
  readonly draft?: unknown;
  readonly locations?: readonly SourceLocationView[];
  readonly variants?: ExampleVariants;
}

export interface ManifestTypeView {
  readonly id: string;
  readonly capabilities: readonly string[];
  readonly shape?: string;
  readonly schema?: PropertySchema;
  readonly description?: string;
  readonly extends?: string;
}

export interface ManifestTraitView {
  readonly id: string;
  readonly schema?: PropertySchema;
  readonly description?: string;
}

export interface ManifestView {
  readonly types: readonly ManifestTypeView[];
  readonly traits: readonly ManifestTraitView[];
}

export interface ExampleData {
  readonly examples: Readonly<Record<string, ExampleView>>;
  readonly gallery: readonly string[];
  readonly manifest: ManifestView;
  readonly operations: Readonly<Record<string, VariantView>>;
}

export interface ExamplePageInfo {
  readonly id: ExamplePage;
  readonly slug: string;
  readonly title: LocalizedText;
}

export const EXAMPLE_PAGES: readonly ExamplePageInfo[] = [
  {
    id: "overview",
    slug: "index",
    title: { en: "Examples", zh: "示例" },
  },
  {
    id: "model",
    slug: "model",
    title: { en: "Model", zh: "模型" },
  },
  {
    id: "relationships",
    slug: "relationships",
    title: { en: "Relationships", zh: "关系" },
  },
  {
    id: "views",
    slug: "views",
    title: { en: "View and layout", zh: "视图与布局" },
  },
  {
    id: "themes",
    slug: "themes",
    title: { en: "Theme and rendering", zh: "主题与渲染" },
  },
  {
    id: "icons",
    slug: "icons",
    title: { en: "Icons and images", zh: "图标与图片" },
  },
  {
    id: "compiler",
    slug: "compiler",
    title: { en: "Compiler and diagnostics", zh: "编译器与诊断" },
  },
  {
    id: "operations",
    slug: "operations",
    title: { en: "Semantic operations", zh: "语义操作" },
  },
  {
    id: "incremental",
    slug: "incremental",
    title: { en: "Incremental sessions", zh: "增量会话" },
  },
  {
    id: "tooling",
    slug: "tooling",
    title: { en: "Tooling", zh: "工具链" },
  },
];

export const PAGE_BY_ID = new Map(
  EXAMPLE_PAGES.map((page) => [page.id, page] as const),
);

export const PLAYGROUND_DEFAULT_ID = "tour-order-system";
