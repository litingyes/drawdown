import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { compile } from "@drawdown/compiler";
import { present } from "@drawdown/pipeline";
import { renderSvg } from "@drawdown/renderer";
import { resolveTheme, type Theme } from "@drawdown/theme";
import { flagValue, hasFlag, type ParsedArgs } from "../args.ts";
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
