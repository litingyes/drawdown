/** An image URL accepted by the renderer. */
export type ImageUrlResult =
  | { readonly status: "ok"; readonly href: string }
  | { readonly status: "invalid"; readonly reason: string };

export interface ImageUrlOptions {
  /** Allow `http:`/`https:`; embedded `data:image` URLs stay allowed. */
  readonly external?: boolean;
}

const MAX_URL = 100_000;
// eslint-disable-next-line no-control-regex -- a URL must not contain control characters
const CONTROL = /[\u0000-\u001f\u007f]/u;

const SAFE_DATA =
  /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validate an image reference for a static SVG. The renderer never fetches;
 * it only embeds the URL. Script-capable schemes and SVG data URLs are
 * rejected.
 */
export function validateImageUrl(
  value: string,
  options: ImageUrlOptions = {},
): ImageUrlResult {
  const href = value.trim();

  if (href.length === 0) {
    return { status: "invalid", reason: "the image URL is empty" };
  }

  if (href.length > MAX_URL) {
    return { status: "invalid", reason: "the image URL is too long" };
  }

  if (CONTROL.test(href)) {
    return {
      status: "invalid",
      reason: "the image URL contains control characters",
    };
  }

  if (SAFE_DATA.test(href)) return { status: "ok", href };

  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();

  if (scheme === undefined) {
    return {
      status: "invalid",
      reason: "the image URL must be absolute (https:, http: or data:image)",
    };
  }

  if (scheme === "http" || scheme === "https") {
    if (options.external === false) {
      return {
        status: "invalid",
        reason: "external images are disabled",
      };
    }

    if (!/^https?:\/\/[^\s]+$/i.test(href)) {
      return { status: "invalid", reason: "the image URL is malformed" };
    }

    return { status: "ok", href };
  }

  return {
    status: "invalid",
    reason: `the image scheme \`${scheme}\` is not supported`,
  };
}
