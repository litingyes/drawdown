import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { formatDocument, parse } from "@drawdown/language";
import { hasFlag, type ParsedArgs } from "../args.ts";
import { type CliIo } from "../io.ts";
import { printDiagnostics, readTextFile } from "./shared.ts";

export function fmtCommand(args: ParsedArgs, io: CliIo) {
  const input = args.positionals[0];

  if (input === undefined) {
    io.err("error: `fmt` requires an input file\n");

    return 2;
  }

  const path = resolve(input);
  const text = readTextFile(path, io);

  if (text === null) return 2;

  const source = createSourceFile(text, path);
  const parsed = parse(source);

  printDiagnostics(parsed.diagnostics, source, io);

  const hasParseErrors = parsed.diagnostics.some(
    (diagnostic) => diagnostic.severity === "error",
  );

  if (hasParseErrors) {
    io.err("error: cannot format a file with syntax errors\n");

    return 1;
  }

  const formatted = formatDocument(parsed.ast);

  if (hasFlag(args, "--check")) {
    if (formatted !== text) {
      io.err(`${input} is not formatted\n`);

      return 1;
    }

    io.out(`${input} is formatted\n`);

    return 0;
  }

  if (hasFlag(args, "--write")) {
    writeFileSync(path, formatted, "utf8");

    return 0;
  }

  io.out(formatted);

  return 0;
}
