export {
  isIconReference,
  MAX_REFERENCE_LENGTH,
  normalizeIconReference,
  type IconReference,
} from "./name.ts";

export {
  buildGlyph,
  getIconData,
  iconBox,
  type IconBox,
  type IconData,
} from "./resolve.ts";

export {
  convertIconBody,
  decodeEntities,
  type ConvertedBody,
} from "./sanitize.ts";

export { unknownGlyph } from "./builtin.ts";

export {
  validateImageUrl,
  type ImageUrlOptions,
  type ImageUrlResult,
} from "./url.ts";

export {
  createIconRegistry,
  defaultIconRegistry,
  parseIconPack,
  type IconRegistry,
} from "./registry.ts";

export {
  type GlyphAttribute,
  type GlyphElement,
  type IconForm,
  type IconGlyph,
  type IconPack,
  type IconPackResult,
  type IconPosition,
  type IconResolution,
  type IconResolver,
  type IconifyAlias,
  type IconifyIcon,
  type IconifyJSON,
  type ImageFit,
} from "./types.ts";
