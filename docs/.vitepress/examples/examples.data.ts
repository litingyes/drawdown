import { defineLoader } from "vitepress";
import { type ExampleData } from "./catalog/types.ts";
import { loadExamples } from "./load.ts";

declare const data: ExampleData;

export { data };

export default defineLoader({
  watch: ["./catalog/**/*.ts", "../lib/**/*.ts"],
  load() {
    return loadExamples();
  },
});
