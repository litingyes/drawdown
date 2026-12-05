import { type Theme } from "@drawdown/theme";

export function layoutOptionsOf(theme: Theme) {
  return {
    fontSize: theme.geometry.fontSize,
    nodeGap: theme.geometry.nodeGap,
    layerGap: theme.geometry.layerGap,
    padding: theme.geometry.padding,
    groupPadding: theme.geometry.groupPadding,
    groupTitleHeight: theme.geometry.groupTitleHeight,
    minNodeWidth: theme.geometry.minNodeWidth,
    nodeHeight: theme.geometry.nodeHeight,
    iconSize: theme.geometry.iconSize,
    iconPadding: theme.geometry.iconPadding,
    iconLabelGap: theme.geometry.iconLabelGap,
    imageWidth: theme.geometry.imageWidth,
    imageHeight: theme.geometry.imageHeight,
  };
}
