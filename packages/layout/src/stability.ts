import { type Id } from "@drawdown/core";

/**
 * How a relayout treats the previous layout. The cold mode is the deterministic
 * reference; the stable mode guides layering, order and layer offsets with a
 * previous snapshot (see docs/spec/stable-layout.md).
 */
export type LayoutStability = "cold" | "stable";

/** How many surviving node rectangles changed between two layouts. */
export interface LayoutMovement {
  readonly kept: number;
  readonly moved: number;
  readonly movedIds: readonly Id[];
  readonly added: number;
  readonly removed: number;
}

/**
 * Where one laid-out block (a node or a container block) sat inside its scope.
 *
 * The snapshot is session state for stable repositioning: it never enters the
 * LayoutResult, the View, the IR or the Scene. `scope` is the containment group
 * id, or null for the root scope, so a block that moved to another container is
 * treated as new instead of inheriting a meaningless layer.
 */
export interface BlockSnapshot {
  readonly scope: Id | null;
  readonly layer: number;
  readonly index: number;
  readonly crossOffset: number;
}

/** The previous placement of every block, keyed by block id. */
export interface LayoutSnapshot {
  readonly blocks: ReadonlyMap<Id, BlockSnapshot>;
}
