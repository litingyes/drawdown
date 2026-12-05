import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createSourceFile } from "@drawdown/core";
import { type Operation } from "@drawdown/operations";
import {
  applyOperationsToText,
  type TextProjectionResult,
} from "@drawdown/patch";
import { flagValue, hasFlag, type ParsedArgs } from "../args.ts";
import { loadExtensionContext } from "../extensions.ts";
import { type CliIo } from "../io.ts";
import { printDiagnostics } from "./shared.ts";

export function applyCommand(args: ParsedArgs, io: CliIo) {
  const input = args.positionals[0];

  if (input === undefined) {
    io.err("error: `apply` requires an input file\n");

    return 2;
  }

  const operationsArgument = flagValue(args, "--ops");

  if (operationsArgument === undefined) {
    io.err("error: `apply` requires `--ops <file|inline-json>`\n");

    return 2;
  }

  const path = resolve(input);
  const text = readInput(path, io);

  if (text === null) return 2;

  const context = loadExtensionContext(args, io);

  if (context === null) return 1;

  const inputOperations = readOperations(operationsArgument, io);

  if (inputOperations === null) return 2;

  const revisionFlag = flagValue(args, "--base-revision");
  const baseRevision = revisionFlag ?? inputOperations.baseRevision;

  const result = applyOperationsToText(
    createSourceFile(text, path),
    inputOperations.operations,
    {
      path,
      strict: hasFlag(args, "--strict"),
      registry: context.registry,
      ...(baseRevision === undefined ? {} : { baseRevision }),
    },
  );

  const source = createSourceFile(result.text, path);

  if (hasFlag(args, "--json")) {
    io.out(`${JSON.stringify(jsonResult(result), null, 2)}\n`);
  } else {
    printDiagnostics(result.diagnostics, source, io);
  }

  if (result.status !== "applied") return 1;

  if (hasFlag(args, "--write")) {
    writeFileSync(path, result.text, "utf8");
  } else if (!hasFlag(args, "--json")) {
    io.out(result.text);
  }

  return 0;
}

function readInput(path: string, io: CliIo) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    io.err(`error: cannot read ${path}\n`);

    return null;
  }
}

const readOperations: (
  argument: string,
  io: CliIo,
) => { operations: Operation[]; baseRevision?: string } | null = (
  argument,
  io,
) => {
  const trimmed = argument.trim();
  const inline = trimmed.startsWith("[") || trimmed.startsWith("{");
  let text: string;

  if (inline) {
    text = trimmed;
  } else {
    try {
      text = readFileSync(resolve(argument), "utf8");
    } catch {
      io.err(`error: cannot read operations file ${argument}\n`);

      return null;
    }
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    io.err(`error: operations is not valid JSON\n`);

    return null;
  }

  if (Array.isArray(parsed)) {
    return validateOperations(parsed, io);
  }

  if (parsed !== null && typeof parsed === "object") {
    const record = parsed as { operations?: unknown; baseRevision?: unknown };
    const operations = validateOperations(record.operations, io);

    if (operations === null) return null;

    return {
      ...operations,
      ...(typeof record.baseRevision === "string"
        ? { baseRevision: record.baseRevision }
        : {}),
    };
  }

  io.err(
    "error: operations must be an array or { operations, baseRevision }\n",
  );

  return null;
};

const KNOWN_OPERATIONS: ReadonlySet<string> = new Set([
  "addElement",
  "updateElement",
  "removeElement",
  "moveElement",
  "addRelationship",
  "updateRelationship",
  "removeRelationship",
  "annotate",
  "transaction",
]);

function validateOperations(input: unknown, io: CliIo, prefix = "") {
  if (!Array.isArray(input)) {
    io.err("error: `operations` must be an array\n");

    return null;
  }

  for (const [index, item] of input.entries()) {
    const path = `${prefix}${index}`;

    if (
      item === null ||
      typeof item !== "object" ||
      typeof (item as { op?: unknown }).op !== "string"
    ) {
      io.err(`error: operation ${path} must have a string \`op\`\n`);

      return null;
    }

    const op = (item as { op: string }).op;

    if (!KNOWN_OPERATIONS.has(op)) {
      io.err(`error: operation ${path} has unknown op \`${op}\`\n`);

      return null;
    }

    if (op === "transaction") {
      const nested = validateOperations(
        (item as { operations?: unknown }).operations,
        io,
        `${path}.`,
      );

      if (nested === null) return null;
    }
  }

  return { operations: input as Operation[] };
}

function jsonResult(result: TextProjectionResult) {
  return {
    status: result.status,
    revision: result.revision,
    text: result.text,
    edits: result.edits,
    diagnostics: result.diagnostics,
  };
}
