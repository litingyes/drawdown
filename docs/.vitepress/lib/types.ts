export type Direction = "right" | "left" | "up" | "down";

export type ThemeKey = "default" | "blueprint";

export interface RenderedDiagnostic {
  readonly severity: "error" | "warning" | "info";
  readonly code: string;
  readonly message: string;
  readonly line?: number;
  readonly column?: number;
  readonly offset?: number;
  readonly path?: string;
}

export interface SourceLocationView {
  readonly id: string;
  readonly kind: string;
  readonly declaration: string;
  readonly alias: string;
  readonly line: number;
  readonly column: number;
}
