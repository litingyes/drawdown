import { builtinVocabularies, createRegistry } from "@drawdown/schema";
import { type ParsedArgs } from "../args.ts";
import { type CliIo } from "../io.ts";

export function schemaCommand(_args: ParsedArgs, io: CliIo) {
  const registry = createRegistry(builtinVocabularies());

  io.out(`${JSON.stringify(registry.manifest(), null, 2)}\n`);

  return 0;
}
