import { type ViewSpec } from "@drawdown/compiler";
import { isDirection, type Direction } from "@drawdown/view";

/**
 * Resolve the view direction the same way the CLI does: an explicit override
 * wins, then the first view declaration, then downward.
 */
export function viewDirection(
  views: readonly ViewSpec[],
  override?: Direction,
) {
  if (override !== undefined) return override;

  const value = views[0]?.options["direction"];

  return isDirection(value) ? value : "down";
}
