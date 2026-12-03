import {
  type CompileResult,
  type CompileSessionStats,
} from "@drawdown/compiler";
import { type LayoutResult } from "@drawdown/layout";
import { type ViewProjection } from "@drawdown/view";

export type PipelineMode =
  | "cached"
  | "projected"
  | "relaid"
  | "full"
  | "invalid";

export type LayoutReuse = "reused" | "recomputed" | "none";

export interface PipelineResult extends CompileResult {
  readonly view?: ViewProjection;
  readonly layout?: LayoutResult;
}

export interface PipelineStats {
  readonly mode: PipelineMode;
  readonly compile: CompileSessionStats;
  readonly reusedViewItems: number;
  readonly rebuiltViewItems: number;
  readonly removedViewItems: number;
  readonly layout: LayoutReuse;
}

export interface PipelineUpdate extends PipelineResult {
  readonly stats: PipelineStats;
}
