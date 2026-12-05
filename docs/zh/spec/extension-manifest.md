# Drawdown 声明式扩展 · V1.8 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/extensions` 与 CLI 实现）
- 对应决策：E-001、E-002、E-006、E-012、E-018、V-019
- 相关：[RFC 0007 · 扩展、AI 协议与交互](../rfc/0007-extensions-ai.md)、[V1.1 属性 Schema](property-schema.md)、[V1.4 主题 DSL](theme-dsl.md)、[V1 IR 规范](ir.md)

本规范定义声明式扩展加载：宿主读取扩展包 `package.json` 中的清单，校验它提供的词表（vocabulary）、主题（theme）与图标包（icon pack）文件，并把它们合成到编译与渲染使用的 `CapabilityRegistry`、主题集合与图标包注册表里。扩展是数据。编译器仍然只依赖注入的 registry，绝不 import 扩展实现。

## 1. 目的

单文档的五层内核已经完整。生态的下一步，是让第三方在不修改核心语法、不修改编译器的前提下添加类型、Trait、属性 Schema 与主题。RFC 0007 已经定义了包清单、扩展种类、版本握手与信任边界；仓库也有 registry 注入点，但缺少把包清单变成 registry 的宿主加载层。

本规范补上声明式的一半：词表、主题与图标包。代码扩展——渲染器、布局引擎、导入器、导出器——以及沙箱仍然 deferred。

## 2. 范围

目标：

- 一个扩展 = 一个 npm 包 + `package.json` 中的 `drawdown` 字段。
- 清单可以提供词表 JSON 文件、主题 JSON 文件与 Iconify JSON 图标包。
- 宿主显式加载扩展、校验它们，并合成一个 `CapabilityRegistry`、一组 `ThemeSpec` 与一组 `IconPack`。
- 扩展全有或全无：失败的词表、主题或图标包不会留下部分注册。
- 不兼容扩展被跳过并警告；显式请求且无法加载的扩展是错误。
- 加载确定、路径受限；扩展代码不执行。
- 未请求扩展时，现有文档、诊断、golden 与字节输出不变。

非目标：

- 代码扩展：渲染器、布局引擎、导入器、导出器、组件。
- 沙箱、权限执行或 Worker。
- 扫描依赖自动发现；只加载显式 specifier。
- 扩展提供 shapes、components、renderers 或 layout engines。图标包是第一种 asset 类型；通用 asset registry 仍然 Deferred。清单可以声明其他 provide 种类，但只警告并忽略。
- 文档主题 extends 扩展主题，或文档主题键写命名空间类型。两者都是后续工作。
- 每视图主题、`ViewState` 或交互运行时。
- 修改 DSL、CST、Typed IR、Layout 或 Scene Graph。

## 3. 术语

| 术语     | 含义                                                                |
| -------- | ------------------------------------------------------------------- |
| 扩展     | 一个 `package.json` 带 `drawdown` 清单的包。                        |
| 清单     | `drawdown` 字段：API 版本、id、engines 与 provide 列表。            |
| 词表     | 一个 JSON 文档，包含前缀、类型、Trait 与可选属性 Schema。           |
| 扩展主题 | 一个 JSON 主题选项对象，名字由清单提供，交给现有主题收集器解析。    |
| 图标包   | 一个由清单命名的 Iconify JSON 图标集，由 `@drawdown/icons` 校验。   |
| 宿主     | 负责解析 specifier 与读取文件的环境。CLI 提供 Node 宿主。           |
| 事务     | 一个扩展的全部词表都校验并注册成功后才提交。                        |
| 不兼容   | `apiVersion` 或 `engines.drawdown` 与宿主不匹配；扩展被跳过并警告。 |

## 4. 公开 API

`@drawdown/extensions` 只暴露一小块与宿主无关的表面：

```ts
import {
  DEFAULT_HOST_VERSION,
  EXTENSION_API_VERSION,
  loadExtensions,
  type ExtensionHost,
  type ExtensionLoadOptions,
  type ExtensionLoadResult,
} from "@drawdown/extensions";

const host: ExtensionHost = {
  resolve(specifier) {
    return { root: "/abs/path/to/extension", packageJson };
  },
  readJson(root, relativePath) {
    return JSON.parse(readFileSync(join(root, relativePath), "utf8"));
  },
};

const result = loadExtensions(host, ["@acme/drawdown-aws"], {
  hostVersion: "0.1.0",
  apiVersion: "0.1",
});

result.registry; // 合成后的 CapabilityRegistry
result.themes; // 扩展 ThemeSpec[]
result.iconPacks; // 扩展 IconPack[]
result.loaded; // 每个接受扩展的元数据
result.diagnostics; // core Diagnostic[]
```

