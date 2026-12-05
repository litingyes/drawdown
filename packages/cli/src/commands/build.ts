import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { compile } from "@drawdown/compiler";
import {
  createIconRegistry,
  parseIconPack,
  type IconPack,
} from "@drawdown/icons";
import { present } from "@drawdown/pipeline";
import { renderSvg } from "@drawdown/renderer";
import { resolveTheme, type Theme } from "@drawdown/theme";
import { flagValue, flagValues, hasFlag, type ParsedArgs } from "../args.ts";
import { loadExtensionContext } from "../extensions.ts";
import { type CliIo } from "../io.ts";
import { printDiagnostics, readTextFile } from "./shared.ts";

export function buildCommand(args: ParsedArgs, io: CliIo) {
  const input = args.positionals[0];

  if (input === undefined) {
    io.err("error: `build` requires an input file\n");

    return 2;
  }

  const path = resolve(input);
  const text = readTextFile(path, io);

  if (text === null) return 2;

  const source = createSourceFile(text, path);
  const context = loadExtensionContext(args, io);

  if (context === null) return 1;

  const packs = loadIconPacks(args, context.iconPacks, io);

  if (packs === null) return 1;

  const result = compile(source, {
    strict: hasFlag(args, "--strict"),
    registry: context.registry,
  });

  printDiagnostics(result.state.diagnostics, source, io);

  if (result.state.status !== "valid") {
    io.err(`error: cannot render an ${result.state.status} document\n`);

    return 1;
  }

  const title = result.ast.graph?.name ?? basename(path);
  const view = flagValue(args, "--view");
  const themeName = flagValue(args, "--theme");
  let theme: Theme | undefined;

  if (themeName !== undefined) {
    const documentNames = new Set(result.themes.map((entry) => entry.name));

    const availableThemes = [
      ...result.themes,
      ...context.themes.filter((entry) => !documentNames.has(entry.name)),
    ];

    const selection = resolveTheme(availableThemes, themeName);

    if (selection.status === "unknown") {
      const declared = availableThemes.map((entry) => entry.name).join(", ");

      io.err(
        `error: theme \`${selection.selector}\` is not declared; built-in themes are default and blueprint\n`,
      );

      if (declared.length > 0) io.err(`declared themes: ${declared}\n`);

      return 1;
    }

    theme = selection.theme;
  }

  const presented = present(result, {
    registry: context.registry,
    title,
    ...(view === undefined ? {} : { view }),
    ...(theme === undefined ? {} : { theme }),
    icons: createIconRegistry(packs),
    externalImages: !hasFlag(args, "--no-external-images"),
  });

  if (presented.status === "unknown-view") {
    io.err(
      `error: view \`${presented.selector}\` is not declared; add a \`view "${presented.selector}" { ... }\` block\n`,
    );

    return 1;
  }

  if (presented.status === "unknown-theme") {
    const declared = result.themes.map((entry) => entry.name).join(", ");

    io.err(
      `error: theme \`${presented.selector}\` is not declared; built-in themes are default and blueprint\n`,
    );

    if (declared.length > 0) io.err(`declared themes: ${declared}\n`);

    return 1;
  }

  if (presented.status !== "rendered") {
    io.err("error: cannot render the document\n");

    return 1;
  }

  printDiagnostics(presented.warnings, source, io);

  const svg = renderSvg(presented.scene);

  const output = flagValue(args, "-o", "--out");

  if (output !== undefined) {
    const target = resolve(output);

    mkdirSync(dirname(target), { recursive: true });

    writeFileSync(target, svg, "utf8");

    io.err(`wrote ${output}\n`);
  } else {
    io.out(svg);
  }

  return 0;
}

function loadIconPacks(
  args: ParsedArgs,
  extensionPacks: readonly IconPack[],
  io: CliIo,
) {
  const packs = [...extensionPacks];

  for (const spec of flagValues(args, "--icon-pack")) {
    const equals = spec.indexOf("=");

    if (equals <= 0 || equals === spec.length - 1) {
      io.err(
        `error: --icon-pack expects <name>=<path>, received \`${spec}\`\n`,
      );

      return null;
    }

    const name = spec.slice(0, equals);
    const file = resolve(spec.slice(equals + 1));
    let input: unknown;

    try {
      input = JSON.parse(readFileSync(file, "utf8")) as unknown;
    } catch (error) {
      io.err(
        `error: cannot read icon pack ${file}: ${
          error instanceof Error ? error.message : String(error)
        }\n`,
      );

      return null;
    }

    const parsed = parseIconPack(name, input);

    if (parsed.status === "invalid") {
      io.err(`error: icon pack \`${name}\` is invalid: ${parsed.reason}\n`);

      return null;
    }

    if (packs.some((pack) => pack.name === name)) {
      io.err(`error: icon pack \`${name}\` is already registered\n`);

      return null;
    }

    packs.push(parsed.pack);
  }

  return packs;
}
