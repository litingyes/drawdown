import {
  registryManifest,
  renderSource,
  type RenderResult,
} from "../lib/drawdown.ts";
import { type Direction, type ThemeKey } from "../lib/types.ts";
import { EXAMPLES, GALLERY_IDS } from "./catalog/index.ts";
import { OPERATION_CASES } from "./operations.ts";
import { type ExampleSpec } from "./catalog/types.ts";

const DIRECTIONS: readonly Direction[] = ["right", "left", "up", "down"];

export function loadExamples() {
  const examples = Object.fromEntries(
    EXAMPLES.map((example) => [example.id, loadExample(example)] as const),
  );

  return {
    examples,
    gallery: [...GALLERY_IDS],
    manifest: loadManifest(),
    operations: Object.fromEntries(
      OPERATION_CASES.map((operationCase) => [
        operationCase.id,
        variantOf(renderSource(operationCase.after)),
      ]),
    ),
  };
}

function loadExample(spec: ExampleSpec) {
  const base = renderSource(spec.source, {
    direction: spec.direction,
    strict: spec.strict,
    theme: spec.theme,
    ...(spec.view === undefined ? {} : { view: spec.view }),
    include: spec.inspect
      ? { document: true, draft: true, locations: true }
      : undefined,
  });

  const variants = variantsOf(spec);

  return {
    id: spec.id,
    level: spec.level,
    page: spec.page,
    source: spec.source,
    summary: spec.summary,
    title: spec.title,
    ...(spec.view === undefined ? {} : { view: spec.view }),
    ...variantOf(base),
    ...(base.document === undefined ? {} : { document: base.document }),
    ...(base.draft === undefined ? {} : { draft: base.draft }),
    ...(base.locations === undefined ? {} : { locations: base.locations }),
    ...(variants === undefined ? {} : { variants }),
  };
}

function variantsOf(spec: ExampleSpec) {
  if (spec.variants === undefined) return undefined;

  const directions = spec.variants.directions
    ? Object.fromEntries(
        DIRECTIONS.map((direction) => [
          direction,
          variantOf(
            renderSource(spec.source, {
              direction,
              strict: spec.strict,
              theme: spec.theme,
            }),
          ),
        ]),
      )
    : undefined;

  const themes = spec.variants.themes
    ? Object.fromEntries(
        spec.variants.themes.map((theme: ThemeKey) => [
          theme,
          variantOf(
            renderSource(spec.source, {
              direction: spec.direction,
              strict: spec.strict,
              theme,
            }),
          ),
        ]),
      )
    : undefined;

  const strict = spec.variants.strict
    ? {
        draft: variantOf(
          renderSource(spec.source, {
            direction: spec.direction,
            strict: false,
            theme: spec.theme,
          }),
        ),
        strict: variantOf(
          renderSource(spec.source, {
            direction: spec.direction,
            strict: true,
            theme: spec.theme,
          }),
        ),
      }
    : undefined;

  return {
    ...(directions === undefined ? {} : { directions }),
    ...(strict === undefined ? {} : { strict }),
    ...(themes === undefined ? {} : { themes }),
  };
}

function variantOf(result: RenderResult) {
  return {
    diagnostics: result.diagnostics,
    status: result.status,
    ...(result.svg === undefined ? {} : { svg: result.svg }),
    ...(result.width === undefined ? {} : { width: result.width }),
    ...(result.height === undefined ? {} : { height: result.height }),
  };
}

function loadManifest() {
  const manifest = registryManifest();

  return {
    traits: manifest.vocabularies
      .flatMap((vocabulary) =>
        vocabulary.traits.map((trait) => ({
          id: trait.id,
          ...(trait.schema === undefined ? {} : { schema: trait.schema }),
          ...(trait.description === undefined
            ? {}
            : { description: trait.description }),
        })),
      )
      .toSorted((first, second) => first.id.localeCompare(second.id)),
    types: manifest.vocabularies
      .flatMap((vocabulary) =>
        vocabulary.types.map((type) => ({
          capabilities: [...type.capabilities],
          ...(type.description === undefined
            ? {}
            : { description: type.description }),
          ...(type.extends === undefined ? {} : { extends: type.extends }),
          id: type.id,
          ...(type.shape === undefined ? {} : { shape: type.shape }),
          ...(type.schema === undefined ? {} : { schema: type.schema }),
        })),
      )
      .toSorted((first, second) => first.id.localeCompare(second.id)),
  };
}
