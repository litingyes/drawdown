/**
 * Source text handling shared by the language frontend and the CLI.
 *
 * Offsets are UTF-16 code-unit indices into `SourceFile.text`, matching
 * JavaScript string indexing. Lines and columns are 1-based for humans.
 */
export interface Position {
  readonly offset: number;
  readonly line: number;
  readonly column: number;
}

export interface SourceSpan {
  readonly start: number;
  readonly end: number;
}

export interface SourceFile {
  readonly path: string;
  readonly text: string;
  readonly lineStarts: readonly number[];
}

export function createSourceFile(text: string, path = "<input>") {
  const lineStarts: number[] = [0];

  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);

    if (code === 13) {
      if (text.charCodeAt(index + 1) === 10) index += 1;

      lineStarts.push(index + 1);
    } else if (code === 10) {
      lineStarts.push(index + 1);
    }
  }

  return { path, text, lineStarts };
}

export function positionAt(file: SourceFile, offset: number) {
  const clamped = Math.max(0, Math.min(offset, file.text.length));
  let low = 0;
  let high = file.lineStarts.length - 1;

  while (low < high) {
    const middle = (low + high + 1) >> 1;

    if ((file.lineStarts[middle] ?? 0) <= clamped) low = middle;
    else high = middle - 1;
  }

  const lineStart = file.lineStarts[low] ?? 0;

  return { offset: clamped, line: low + 1, column: clamped - lineStart + 1 };
}

export function span(start: number, end: number) {
  return { start, end };
}

export function spanText(file: SourceFile, target: SourceSpan) {
  return file.text.slice(target.start, target.end);
}

export function locationOf(file: SourceFile, target: SourceSpan) {
  const position = positionAt(file, target.start);

  return `${file.path}:${position.line}:${position.column}`;
}

/** Merge two spans into the smallest span covering both. */
export function mergeSpans(first: SourceSpan, second: SourceSpan) {
  return {
    start: Math.min(first.start, second.start),
    end: Math.max(first.end, second.end),
  };
}
