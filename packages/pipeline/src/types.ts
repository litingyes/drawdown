import {
  type CompileResult,
  type CompileSessionStats,
} from "@drawdown/compiler";
import { type Diagnostic } from "@drawdown/core";
import { type LayoutMovement, type LayoutResult } from "@drawdown/layout";
import { type SceneGraph, type ScenePatch } from "@drawdown/renderer";
import { type Theme } from "@drawdown/theme";
import { type ViewProjection } from "@drawdown/view";

export type PipelineMode =
  | "cached"
  | "projected"
  | "relaid"
  | "full"
  | "invalid"
  | "no-view"
  | "no-theme";

export type LayoutReuse = "reused" | "recomputed" | "none";

export interface ViewSelectionError {
  readonly code: "unknown-view";
  readonly selector: string;
}

export interface ThemeSelectionError {
  readonly code: "unknown-theme";
  readonly selector: string;
}

export interface PipelineResult extends CompileResult {
  readonly view?: ViewProjection;
  readonly layout?: LayoutResult;
  readonly scene?: SceneGraph;
  readonly theme?: Theme;
  /** Non-fatal icon/image problems met while presenting. */
  readonly warnings?: readonly Diagnostic[];
  readonly viewError?: ViewSelectionError;
  readonly themeError?: ThemeSelectionError;
}

export interface PipelineStats {
  readonly mode: PipelineMode;
  readonly compile: CompileSessionStats;
  readonly reusedViewItems: number;
  readonly rebuiltViewItems: number;
  readonly removedViewItems: number;
  readonly layout: LayoutReuse;
  readonly scene: "reused" | "patched" | "rebuilt" | "none";
  readonly reusedSceneObjects: number;
  readonly rebuiltSceneObjects: number;
  readonly removedSceneObjects: number;
  /** Surviving nodes whose rectangle changed in the last relayout. */
  readonly movedLayoutObjects: number;
  /** Surviving nodes whose rectangle stayed identical in the last relayout. */
  readonly keptLayoutObjects: number;
}

export interface PipelineUpdate extends PipelineResult {
  readonly stats: PipelineStats;
  readonly scenePatch?: ScenePatch;
  /** Present when a previous layout existed; node rectangles only. */
  readonly movement?: LayoutMovement;
}
