import { type GlyphAttribute, type GlyphElement } from "./types.ts";

/**
 * Turn an Iconify body into allow-listed glyph nodes.
 *
 * Icon bodies are untrusted data. Only the shapes, groups and text below are
 * kept, with checked presentation attributes. Anything that can load, script,
 * mask, clip or reference other content is dropped, and a `url(…)` paint
 * becomes `currentColor`. Each such change is reported as `simplified`.
 */

export interface ConvertedBody {
  readonly nodes: readonly GlyphElement[];
  /** Something that draws was dropped or repainted. */
  readonly simplified: boolean;
}

type Tag = GlyphElement["tag"];

const SHAPES: ReadonlySet<string> = new Set([
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
]);

const TEXT_TAGS: ReadonlySet<string> = new Set(["text", "tspan"]);

const SILENT: ReadonlySet<string> = new Set(["title", "desc", "metadata"]);

const MAX_DEPTH = 16;
const MAX_OPEN = 256;
const MAX_NODES = 2000;
const MAX_TEXT = 2000;
const MAX_PATH = 20000;
const MAX_BODY = 100_000;

const NAME = /[A-Za-z_][\w:.-]*/y;
const SPACE = /\s*/y;
const ATTR_NAME = /[^\s=/>"']+/y;
const UNQUOTED = /[^\s>]+/y;

const INVALID_XML =
  // eslint-disable-next-line no-control-regex -- stripping XML-invalid characters is the point
  /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]|[\ud800-\udfff]/gu;

interface StartTag {
  readonly kind: "open";
  readonly name: string;
  readonly attrs: readonly (readonly [string, string])[];
  readonly selfClosing: boolean;
}

interface EndTag {
  readonly kind: "close";
  readonly name: string;
}

interface TextEvent {
  readonly kind: "text";
  readonly text: string;
}

type Event = StartTag | EndTag | TextEvent;

/** Decode the character references icon packs actually use. Unknown ones stay. */
export function decodeEntities(value: string) {
  return value.replace(
    /&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi,
    (
      match,
      decimal: string | undefined,
      hex: string | undefined,
      named: string | undefined,
    ) => {
      if (decimal !== undefined) return codePoint(Number(decimal), match);

      if (hex !== undefined) return codePoint(Number.parseInt(hex, 16), match);

      switch (named?.toLowerCase()) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        case "nbsp":
          return "\u00a0";
        default:
          return match;
      }
    },
  );
}

function codePoint(value: number, fallback: string) {
  if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) {
    return fallback;
  }

  try {
    return String.fromCodePoint(value);
  } catch {
    return fallback;
  }
}

function stickyAt(re: RegExp, text: string, at: number) {
  re.lastIndex = at;

  return re.exec(text)?.[0];
}

function skipTo(text: string, from: number, close: string) {
  const at = text.indexOf(close, from);

  return at === -1 ? -1 : at + close.length;
}

function tokenize(source: string) {
  const events: Event[] = [];
  let index = 0;
  let truncated = false;

  while (index < source.length) {
    const lt = source.indexOf("<", index);

    if (lt === -1) {
      const text = source.slice(index);

      if (text.length > 0) events.push({ kind: "text", text });

      break;
    }

    if (lt > index)
      events.push({ kind: "text", text: source.slice(index, lt) });

    index = lt;

    if (source.startsWith("<!--", index)) {
      const end = skipTo(source, index + 4, "-->");

      if (end === -1) {
        truncated = true;

        break;
      }

      index = end;

      continue;
    }

    if (source.startsWith("<![CDATA[", index)) {
      const end = skipTo(source, index + 9, "]]>");

      if (end === -1) {
        truncated = true;

        break;
      }

      events.push({ kind: "text", text: source.slice(index + 9, end - 3) });

      index = end;

      continue;
    }

    if (source.startsWith("<!", index) || source.startsWith("<?", index)) {
      const end = skipTo(source, index + 2, ">");

      if (end === -1) {
        truncated = true;

        break;
      }

      index = end;

      continue;
    }

    if (source.startsWith("</", index)) {
      const name = stickyAt(NAME, source, index + 2);

      if (name === undefined) {
        events.push({ kind: "text", text: "<" });

        index += 1;

        continue;
      }

      const end = skipTo(source, index + 2 + name.length, ">");

      if (end === -1) {
        truncated = true;

        break;
      }

      events.push({ kind: "close", name });

      index = end;

      continue;
    }

    const name = stickyAt(NAME, source, index + 1);

    if (name === undefined) {
      events.push({ kind: "text", text: "<" });

      index += 1;

      continue;
    }

    const parsed = readStartTag(source, name, index + 1 + name.length);

    if (parsed === undefined) {
      truncated = true;

      break;
    }

    events.push(parsed.tag);

    index = parsed.end;
  }

  return { events, truncated };
}