`loadExtensions` 同步执行，与同步编译器一致。宿主持有全部 I/O 与解析；加载器不碰文件系统、网络或 `import()`。

`ExtensionLoadOptions.base` 允许宿主从自定义 registry 起步。不传时从内置 core 与 graph 词表起步。

## 5. 包清单

```json
{
  "name": "@acme/drawdown-aws",
  "version": "0.1.0",
  "drawdown": {
    "apiVersion": "0.1",
    "id": "acme.aws",
    "engines": { "drawdown": ">=0.1.0 <0.2.0" },
    "provides": {
      "vocabularies": ["./vocabularies/aws.json"],
      "themes": [
        { "name": "aws-console", "path": "./themes/aws-console.json" }
      ],
      "iconPacks": [{ "name": "aws", "path": "./icons/aws.json" }]
    }
  }
}
```

- `apiVersion` 必填，必须等于宿主的扩展 API 版本。
- `id` 必填，在一次加载中唯一。
- `engines.drawdown` 可选；存在时与宿主版本匹配（本仓库为 `0.1.0`）。
- `provides.vocabularies` 是包内相对 JSON 路径列表。
- `provides.iconPacks` 是 `{ name, path }` 列表。`name` 覆盖包自身的 prefix；文件必须是合法 Iconify JSON。路径必须留在包内，重复包名是 `E_EXTENSION_CONFLICT`。
- `provides.themes` 是 `{ name, path }` 列表；名字在清单里声明，不写在主题文件里。
- `permissions` 接受字符串数组以保持前向兼容，但本版本不执行；没有代码需要沙箱。
- 未知 `provides` 键（`shapes`、`components`、`renderers`、`layouts`、`importers`、`exporters`）产生 `W_EXTENSION_UNSUPPORTED` 并忽略。
- provide 路径必须是相对路径且留在包根内；绝对路径与 `..` 段会被拒绝。

## 6. 词表文件

```json
{
  "prefix": "aws",
  "uri": "https://example.com/drawdown/vocabularies/aws",
  "version": "0.1.0",
  "types": [
    {
      "id": "aws:lambda",
      "extends": "graph:node",
      "capabilities": [],
      "shape": "rounded-rect",
      "description": "A serverless function.",
      "schema": {
        "properties": {
          "runtime": { "type": "string" },
          "memory": { "type": "integer", "minimum": 0 }
        }
      }
    }
  ],
  "traits": [{ "id": "aws:managed", "description": "Managed by the provider." }]
}
```

规则：

- `prefix` 是标识符，不能与内置或已加载前缀冲突。
- 每个类型与 Trait id 必须是 `prefix:name`；name 可以带点。
- `extends` 在整个词表读完后解析，因此类型可以 extends 后面的兄弟类型。可以写冒号形式（`graph:node`）或点/无前缀形式，加载器会规范化。
- `capabilities` 是 `container`、`connectable`、`labelable`、`annotation-target`、`port` 的子集；缺省为空。
- `schema` 是 V1.1 属性 Schema 子集，加载时用 `assertPropertySchema` 校验；编译期仍按继承与 Trait 组合。
- `shape` 是字符串。加载时不限制为当前 shape registry；渲染器保留既有回退。
- 类型与 Trait id 在 base registry 与全部已加载词表内唯一；重复是 `E_EXTENSION_CONFLICT`。
- 加载器用 `prefix` 为每个定义填 `vocabulary`；扩展作者不重复写。

## 7. 主题文件

```json
{
  "extends": "default",
  "background": "#f8fafc",
  "geometry": { "nodeGap": 28 },
  "types": {
    "aws:lambda": { "fill": "#fef3c7", "stroke": "#b45309" },
    "aws:s3": { "fill": "#e0f2fe", "stroke": "#0369a1" }
  },
  "traits": { "aws:managed": { "stroke": "#db2777" } }
}
```

