export function dedent(text: string) {
  const normalized = text.replace(/^\r?\n/, "").replace(/\r?\n[ \t]*$/, "");
  const lines = normalized.split(/\r?\n/);

  const indents = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);

  const width = indents.length === 0 ? 0 : Math.min(...indents);

  return `${lines.map((line) => line.slice(width)).join("\n")}\n`;
}
