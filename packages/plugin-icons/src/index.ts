import { type IconifyJSON } from "@drawdown/icons";
import drawdownIcons from "../icons/drawdown.json" with { type: "json" };
import iconsTheme from "../themes/icons.json" with { type: "json" };

/** The basic Drawdown icon pack (`drawdown:server`, `drawdown:database`, …). */
export const drawdownIconPack = {
  name: "drawdown",
  icons: drawdownIcons as IconifyJSON,
};

/** The opt-in `icons` theme that maps graph types to the basic pack. */
export const drawdownIconsTheme = iconsTheme;
