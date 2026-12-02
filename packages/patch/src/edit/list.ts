import { type TextEdit } from "../edits.ts";
import { PatchVerificationFailure } from "../errors.ts";

export function setRewrite(
  rewrites: Map<string, TextEdit>,
  key: string,
  edit: TextEdit,
) {
  const existing = rewrites.get(key);

  if (existing && existing.newText !== edit.newText) {
    throw new PatchVerificationFailure(
      "two different rewrites target the same statement",
    );
  }

  rewrites.set(key, edit);
}

export function setDeletion(
  deletions: Map<string, TextEdit>,
  key: string,
  edit: TextEdit,
) {
  const existing = deletions.get(key);

  if (
    existing &&
    (existing.start !== edit.start || existing.end !== edit.end)
  ) {
    throw new PatchVerificationFailure(
      "two different deletions target the same statement",
    );
  }

  deletions.set(key, edit);
}

export function dedupeDeletions(edits: readonly TextEdit[]) {
  const sorted = [...edits].toSorted(
    (first, second) => first.start - second.start || second.end - first.end,
  );

  const kept: TextEdit[] = [];

  for (const edit of sorted) {
    const last = kept[kept.length - 1];

    if (last && edit.start < last.end) {
      if (edit.end <= last.end) continue;

      throw new PatchVerificationFailure("overlapping deletions");
    }

    kept.push(edit);
  }

  return kept;
}

export function sortEdits(edits: readonly TextEdit[]) {
  const sorted = [...edits].toSorted(
    (first, second) => first.start - second.start || first.end - second.end,
  );

  let cursor = 0;

  for (const edit of sorted) {
    if (edit.start < cursor) {
      throw new PatchVerificationFailure(`overlapping edits at ${edit.start}`);
    }

    cursor = edit.end;
  }

  return sorted;
}