function readStartTag(source: string, name: string, from: number) {
  const attrs: (readonly [string, string])[] = [];
  let index = from;

  for (;;) {
    index += stickyAt(SPACE, source, index)?.length ?? 0;

    if (index >= source.length) return undefined;

    if (source[index] === ">") {
      return {
        tag: { kind: "open", name, attrs, selfClosing: false } as const,
        end: index + 1,
      };
    }

    if (source[index] === "/" && source[index + 1] === ">") {
      return {
        tag: { kind: "open", name, attrs, selfClosing: true } as const,
        end: index + 2,
      };
    }

    const attrName = stickyAt(ATTR_NAME, source, index);

    if (attrName === undefined) {
      index += 1;

      continue;
    }

    index += attrName.length;

    index += stickyAt(SPACE, source, index)?.length ?? 0;

    let value = "";

    if (source[index] === "=") {
      index += 1;

      index += stickyAt(SPACE, source, index)?.length ?? 0;

      const quote = source[index];

      if (quote === '"' || quote === "'") {
        const end = source.indexOf(quote, index + 1);

        if (end === -1) return undefined;

        value = source.slice(index + 1, end);

        index = end + 1;
      } else {
        value = stickyAt(UNQUOTED, source, index) ?? "";

        index += value.length;
      }
    }

    attrs.push([attrName, decodeEntities(value)]);
  }
}

function isTag(name: string): name is Tag {
  return SHAPES.has(name) || TEXT_TAGS.has(name);
}

interface Frame {
  readonly tag: Tag | "";
  readonly keep: boolean;
  readonly attrs: Record<string, GlyphAttribute>;
  readonly children: (GlyphElement | string)[];
}

/** Convert one icon body. Never throws; malformed input is dropped. */
export function convertIconBody(body: string): ConvertedBody {
  if (body.length > MAX_BODY) {
    return { nodes: [], simplified: true };
  }

  const { events, truncated } = tokenize(body);

  let simplified = truncated;

  const root: Frame = { tag: "", keep: true, attrs: {}, children: [] };
  const stack: Frame[] = [root];
  const skip: string[] = [];
  let nodes = 0;

  const append = (node: GlyphElement | string) => {
    const top = stack[stack.length - 1];

    if (top === undefined || !top.keep) return;

    if (typeof node === "string") {
      if (!TEXT_TAGS.has(top.tag)) return;

      const last = top.children.length - 1;

      if (typeof top.children[last] === "string") {
        const merged = `${top.children[last].slice(0, MAX_TEXT)}${node}`;

        top.children[last] = merged.slice(0, MAX_TEXT);
      } else {
        top.children.push(node.slice(0, MAX_TEXT));
      }

      return;
    }

    if (nodes >= MAX_NODES) {
      simplified = true;

      return;
    }

    nodes += 1;

    top.children.push(node);
  };

  for (const event of events) {
    if (skip.length > 0) {
      if (event.kind === "open") {
        if (!event.selfClosing) skip.push(event.name);
      } else if (event.kind === "close") {
        for (let i = skip.length - 1; i >= 0; i -= 1) {
          if (skip[i] === event.name) {
            skip.length = i;

            break;
          }
        }
      }

      continue;
    }

    if (event.kind === "text") {
      const top = stack[stack.length - 1];

      if (top !== undefined && top.keep && TEXT_TAGS.has(top.tag)) {
        append(cleanText(event.text));
      }

      continue;
    }

    if (event.kind === "close") {
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i]?.tag === event.name) {
          stack.length = i;

          break;
        }
      }

      continue;
    }

    if (SILENT.has(event.name)) {
      if (!event.selfClosing) skip.push(event.name);

      continue;
    }

    if (stack.length > MAX_OPEN) {
      simplified = true;

      if (!event.selfClosing) skip.push(event.name);

      continue;
    }

    const parent = stack[stack.length - 1]!;

    const allowed =
      parent.keep &&
      stack.length <= MAX_DEPTH &&
      isTag(event.name) &&
      (TEXT_TAGS.has(parent.tag)
        ? event.name === "tspan"
        : SHAPES.has(event.name));

    if (!allowed || !isTag(event.name)) {
      simplified = true;

      if (!event.selfClosing) skip.push(event.name);

      continue;
    }

    const tag = event.name;
    const filtered = filterAttributes(event.attrs);

    simplified ||= filtered.simplified;

    if (
      (tag === "path" && filtered.attrs["d"] === undefined) ||
      ((tag === "polyline" || tag === "polygon") &&
        filtered.attrs["points"] === undefined)
    ) {
      simplified = true;

      if (!event.selfClosing) skip.push(event.name);

      continue;
    }

    const children: (GlyphElement | string)[] = [];

    const frame: Frame = {
      tag,
      keep: true,
      attrs: filtered.attrs,
      children,
    };

    append({ tag, attrs: filtered.attrs, children });

    stack.push(frame);

    if (event.selfClosing) stack.pop();
  }

  return {
    nodes: root.children.filter(
      (child): child is GlyphElement => typeof child !== "string",
    ),
    simplified,
  };
}

