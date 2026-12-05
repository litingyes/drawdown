<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
import {
  CST_SAMPLE,
  FORMAT_SAMPLE,
} from "../../.vitepress/examples/tooling.ts";
</script>

# 工具链

Drawdown 在开发、测试和文档站中直接运行 TypeScript 源码。包另有可选的 ESM 构建，包含声明文件和 source map；`vp pack` 是 Vite+ 内置的 tsdown，配置位于 `vite.config.ts` 的 `pack` 块。CLI 与 Playground 使用同一个编译器和渲染器。

## CLI

| 命令                                           | 作用                           |
| ---------------------------------------------- | ------------------------------ |
| `pnpm exec drawdown build <file> --out <path>` | 编译为 SVG                     |
| `pnpm exec drawdown check <file>`              | 只校验                         |
| `pnpm exec drawdown fmt <file> --write`        | 格式化源码                     |
| `pnpm exec drawdown ir <file>`                 | 打印 Typed IR                  |
| `pnpm exec drawdown apply <file> --ops <json>` | 应用语义操作并打印投影后的文本 |
| `pnpm exec drawdown schema`                    | 打印能力清单                   |

## 包构建

`pnpm -r build` 为每个包生成 `dist/index.js`、`dist/index.d.ts` 和 source map。工作区内 `exports` 仍解析 `src`；`publishConfig` 让 `pnpm pack` / `pnpm publish` 使用构建产物（CLI 的 `bin` 指向 `dist/index.js`）。构建仅 ESM，目标 Node 24，与 `engines` 一致。

```bash
pnpm -r build
pnpm --filter @drawdown/core build -- --watch
```

## 格式化

格式化是规范且幂等的：两空格缩进、一条语句一行、固定子句顺序、双引号字符串。注释保留在语句之前。

<FormatCompare
  :before="FORMAT_SAMPLE.before"
  :after="FORMAT_SAMPLE.after"
/>

`format(format(x)) === format(x)` 是测试不变量。有语法错误的文件会被拒绝，不会做部分格式化。

## 无损 CST

解析器暴露的 CST 保留每一个字节，包括注释、空白与分号。`printCst(parse(x).cst)` 逐字节返回原文。AST 是之上的语义视图；编辑器做局部拼接时用的是 CST。

<CodeBlock :code="CST_SAMPLE" label="源码与 trivia" />

所有示例与 benchmark 输入都检查这个往返，包括 CRLF、BOM 和畸形文档。这也是局部编辑安全的原因：没有变化的部分不会从 AST 重新打印。

## 能力清单

`drawdown schema` 打印机器可读的词汇表：类型、Trait、能力、形状、属性 Schema 与限制。Agent 可以读它，而不需要被提示整个语言参考。

<TypeTable :manifest="data.manifest" />

```bash
pnpm exec drawdown schema
```

清单由编译器使用的同一个 registry 生成。清单里没有的类型，编译器里也没有。属性列里的 `*` 表示 required；没有 Schema 的类型接受任意属性，内置 graph Schema 刻意保持开放。

## 声明式扩展

一个扩展就是带 `drawdown` 字段的 npm 包。宿主用 `--extension` 显式加载它；编译器仍然只接收同一个 `CapabilityRegistry` 接口。

```json
{
  "drawdown": {
    "apiVersion": "0.1",
    "id": "acme.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "themes": [{ "name": "aws-console", "path": "./themes/aws.json" }]
    }
  }
}
```

```bash
pnpm exec drawdown build examples/extensions/aws/aws.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

pnpm exec drawdown schema --extension examples/extensions/aws
```

vocabulary 文件添加类型、Trait 与属性 Schema；theme 文件沿用 `theme` 块的绘制与几何规则。`schema --extension` 会包含扩展词汇表，Agent 看到的与编译器使用的是同一份能力。本版本的扩展是声明式的：没有 shapes、components、renderers、importers 或沙箱。详见 [V1.8 规范](/zh/spec/extension-manifest)。

## 确定性与测试

- 同一份源码的两次渲染逐字节相同。
- 每个输入都满足 `printCst(parse(x).cst) === x`。
- `format(format(x)) === format(x)`。
- 有语法错误的文档会被 `fmt` 与 `build` 拒绝。
- 这一节的示例在文档构建期编译。

## 可以试什么

1. 把一段源码复制成文件，运行 `drawdown fmt`。
2. 运行 `drawdown schema`，找到 `graph:group` 的能力。`container` 就是让元素变成组的那个能力。
3. 在清单里找到 `graph:service`，读它的 `memory` Schema。
4. 对同一份文件运行 `drawdown ir`，与 Playground 的 IR tab 对比。
