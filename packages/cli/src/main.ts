import { hasFlag, parseArgs } from "./args.ts";
import { applyCommand } from "./commands/apply.ts";
import { buildCommand } from "./commands/build.ts";
import { checkCommand } from "./commands/check.ts";
import { fmtCommand } from "./commands/fmt.ts";
import { irCommand } from "./commands/ir.ts";
import { schemaCommand } from "./commands/schema.ts";
import { processIo, type CliIo } from "./io.ts";
import { VERSION } from "./version.ts";

export { VERSION };

export const HELP = `drawdown ${VERSION}
Express ideas. Draw structures.

usage: drawdown <command> [options]

commands:
  build <file> [--out <file>] [--strict] [--view <name>] [--theme <name>]
              [--icon-pack <name>=<path>] [--no-external-images]
                                           Compile a .draw file to SVG
  apply <file> --ops <file|json>           Project semantic operations back to text
  check <file> [--strict]                  Parse and validate without rendering
  fmt <file> [--write|--check]             Format a .draw file
  ir <file> [--strict]                     Print the typed IR as JSON
  schema                                   Print the machine-readable capability manifest
  help                                     Show this message

options:
  -o, --out <file>   Write the output to a file instead of stdout
  --strict           Treat unknown types, traits and unresolved references as errors
  --view <name>      Render a named view (build)
  --theme <name>     Render with a declared or built-in theme (build)
  --write            Rewrite the input file in place (fmt / apply)
  --check            Exit 1 when the input is not formatted (fmt)
  --ops <file|json>  Operations to apply (apply)
  --base-revision <hash>  Expected document revision (apply)
  --extension <path>  Load a declarative extension package (repeatable; build/apply/check/ir/schema)
  --icon-pack <name>=<path>  Load an Iconify JSON icon pack (repeatable; build)
  --no-external-images       Reject http(s) image URLs in the output (build)
  --json             Print the structured apply result (apply)
  -h, --help         Show this message
  -v, --version      Print the version
`;

export function main(argv: readonly string[], io: CliIo = processIo) {
  const args = parseArgs(argv);

  if (args.errors.length > 0) {
    for (const message of args.errors) io.err(`error: ${message}\n`);

    return 2;
  }

  if (hasFlag(args, "--version", "-v")) {
    io.out(`${VERSION}\n`);

    return 0;
  }

  if (hasFlag(args, "--help", "-h")) {
    io.out(HELP);

    return 0;
  }

  if (args.command === null) {
    io.out(HELP);

    return 2;
  }

  switch (args.command) {
    case "build":
      return buildCommand(args, io);
    case "apply":
      return applyCommand(args, io);
    case "check":
      return checkCommand(args, io);
    case "fmt":
      return fmtCommand(args, io);
    case "ir":
      return irCommand(args, io);
    case "schema":
      return schemaCommand(args, io);
    case "help":
      io.out(HELP);

      return 0;
    default:
      io.err(`error: unknown command \`${args.command}\`\n`);

      io.err("run `drawdown help` for usage\n");

      return 2;
  }
}