- 主题文件是一个主题选项对象，形状与 `theme "Name" { ... }` 块的主体相同。名字由清单提供。
- 加载器复用 `@drawdown/theme` 的 `collectThemes`，因此 paint 与 geometry 校验、继承、循环检测、内置名保留与重名检测都与文档主题一致。
- 扩展主题的 types/traits 键是 JSON 字符串，可以写 `aws:lambda` 这样的命名空间键。文档主题块的键仍是标识符，不能写这种键。
- 扩展主题可以 extends 内置主题或另一个扩展主题。本版本中文档主题不能 extends 扩展主题。
- 非法主题值按 Draft 规则是警告并丢弃；重名或内置保留名是错误，出问题的主题被跳过；循环或未知 base 是警告，并尽可能回退到 `default`。
- 文档主题与扩展主题同名时，CLI 先找到文档主题。这种冲突不诊断；这是文档化的限制。

## 8. 宿主接口与 CLI

宿主接口刻意保持最小：

```ts
interface ExtensionHost {
  resolve(
    specifier: string,
  ): { root: string; packageJson: unknown } | undefined;
  readJson(root: string, relativePath: string): unknown;
}
```

CLI 用 Node 文件系统与模块解析实现它：

- 路径型 specifier（`.`, `..`, `./`, `../`、绝对路径，或任何带 `package.json` 的本地目录）按本地路径解析。
- 其他 specifier 从当前工作目录用 `createRequire` 解析；包根是解析入口上方最近的 `package.json`。
- `readJson` 拒绝绝对路径与越出包根的路径。

命令行参数可重复：

```bash
drawdown build diagram.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

drawdown schema --extension examples/extensions/aws
```

`--extension` 适用于 `build`、`apply`、`check`、`ir` 与 `schema`。`fmt` 不加载扩展。扩展诊断先于文档诊断打印。加载出现 error 级诊断时命令以 1 退出；warning 打印后继续。

## 9. 加载流程

1. 解析 specifier 并读取 `package.json`。
2. 校验 `drawdown` 清单；`apiVersion` 与 `engines` 决定兼容性。
3. 检查扩展 id 是否与已加载 id 重复。
4. 读取并校验全部词表到暂存列表；每个候选 registry 由 base、已提交扩展与暂存词表构建；失败则丢弃整个扩展。
5. 提交暂存词表与合成 registry。
6. 读取全部主题文件为主题条目。
7. 全部扩展处理完后，用一次 `collectThemes` 收集所有主题条目，使跨扩展继承与重名检测成立。
8. 返回 registry、主题 specs、加载元数据与诊断。

因为主题收集发生在词表合成之后，扩展主题可以给同扩展或更早扩展的类型上色。主题校验失败（重名、非法值、未知 base）不会移除已提交词表，只移除或回退受影响主题；主题文件无法读取或不是 JSON 对象时，整个扩展（含词表）一起回滚。

## 10. 版本兼容

`apiVersion` 与 `EXTENSION_API_VERSION`（`0.1`）精确匹配。

`engines.drawdown` 支持文档化子集：

| 形式                      | 含义                               |
| ------------------------- | ---------------------------------- |
| 省略、`*`、`x`、`X`       | 任意宿主版本                       |
| `0.1.0`                   | 精确版本                           |
| `0.1`                     | `>=0.1.0 <0.2.0`                   |
| `>=`、`>`、`<=`、`<`、`=` | 比较符；部分版本展开到下一个 minor |
| `^0.1.0`、`^0.0.3`、`^0`  | 带 0.x 规则的 caret 范围           |
| `~0.1.0`                  | `>=0.1.0 <0.2.0`                   |
| 空格分隔                  | 交集                               |
| `a                        |                                    | b`  | 并集 |

预发布版本低于同号 release；不带预发布的范围不接受预发布版本。连字符范围与其他语法以 `E_EXTENSION_INVALID` 拒绝。支持的形式是本规范的一部分；后续版本可以扩展。

## 11. 诊断

| 代码                                 | 级别    | 触发                                                                                               |
| ------------------------------------ | ------- | -------------------------------------------------------------------------------------------------- |
| `E_EXTENSION_INVALID`                | error   | 找不到包或文件、JSON 非法、清单或词表形状非法、Schema 非法、`extends` 未知、路径越界、版本范围非法 |
| `E_EXTENSION_CONFLICT`               | error   | 扩展 id、前缀、类型 id 或 Trait id 重复                                                            |
| `W_EXTENSION_INCOMPATIBLE`           | warning | `apiVersion` 或 `engines.drawdown` 不匹配；扩展被跳过                                              |
| `W_EXTENSION_UNSUPPORTED`            | warning | 声明了本版本不支持的 provide 种类；忽略                                                            |
| `E_DUPLICATE_THEME`                  | error   | 扩展主题与内置或其他主题重名                                                                       |
| `W_THEME_INVALID`                    | warning | 主题值非法、未知 base 或循环；值或主题回退                                                         |
| `W_UNKNOWN_TYPE` / `W_UNKNOWN_TRAIT` | warning | 主题引用了未注册的类型或 Trait                                                                     |