function cleanText(value: string) {
  return decodeEntities(value).replace(INVALID_XML, "").slice(0, MAX_TEXT);
}

const GEOMETRY_NUMBERS: ReadonlySet<string> = new Set([
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "width",
  "height",
  "dx",
  "dy",
]);

const OPACITY: ReadonlySet<string> = new Set([
  "opacity",
  "fill-opacity",
  "stroke-opacity",
]);

const PAINT: ReadonlySet<string> = new Set(["fill", "stroke", "color"]);

const ENUMS: Readonly<Record<string, readonly string[]>> = {
  "clip-rule": ["nonzero", "evenodd"],
  "dominant-baseline": [
    "auto",
    "central",
    "hanging",
    "middle",
    "text-after-edge",
    "text-before-edge",
    "use-script",
    "no-change",
    "reset-size",
    "alphabetic",
    "ideographic",
    "mathematical",
  ],
  "fill-rule": ["nonzero", "evenodd"],
  "font-style": ["normal", "italic", "oblique"],
  "stroke-linecap": ["butt", "round", "square"],
  "stroke-linejoin": ["miter", "round", "bevel", "arcs"],
  "text-anchor": ["start", "middle", "end"],
  "vector-effect": ["none", "non-scaling-stroke"],
};

const LOOKS_DROPPED: ReadonlySet<string> = new Set([
  "aria-hidden",
  "class",
  "data-name",
  "focusable",
  "id",
  "role",
  "style",
  "tabindex",
  "transform-origin",
  "xmlns",
  "xmlns:xlink",
  "version",
]);

const LOOKS_SIMPLIFIED: ReadonlySet<string> = new Set([
  "clip-path",
  "filter",
  "href",
  "mask",
  "marker-end",
  "marker-mid",
  "marker-start",
  "paint-order",
  "text-decoration",
  "xlink:href",
]);

interface FilteredAttributes {
  readonly attrs: Record<string, GlyphAttribute>;
  readonly simplified: boolean;
}

function filterAttributes(
  input: readonly (readonly [string, string])[],
): FilteredAttributes {
  const attrs: Record<string, GlyphAttribute> = {};
  const seen = new Set<string>();
  let simplified = false;

  for (const [name, value] of input) {
    if (seen.has(name)) continue;

    seen.add(name);

    if (LOOKS_DROPPED.has(name)) continue;

    if (name.startsWith("on")) {
      simplified = true;

      continue;
    }

    if (name.startsWith("aria-") || name.startsWith("data-")) continue;

    if (LOOKS_SIMPLIFIED.has(name) || name.includes(":")) {
      simplified = true;

      continue;
    }

    const result = convertAttribute(name, value);

    if (result === undefined) {
      simplified = true;

      continue;
    }

    if (result.simplified) simplified = true;

    attrs[name] = result.value;
  }

  return { attrs, simplified };
}

