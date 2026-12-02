/**
 * A replacement of `[start, end)` in the original text. Offsets are UTF-16
 * code-unit indices, the same convention as `SourceSpan`.
 */
export interface TextEdit {
  readonly start: number;
  readonly end: number;
  readonly newText: string;
}

/** The line ending used by the majority of the source text. */
export function lineEndingOf(text: string) {
  const crlf = text.indexOf("\r\n");
  const lf = text.indexOf("\n");
  const cr = text.indexOf("\r");

  const candidates = [
    crlf < 0 ? Number.POSITIVE_INFINITY : crlf,
    lf < 0 ? Number.POSITIVE_INFINITY : lf,
    cr < 0 ? Number.POSITIVE_INFINITY : cr,
  ];

  const first = Math.min(...candidates);

  if (first === Number.POSITIVE_INFINITY) return "\n";

  if (first === crlf) return "\r\n";

  return first === cr ? "\r" : "\n";
}

/**
 * Apply non-overlapping edits to `text`.
 *
 * Edits may be given in any order; they are applied from the end so that
 * earlier offsets stay valid. Overlapping or out-of-range edits are a
 * programming error and throw.
 */
export function applyTextEdits(text: string, edits: readonly TextEdit[]) {
  const sorted = [...edits].toSorted(
    (first, second) => first.start - second.start || first.end - second.end,
  );

  let result = "";
  let cursor = 0;

  for (const edit of sorted) {
    if (
      edit.start < cursor ||
      edit.end < edit.start ||
      edit.end > text.length
    ) {
      throw new RangeError(
        `invalid text edit [${edit.start}, ${edit.end}) at cursor ${cursor}`,
      );
    }

    result += text.slice(cursor, edit.start);

    result += edit.newText;

    cursor = edit.end;
  }

  return result + text.slice(cursor);
}
