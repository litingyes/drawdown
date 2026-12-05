import { COMPILER_EXAMPLES } from "./compiler.ts";
import { ICON_EXAMPLES } from "./icons.ts";
import { MODEL_EXAMPLES } from "./model.ts";
import { OVERVIEW_EXAMPLES } from "./overview.ts";
import { RELATIONSHIP_EXAMPLES } from "./relationships.ts";
import { THEME_EXAMPLES } from "./themes.ts";
import { type ExamplePage, type ExampleSpec } from "./types.ts";

export { EXAMPLE_PAGES, PLAYGROUND_DEFAULT_ID } from "./types.ts";

import { VIEW_EXAMPLES } from "./views.ts";

export const EXAMPLES: readonly ExampleSpec[] = [
  ...OVERVIEW_EXAMPLES,
  ...MODEL_EXAMPLES,
  ...RELATIONSHIP_EXAMPLES,
  ...VIEW_EXAMPLES,
  ...THEME_EXAMPLES,
  ...ICON_EXAMPLES,
  ...COMPILER_EXAMPLES,
];

export const EXAMPLES_BY_ID = new Map(
  EXAMPLES.map((example) => [example.id, example] as const),
);

export const GALLERY_IDS: readonly string[] = EXAMPLES.filter(
  (example) => example.gallery === true,
).map((example) => example.id);

export function examplesForPage(page: ExamplePage) {
  return EXAMPLES.filter((example) => example.page === page);
}

export function exampleById(id: string) {
  return EXAMPLES_BY_ID.get(id);
}
