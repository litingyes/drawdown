import { readFileSync } from "node:fs";
import {
  formatDiagnostics,
  type Diagnostic,
  type SourceFile,
} from "@drawdown/core";
import { type CliIo } from "../io.ts";

export function printDiagnostics(
  diagnostics: readonly Diagnostic[],
  source: SourceFile | undefined,
  io: CliIo,
) {
  if (diagnostics.length === 0) return;

  io.err(`${formatDiagnostics(diagnostics, source)}\n`);
}

export function readTextFile(path: string, io: CliIo) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    io.err(`error: cannot read ${path}\n`);

    return null;
  }
}
