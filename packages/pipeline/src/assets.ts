import {
  DIAGNOSTIC_CODES,
  DEFAULT_MODEL_ID,
  type DiagnosticCode,
  type SemanticDocument,
  type Value,
} from "@drawdown/core";
import { isIconReference } from "@drawdown/icons";
import { type NodeAssetPlan } from "@drawdown/layout";
import { resolveTypeStyle, type Theme } from "@drawdown/theme";
import { type ViewProjection } from "@drawdown/view";

/** A non-fatal problem met while resolving node assets for a render. */
export interface AssetIssue {
  readonly code: DiagnosticCode;
  readonly message: string;
  readonly elementId: string;
}

export interface AssetResolution {
  readonly assets: Readonly<Record<string, NodeAssetPlan>>;
  readonly issues: readonly AssetIssue[];
}

function readString(value: Value | undefined) {
  return typeof value === "string" ? value : undefined;
}

function positive(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function iconPlan(
  reference: string,
  style: ReturnType<typeof resolveTypeStyle>,
  theme: Theme,
): NodeAssetPlan {
  return {
    kind: "icon",
    reference,
    form: style.iconForm ?? "none",
    position: style.iconPosition ?? "bottom",
    iconSize: positive(style.iconSize, theme.geometry.iconSize),
  };
}

function imagePlan(
  href: string,
  style: ReturnType<typeof resolveTypeStyle>,
  theme: Theme,
): NodeAssetPlan {
  return {
    kind: "image",
    href,
    position: style.iconPosition ?? "bottom",
    width: positive(style.imageWidth, theme.geometry.imageWidth),
    height: positive(style.imageHeight, theme.geometry.imageHeight),
    fit: style.imageFit ?? "contain",
  };
}

/**
 * Resolve the icon/image of every visible node from its content properties and
 * the selected Theme. Layout consumes the plans; the Scene resolves glyphs.
 */
export function resolveAssets(
  document: SemanticDocument,
  view: ViewProjection,
  theme: Theme,
): AssetResolution {
  const model =
    document.models[DEFAULT_MODEL_ID] ?? Object.values(document.models)[0];

  const assets: Record<string, NodeAssetPlan> = {};
  const issues: AssetIssue[] = [];

  const issue = (code: DiagnosticCode, message: string, elementId: string) => {
    issues.push({ code, message, elementId });
  };

  for (const node of view.nodes) {
    const element = model?.elements[node.id];
    const style = resolveTypeStyle(theme, node.type, node.traits);
    const properties = element?.properties ?? {};
    const iconValue = properties["icon"];
    const imageValue = properties["image"];
    const icon = readString(iconValue);
    const image = readString(imageValue);

    if (iconValue !== undefined && icon === undefined) {
      issue(
        DIAGNOSTIC_CODES.iconInvalid,
        `property \`icon\` on \`${node.id}\` must be a string`,
        node.id,
      );
    }

    if (imageValue !== undefined && image === undefined) {
      issue(
        DIAGNOSTIC_CODES.iconInvalid,
        `property \`image\` on \`${node.id}\` must be a string`,
        node.id,
      );
    }

    if (image !== undefined && image.length > 0 && image !== "none") {
      if (icon !== undefined && icon !== "none") {
        issue(
          DIAGNOSTIC_CODES.iconInvalid,
          `\`${node.id}\` declares both \`icon\` and \`image\`; the image is used`,
          node.id,
        );
      }

      assets[node.id] = imagePlan(image, style, theme);

      continue;
    }

    if (icon === "none") continue;

    if (icon !== undefined) {
      if (isIconReference(icon)) {
        assets[node.id] = iconPlan(icon, style, theme);
      } else {
        issue(
          DIAGNOSTIC_CODES.iconInvalid,
          `icon \`${icon}\` on \`${node.id}\` must be \`none\` or \`pack:name\``,
          node.id,
        );
      }

      continue;
    }

    const fallback = style.icon;

    if (fallback === undefined || fallback === null || fallback === "none") {
      continue;
    }

    if (isIconReference(fallback)) {
      assets[node.id] = iconPlan(fallback, style, theme);
    } else {
      issue(
        DIAGNOSTIC_CODES.iconInvalid,
        `theme icon \`${fallback}\` for \`${node.id}\` must be \`pack:name\``,
        node.id,
      );
    }
  }

  return { assets, issues };
}
