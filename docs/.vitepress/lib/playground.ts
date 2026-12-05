export interface SessionSummary {
  readonly compile: string;
  readonly presentation: string;
  readonly layout: string;
  readonly scene: string;
  readonly reusedView: number;
  readonly rebuiltView: number;
  readonly removedView: number;
  readonly reusedScene: number;
  readonly rebuiltScene: number;
  readonly removedScene: number;
  readonly movedLayout: number;
  readonly keptLayout: number;
  readonly added: readonly string[];
  readonly updated: readonly string[];
  readonly removed: readonly string[];
}
