import { type SourceSpan } from "@drawdown/core";
import { type TextChange } from "@drawdown/language";

export function mapSpan(span: SourceSpan, change: TextChange) {
  if (change.start === change.end) {
    if (span.start === span.end) {
      const offset =
        span.start < change.start
          ? span.start
          : span.start + change.newText.length;

      return { start: offset, end: offset };
    }

    return {
      start:
        span.start < change.start
          ? span.start
          : span.start + change.newText.length,
      end:
        span.end <= change.start ? span.end : span.end + change.newText.length,
    };
  }

  const delta = change.newText.length - (change.end - change.start);

  return {
    start: mapReplacementOffset(span.start, change, delta),
    end: mapReplacementOffset(span.end, change, delta),
  };
}

function mapReplacementOffset(
  offset: number,
  change: TextChange,
  delta: number,
) {
  if (offset <= change.start) return offset;

  if (offset >= change.end) return offset + delta;

  return change.start + Math.min(offset - change.start, change.newText.length);
}

export function spanKey(span: SourceSpan) {
  return `${span.start}:${span.end}`;
}
