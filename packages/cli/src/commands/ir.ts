import { resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { compile } from "@drawdown/compiler";
import { hasFlag, type ParsedArgs } from "../args.ts";
import { loadExtensionContext } from "../extensions.ts";
import { type CliIo } from "../io.ts";
import { printDiagnostics, readTextFile } from "./shared.ts";

export function irCommand(args: ParsedArgs, io: CliIo) {
  const input = args.positionals[0];

  if (input === undefined) {
    io.err("error: `ir` requires an input file\n");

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

  const payload =
    result.state.status === "valid"
      ? result.state.document
      : result.state.draft;

  io.out(`${JSON.stringify(payload, null, 2)}\n`);

  return result.state.status === "invalid" ? 1 : 0;
}