扩展诊断带 `path`（清单、词表或主题文件），但没有源码行号；它们是文件级的。文档诊断仍保留 span。

## 12. 安全与确定性

- 扩展是 JSON 数据。加载器不执行代码、不 import 模块、不访问网络。
- provide 路径限制在包根内；即使加载器已检查，CLI 宿主仍会拒绝绝对路径与 `..` 段。
- 主题字符串仍是 paint 值，由 SVG 后端转义；扩展不能注入新元素、属性或脚本。
- 加载顺序 = specifier 顺序；词表顺序 = `provides` 顺序；主题顺序 = 清单顺序。诊断保持该顺序。
- 同一组 specifier 加载两次，registry manifest、主题 specs 与诊断逐字段相同；不依赖时间、随机或 locale。

## 13. 限制

- 仅声明式：不加载 shapes、components、renderers、layout engines、importers 或 exporters。
- 不自动发现，不做扩展间依赖解析。更晚的扩展可以 extends 更早扩展的类型，因为加载顺序显式；加载器不做拓扑排序。
- 没有沙箱或权限执行，因为没有代码。
- 文档主题不能 extends 扩展主题；文档主题键不能写命名空间类型。请使用扩展主题或其 JSON 作为样式层。
- 文档主题与扩展主题同名不诊断；CLI 中文档主题优先。
- 扩展主题值沿用文档主题的形状与校验，包括当前 geometry token 与内置 shape 名称。
- 扩展词表不能覆盖内置类型或能力；冲突会跳过该扩展。
- CLI 宿主从进程工作目录解析包名；还没有项目根发现。

## 14. 示例

仓库在 `examples/extensions/aws` 提供一个 fixture：

- `package.json` 声明 `id: "examples.aws"`、一个词表与一个主题。
- `vocabularies/aws.json` 添加 `aws:lambda`、`aws:s3`、`aws:sqs` 与 `aws:managed`。
- `themes/aws-console.json` 给这些类型与 Trait 上色。
- `aws.draw` 使用扩展类型。

```bash
pnpm exec drawdown build examples/extensions/aws/aws.draw \
  --extension examples/extensions/aws \
  --theme aws-console \
  --out /tmp/aws.svg

pnpm exec drawdown schema --extension examples/extensions/aws
```

不带 `--extension` 时，同一文档在 Draft 下以 `W_UNKNOWN_TYPE` 与 `W_UNKNOWN_TRAIT` 警告编译，并用回退形状渲染；`--strict` 下 invalid。带扩展时 valid，SVG 使用声明的填充与 Trait 描边。

## 15. 测试与验收

- `test/extensions/version.test.ts`：支持的范围子集、部分版本、预发布、非法范围。
- `test/extensions/manifest.test.ts`：合法加载、缺清单、API/引擎不兼容、重复 id/前缀/类型、未知继承、非法 Schema、路径越界、不支持 provide、事务回滚、跨扩展继承、确定性。
- `test/extensions/theme.test.ts`：命名空间类型与 Trait 样式、继承、重名与保留名、未知类型、非法值、未知 base。
- `test/cli/extension.test.ts`：带/不带扩展的 build、strict check、`schema`、`ir`、`apply`、可重复参数、缺失与不兼容扩展、主题列表。
- `test/docs/pages.test.ts`：本规范两种语言都存在。

验收：`pnpm typecheck`、`pnpm test`、`pnpm exec vp check` 与 `pnpm build` 全绿；现有 499 个测试与 golden SVG 不变；不带 `--extension` 时所有命令行为与之前一致。

## 16. 实现状态

| 项                              | 状态                            |
| ------------------------------- | ------------------------------- |
| 包清单与校验                    | 已实现（`packages/extensions`） |
| 词表合成                        | 已实现                          |
| 扩展主题                        | 已实现                          |
| 扩展图标包                      | 已实现（V1.9）                  |
| Node 宿主与 `--extension` CLI   | 已实现                          |
| `apiVersion` 与 `engines` 子集  | 已实现                          |
| 诊断与失败隔离                  | 已实现                          |
| 自动发现                        | Deferred                        |
| Shapes / components / renderers | Deferred                        |
| 沙箱与权限                      | Deferred（目前没有代码扩展）    |
| MCP server 与 LSP               | Deferred                        |
