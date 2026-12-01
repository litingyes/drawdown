import { type Point, type Rect } from "./graph.ts";

export function round(value: number, digits = 2) {
  const factor = 10 ** digits;

  return Math.round(value * factor) / factor;
}

export function centerOf(rect: Rect) {
  return {
    x: round(rect.x + rect.width / 2),
    y: round(rect.y + rect.height / 2),
  };
}

export function rightOf(rect: Rect) {
  return rect.x + rect.width;
}

export function bottomOf(rect: Rect) {
  return rect.y + rect.height;
}

export function unionRects(rects: readonly Rect[]) {
  if (rects.length === 0) return null;

  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;

  for (const rect of rects) {
    left = Math.min(left, rect.x);

    top = Math.min(top, rect.y);

    right = Math.max(right, rightOf(rect));

    bottom = Math.max(bottom, bottomOf(rect));
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function expandRect(rect: Rect, padding: number) {
  return {
    x: rect.x - padding,
    y: rect.y - padding,
    width: rect.width + padding * 2,
    height: rect.height + padding * 2,
  };
}

/**
 * Intersection of the ray from the rect center towards `towards` with the
 * rect boundary. Used to start and end straight edges at the node border.
 */
export function clipFromCenter(rect: Rect, towards: Point) {
  const center = centerOf(rect);
  const dx = towards.x - center.x;
  const dy = towards.y - center.y;

  if (dx === 0 && dy === 0) return center;

  const scaleX =
    dx === 0 ? Number.POSITIVE_INFINITY : rect.width / 2 / Math.abs(dx);

  const scaleY =
    dy === 0 ? Number.POSITIVE_INFINITY : rect.height / 2 / Math.abs(dy);

  const scale = Math.min(scaleX, scaleY);

  return {
    x: round(center.x + dx * scale),
    y: round(center.y + dy * scale),
  };
}

export function boundaryPoint(
  rect: Rect,
  side: "top" | "bottom" | "left" | "right",
) {
  const centerX = round(rect.x + rect.width / 2);
  const centerY = round(rect.y + rect.height / 2);

  const points = {
    top: { x: centerX, y: round(rect.y) },
    bottom: { x: centerX, y: round(rect.y + rect.height) },
    left: { x: round(rect.x), y: centerY },
    right: { x: round(rect.x + rect.width), y: centerY },
  } satisfies Record<"top" | "bottom" | "left" | "right", Point>;

  return points[side];
}

export function polylineLength(points: readonly Point[]) {
  let total = 0;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;

    total += Math.hypot(current.x - previous.x, current.y - previous.y);
  }

  return total;
}

export function pointAtHalf(points: readonly Point[]) {
  if (points.length === 0) return { x: 0, y: 0 };

  const half = polylineLength(points) / 2;
  let walked = 0;

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]!;
    const current = points[index]!;
    const segment = Math.hypot(current.x - previous.x, current.y - previous.y);

    if (walked + segment >= half && segment > 0) {
      const ratio = (half - walked) / segment;

      return {
        x: round(previous.x + (current.x - previous.x) * ratio),
        y: round(previous.y + (current.y - previous.y) * ratio),
      };
    }

    walked += segment;
  }

  const last = points[points.length - 1]!;

  return { x: last.x, y: last.y };
}