interface AttributeResult {
  readonly value: GlyphAttribute;
  readonly simplified: boolean;
}

function convertAttribute(
  name: string,
  value: string,
): AttributeResult | undefined {
  if (PAINT.has(name)) {
    const color = safeColor(value);

    return color === undefined ? undefined : color;
  }

  if (GEOMETRY_NUMBERS.has(name)) {
    const number = safeNumber(value);

    return number === undefined
      ? undefined
      : { value: number, simplified: false };
  }

  if (OPACITY.has(name)) {
    const number = safeNumber(value);

    return number === undefined || number < 0 || number > 1
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "stroke-width") {
    const number = safeNumber(value);

    return number === undefined || number < 0
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "stroke-miterlimit") {
    const number = safeNumber(value);

    return number === undefined || number < 1
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "stroke-dashoffset") {
    const number = safeNumber(value);

    return number === undefined
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "font-size") {
    const number = safeNumber(value);

    return number === undefined || number <= 0
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "font-weight") {
    if (/^(?:normal|bold|bolder|lighter)$/i.test(value)) {
      return { value: value.toLowerCase(), simplified: false };
    }

    const number = safeNumber(value);

    return number === undefined || number < 1 || number > 1000
      ? undefined
      : { value: number, simplified: false };
  }

  if (name === "font-family") {
    return /^[A-Za-z0-9 _.,"'-]{1,128}$/u.test(value)
      ? { value, simplified: false }
      : undefined;
  }

  if (name === "letter-spacing") {
    const number = safeNumber(value);

    return number === undefined
      ? undefined
      : { value: number, simplified: false };
  }

  const allowed = ENUMS[name];

  if (allowed !== undefined) {
    return allowed.includes(value) ? { value, simplified: false } : undefined;
  }

  switch (name) {
    case "d":
      return safePath(value);
    case "points":
      return /^[0-9eE+.,\-\s]{1,20000}$/u.test(value)
        ? { value, simplified: false }
        : undefined;
    case "stroke-dasharray":
      return /^[0-9eE+.,\-\s]{1,512}$/u.test(value)
        ? { value, simplified: false }
        : undefined;
    case "transform":
      return safeTransform(value);
    default:
      return undefined;
  }
}

function safeNumber(value: string) {
  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 32) return undefined;

  const text = trimmed.endsWith("px") ? trimmed.slice(0, -2) : trimmed;

  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(text)) {
    return undefined;
  }

  const number = Number(text);

  return Number.isFinite(number) ? number : undefined;
}

function safeColor(value: string): AttributeResult | undefined {
  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 64) return undefined;

  if (/^url\(/i.test(trimmed)) {
    return { value: "currentColor", simplified: true };
  }

  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) {
    return { value: trimmed, simplified: false };
  }

  if (/^(?:currentColor|none|transparent|inherit)$/i.test(trimmed)) {
    return { value: trimmed, simplified: false };
  }

  if (
    /^(?:rgb|rgba|hsl|hsla)\([0-9.,%/\s]+\)$/i.test(trimmed) &&
    trimmed.length <= 64
  ) {
    return { value: trimmed, simplified: false };
  }

  if (/^[A-Za-z][A-Za-z-]{0,31}$/u.test(trimmed)) {
    return { value: trimmed, simplified: false };
  }

  return undefined;
}

function safePath(value: string): AttributeResult | undefined {
  const trimmed = value.trim();

  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_PATH ||
    !/^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\-\s]+$/u.test(trimmed)
  ) {
    return undefined;
  }

  return { value: trimmed, simplified: false };
}

function safeTransform(value: string): AttributeResult | undefined {
  const trimmed = value.trim();

  if (
    trimmed.length === 0 ||
    trimmed.length > 512 ||
    !/^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\s*\(\s*[-0-9eE+.,\s]+\s*\)\s*)+$/u.test(
      trimmed,
    )
  ) {
    return undefined;
  }

  return { value: trimmed, simplified: false };
}
