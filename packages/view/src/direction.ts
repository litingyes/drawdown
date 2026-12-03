export type Direction = "right" | "left" | "up" | "down";

export const DIRECTIONS: readonly Direction[] = ["right", "left", "up", "down"];

export function isDirection(value: unknown): value is Direction {
  return (
    value === "right" || value === "left" || value === "up" || value === "down"
  );
}
