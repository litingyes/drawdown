/** A reference as written, split into its pack and icon name. */
export interface IconReference {
  readonly pack: string;
  readonly name: string;
}

const PACK = /^[A-Za-z0-9_.-]+$/;
const NAME = /^[A-Za-z0-9_.-]+$/;
const REFERENCE = /^(?:none|[A-Za-z0-9_.-]+:[A-Za-z0-9_.-]+)$/;

/** The longest reference a document or theme may write. */
export const MAX_REFERENCE_LENGTH = 128;

/**
 * Split a `pack:name` icon reference. `none` is the explicit "no icon" value.
 * Undefined when the text is not a reference this package accepts.
 */
export function normalizeIconReference(
  value: string,
): IconReference | undefined {
  if (value.length === 0 || value.length > MAX_REFERENCE_LENGTH) {
    return undefined;
  }

  if (value === "none") return undefined;

  const colon = value.indexOf(":");

  if (colon <= 0 || colon === value.length - 1) return undefined;

  const pack = value.slice(0, colon);
  const name = value.slice(colon + 1);

  if (!PACK.test(pack) || !NAME.test(name)) return undefined;

  return { pack, name };
}

/** Whether `value` is `none` or a `pack:name` reference. */
export function isIconReference(value: string) {
  return REFERENCE.test(value) && value.length <= MAX_REFERENCE_LENGTH;
}
