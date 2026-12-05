import { type IconGlyph } from "./types.ts";

/**
 * The glyph drawn when an icon reference cannot be resolved: the same blue
 * square with a white question mark in every theme, scaled to the icon box.
 */
export function unknownGlyph(): IconGlyph {
  return {
    viewBox: [0, 0, 24, 24],
    simplified: false,
    nodes: [
      {
        tag: "rect",
        attrs: { x: 0, y: 0, width: 24, height: 24, fill: "#087ebf" },
      },
      {
        tag: "text",
        attrs: {
          x: 12,
          y: 17,
          fill: "#ffffff",
          "font-size": 16,
          "font-weight": "bold",
          "text-anchor": "middle",
          "font-family": "ArialMT, Arial",
        },
        children: ["?"],
      },
    ],
  };
}
