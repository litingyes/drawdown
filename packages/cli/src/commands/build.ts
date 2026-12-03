import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { compile } from "@drawdown/compiler";
import { present } from "@drawdown/pipeline";
import { buildScene, defaultTheme, renderSvg } from "@drawdown/renderer";
import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { flagValue, hasFlag, type ParsedArgs } from "../args.ts";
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
  const result = compile(source, { strict: hasFlag(args, "--strict") });

  printDiagnostics(result.state.diagnostics, source, io);

  if (flagValue(args, "--theme") !== undefined) {
    io.err(
      "warning: `--theme` is not applied in V1; the built-in theme is used\n",
    );
  }

  if (result.state.status !== "valid") {
    io.err(`error: cannot render an ${result.state.status} document\n`);

    return 1;
  }

  const registry = createRegistry(builtinVocabularies());
  const presented = present(result, { registry });

  if (presented.status !== "rendered") {
    io.err("error: cannot render the document\n");

    return 1;
  }

  const scene = buildScene(presented.layout, defaultTheme, {
    title: result.ast.graph?.name ?? basename(path),
  });

  const svg = renderSvg(scene);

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
