#!/usr/bin/env node
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { HELP, VERSION, main } from "./main.ts";

export * from "./args.ts";

export * from "./io.ts";

export { HELP, VERSION, main };

const entry = process.argv[1];

if (
  entry !== undefined &&
  existsSync(entry) &&
  realpathSync(entry) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2));
}
