import {
  DIAGNOSTIC_CODES,
  type DiagnosticCode,
  type SourceSpan,
  type Value,
  type ValueObject,
} from "@drawdown/core";
import { isIconReference } from "@drawdown/icons";
import { NODE_SHAPES } from "./shapes.ts";
import {
  type EdgeStyleSpec,
  type GroupStyleSpec,
  type TraitAccentSpec,
  type TypeStyleSpec,
} from "./types.ts";

export interface ThemeReporter {
  readonly strict: boolean;
  readonly report: (
    severity: "error" | "warning" | "info",
    code: DiagnosticCode,
    message: string,
    span: SourceSpan,
    related?: { message: string; span?: SourceSpan },
  ) => void;
}

export function isValueObject(value: Value): value is ValueObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function themeInvalid(
  reporter: ThemeReporter,
  message: string,
  span: SourceSpan,
) {
  reporter.report(
    reporter.strict ? "error" : "warning",
    DIAGNOSTIC_CODES.themeInvalid,
    message,
    span,
  );
}

export function parseTypeStyle(
  value: ValueObject,
  where: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  const result: { -readonly [Key in keyof TypeStyleSpec]: TypeStyleSpec[Key] } =
    {};

  for (const [key, item] of Object.entries(value)) {
    switch (key) {
      case "shape": {
        const shape = readString(item, `${where} shape`, span, reporter);

        if (shape === undefined) break;

        if (!NODE_SHAPES.includes(shape)) {
          themeInvalid(
            reporter,
            `${where} shape \`${shape}\` is not supported; use one of: ${NODE_SHAPES.join(", ")}`,
            span,
          );

          break;
        }

        assign(result, "shape", shape);

        break;
      }
      case "fill":
        assign(
          result,
          "fill",
          readString(item, `${where} fill`, span, reporter),
        );

        break;
      case "stroke":
        assign(
          result,
          "stroke",
          readString(item, `${where} stroke`, span, reporter),
        );

        break;
      case "textColor":
        assign(
          result,
          "textColor",
          readString(item, `${where} textColor`, span, reporter),
        );

        break;
      case "strokeWidth":
        assign(
          result,
          "strokeWidth",
          readLength(item, `${where} strokeWidth`, span, reporter),
        );

        break;
      case "radius":
        assign(
          result,
          "radius",
          readLength(item, `${where} radius`, span, reporter),
        );

        break;
      case "dash":
        assign(result, "dash", readDash(item, `${where} dash`, span, reporter));

        break;
      case "fillOpacity":
        assign(
          result,
          "fillOpacity",
          readOpacity(item, `${where} fillOpacity`, span, reporter),
        );

        break;
      case "icon": {
        if (item === null) {
          result.icon = null;

          break;
        }

        const icon = readString(item, `${where} icon`, span, reporter);

        if (icon === undefined) break;

        if (!isIconReference(icon)) {
          themeInvalid(
            reporter,
            `${where} icon \`${icon}\` must be \`none\` or \`pack:name\``,
            span,
          );

          break;
        }

        result.icon = icon;

        break;
      }
      case "iconForm":
        assign(
          result,
          "iconForm",
          readEnum(
            item,
            ["none", "square", "circle", "rounded"],
            `${where} iconForm`,
            span,
            reporter,
          ),
        );

        break;
      case "iconPosition":
        assign(
          result,
          "iconPosition",
          readEnum(
            item,
            ["top", "bottom"],
            `${where} iconPosition`,
            span,
            reporter,
          ),
        );

        break;
      case "iconSize":
        assign(
          result,
          "iconSize",
          readPositive(item, `${where} iconSize`, span, reporter),
        );

        break;
      case "imageWidth":
        assign(
          result,
          "imageWidth",
          readPositive(item, `${where} imageWidth`, span, reporter),
        );

        break;
      case "imageHeight":
        assign(
          result,
          "imageHeight",
          readPositive(item, `${where} imageHeight`, span, reporter),
        );

        break;
      case "imageFit":
        assign(
          result,
          "imageFit",
          readEnum(
            item,
            ["contain", "stretch"],
            `${where} imageFit`,
            span,
            reporter,
          ),
        );

        break;
      default:
        themeInvalid(
          reporter,
          `${where} option \`${key}\` is not supported and will be ignored`,
          span,
        );

        break;
    }
  }

  return result;
}

