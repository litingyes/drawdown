const WIDE_CHARACTER =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;

export const FONT_SIZE = 13;

/** Approximate advance width without a font engine; CJK counts as full width. */
export function measureText(text: string, fontSize = FONT_SIZE) {
  let width = 0;

  for (const character of text) {
    width += WIDE_CHARACTER.test(character) ? fontSize : fontSize * 0.58;
  }

  return width;
}

export function nodeSize(label: string) {
  const width = Math.max(120, Math.round(measureText(label) + 36));

  return { width, height: 48 };
}

export function labelSize(text: string) {
  return {
    width: Math.round(measureText(text, 12) + 16),
    height: 22,
  };
}
