import { type ParsedArgs } from "../args.ts";
import { loadExtensionContext } from "../extensions.ts";
import { type CliIo } from "../io.ts";

export function schemaCommand(args: ParsedArgs, io: CliIo) {
  const context = loadExtensionContext(args, io);

  if (context === null) return 1;

  io.out(`${JSON.stringify(context.registry.manifest(), null, 2)}\n`);

  return 0;
}