export function parseTraitAccent(
  value: ValueObject,
  where: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  const result: {
    -readonly [Key in keyof TraitAccentSpec]: TraitAccentSpec[Key];
  } = {};

  for (const [key, item] of Object.entries(value)) {
    switch (key) {
      case "stroke":
        assign(
          result,
          "stroke",
          readString(item, `${where} stroke`, span, reporter),
        );

        break;
      case "strokeWidth":
        assign(
          result,
          "strokeWidth",
          readLength(item, `${where} strokeWidth`, span, reporter),
        );

        break;
      case "dash":
        assign(result, "dash", readDash(item, `${where} dash`, span, reporter));

        break;
      default:
        themeInvalid(
          reporter,
          `${where} option \`${key}\` is not supported and will be ignored`,
          span,
        );

        break;
    }
  }

  return result;
}

export function parseEdgeStyle(
  value: ValueObject,
  where: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  const result: { -readonly [Key in keyof EdgeStyleSpec]: EdgeStyleSpec[Key] } =
    {};

  for (const [key, item] of Object.entries(value)) {
    switch (key) {
      case "stroke":
        assign(
          result,
          "stroke",
          readString(item, `${where} stroke`, span, reporter),
        );

        break;
      case "strokeWidth":
        assign(
          result,
          "strokeWidth",
          readLength(item, `${where} strokeWidth`, span, reporter),
        );

        break;
      case "dash":
        assign(result, "dash", readDash(item, `${where} dash`, span, reporter));

        break;
      case "labelColor":
        assign(
          result,
          "labelColor",
          readString(item, `${where} labelColor`, span, reporter),
        );

        break;
      case "labelBackground":
        assign(
          result,
          "labelBackground",
          readString(item, `${where} labelBackground`, span, reporter),
        );

        break;
      default:
        themeInvalid(
          reporter,
          `${where} option \`${key}\` is not supported and will be ignored`,
          span,
        );

        break;
    }
  }

  return result;
}

export function parseGroupStyle(
  value: ValueObject,
  where: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  const result: {
    -readonly [Key in keyof GroupStyleSpec]: GroupStyleSpec[Key];
  } = {};

  for (const [key, item] of Object.entries(value)) {
    switch (key) {
      case "fill":
        assign(
          result,
          "fill",
          readString(item, `${where} fill`, span, reporter),
        );

        break;
      case "fillOpacity":
        assign(
          result,
          "fillOpacity",
          readOpacity(item, `${where} fillOpacity`, span, reporter),
        );

        break;
      case "stroke":
        assign(
          result,
          "stroke",
          readString(item, `${where} stroke`, span, reporter),
        );

        break;
      case "strokeWidth":
        assign(
          result,
          "strokeWidth",
          readLength(item, `${where} strokeWidth`, span, reporter),
        );

        break;
      case "titleColor":
        assign(
          result,
          "titleColor",
          readString(item, `${where} titleColor`, span, reporter),
        );

        break;
      default:
        themeInvalid(
          reporter,
          `${where} option \`${key}\` is not supported and will be ignored`,
          span,
        );

        break;
    }
  }

  return result;
}

function assign<T extends object, Key extends keyof T>(
  target: T,
  key: Key,
  value: T[Key] | undefined,
) {
  if (value !== undefined) target[key] = value;
}

function readString(
  value: Value | undefined,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (typeof value === "string" && value.length > 0) return value;

  themeInvalid(reporter, `${label} must be a non-empty string`, span);

  return undefined;
}

function readLength(
  value: Value | undefined,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  themeInvalid(
    reporter,
    `${label} must be a finite number greater than or equal to 0`,
    span,
  );

  return undefined;
}

function readEnum<const Allowed extends readonly string[]>(
  value: Value | undefined,
  allowed: Allowed,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (typeof value === "string") {
    const found = allowed.find(
      (entry): entry is Allowed[number] => entry === value,
    );

    if (found !== undefined) return found;
  }

  themeInvalid(
    reporter,
    `${label} must be one of: ${allowed.join(", ")}`,
    span,
  );

  return undefined;
}

function readPositive(
  value: Value | undefined,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  themeInvalid(
    reporter,
    `${label} must be a finite number greater than 0`,
    span,
  );

  return undefined;
}

function readOpacity(
  value: Value | undefined,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  ) {
    return value;
  }

  themeInvalid(
    reporter,
    `${label} must be a finite number between 0 and 1`,
    span,
  );

  return undefined;
}

function readDash(
  value: Value | undefined,
  label: string,
  span: SourceSpan,
  reporter: ThemeReporter,
) {
  if (Array.isArray(value)) {
    const numbers: number[] = [];

    for (const item of value) {
      if (typeof item !== "number" || !Number.isFinite(item) || item < 0) {
        numbers.length = 0;

        break;
      }

      numbers.push(item);
    }

    if (numbers.length === value.length) return numbers;
  }

  themeInvalid(
    reporter,
    `${label} must be an array of finite numbers greater than or equal to 0`,
    span,
  );

  return undefined;
}
