export type DiffKind = "same" | "add" | "remove";

export interface DiffLine {
  readonly kind: DiffKind;
  readonly text: string;
}

export interface LineDiff {
  readonly before: readonly DiffLine[];
  readonly after: readonly DiffLine[];
}

export function diffLines(before: string, after: string) {
  const previous = lines(before);
  const next = lines(after);
  let prefix = 0;

  while (
    prefix < previous.length &&
    prefix < next.length &&
    previous[prefix] === next[prefix]
  ) {
    prefix += 1;
  }

  let suffix = 0;

  while (
    suffix < previous.length - prefix &&
    suffix < next.length - prefix &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const previousMiddle = previous.slice(prefix, previous.length - suffix);
  const nextMiddle = next.slice(prefix, next.length - suffix);

  return {
    before: [
      ...previous.slice(0, prefix).map((text) => same(text)),
      ...previousMiddle.map((text) => ({ kind: "remove" as const, text })),
      ...previous.slice(previous.length - suffix).map((text) => same(text)),
    ],
    after: [
      ...next.slice(0, prefix).map((text) => same(text)),
      ...nextMiddle.map((text) => ({ kind: "add" as const, text })),
      ...next.slice(next.length - suffix).map((text) => same(text)),
    ],
  };
}

function lines(text: string) {
  if (text.length === 0) return [];

  return text.replace(/\n$/, "").split("\n");
}

function same(text: string) {
  return { kind: "same", text } satisfies DiffLine;
}
