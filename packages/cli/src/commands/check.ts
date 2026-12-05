import { resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { compile } from "@drawdown/compiler";
import { hasFlag, type ParsedArgs } from "../args.ts";
import { loadExtensionContext } from "../extensions.ts";
import { type CliIo } from "../io.ts";
import { printDiagnostics, readTextFile } from "./shared.ts";

export function checkCommand(args: ParsedArgs, io: CliIo) {
  const input = args.positionals[0];

  if (input === undefined) {
    io.err("error: `check` requires an input file\n");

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

  const diagnostics = result.state.diagnostics;

  printDiagnostics(diagnostics, source, io);

  const errors = diagnostics.filter(
    (diagnostic) => diagnostic.severity === "error",
  ).length;

  const warnings = diagnostics.filter(
    (diagnostic) => diagnostic.severity === "warning",
  ).length;

  io.out(
    `${input}: ${result.state.status} (${errors} errors, ${warnings} warnings)\n`,
  );

  if (errors > 0) return 1;

  if (hasFlag(args, "--strict") && warnings > 0) return 1;

  return 0;
}
