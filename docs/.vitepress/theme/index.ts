import DefaultTheme from "vitepress/theme";
import { type Theme } from "vitepress";
import CodeBlock from "./components/CodeBlock.vue";
import CodeCompare from "./components/CodeCompare.vue";
import CopyButton from "./components/CopyButton.vue";
import DiagnosticsList from "./components/DiagnosticsList.vue";
import DirectionGallery from "./components/DirectionGallery.vue";
import DraftStrictDemo from "./components/DraftStrictDemo.vue";
import ExampleCard from "./components/ExampleCard.vue";
import ExampleGallery from "./components/ExampleGallery.vue";
import FormatCompare from "./components/FormatCompare.vue";
import IrPanel from "./components/IrPanel.vue";
import JsonBlock from "./components/JsonBlock.vue";
import ModeChip from "./components/ModeChip.vue";
import OperationCompare from "./components/OperationCompare.vue";
import SvgCanvas from "./components/SvgCanvas.vue";
import ThemeCompare from "./components/ThemeCompare.vue";
import TypeTable from "./components/TypeTable.vue";
import "./style.css";
import "./styles/examples.css";
import "./styles/playground.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("CodeBlock", CodeBlock);

    app.component("CodeCompare", CodeCompare);

    app.component("CopyButton", CopyButton);

    app.component("DiagnosticsList", DiagnosticsList);

    app.component("DirectionGallery", DirectionGallery);

    app.component("DraftStrictDemo", DraftStrictDemo);

    app.component("ExampleCard", ExampleCard);

    app.component("ExampleGallery", ExampleGallery);

    app.component("FormatCompare", FormatCompare);

    app.component("IrPanel", IrPanel);

    app.component("JsonBlock", JsonBlock);

    app.component("ModeChip", ModeChip);

    app.component("OperationCompare", OperationCompare);

    app.component("SvgCanvas", SvgCanvas);

    app.component("ThemeCompare", ThemeCompare);

    app.component("TypeTable", TypeTable);
  },
} satisfies Theme;
