# drawdown

**Express ideas. Draw structures.**

Drawdown 是一套面向人类与 AI 的语义化图形描述语言。用文本描述结构，用模型表达语义，用引擎完成布局与视觉。

> 不是另一个 Mermaid。文本只是入口，Typed IR 才是核心资产；图形是语义模型的一次投影。

**状态：v0.1 · 实验性。** 语言、IR、编译器与 SVG 纵切已可运行；扩展系统与交互运行时仍在设计中。

![Order System](examples/expected/order-system.svg)

## 为什么

Mermaid 的问题不是语法太长，而是结构混杂：

- 每种图一套小语言，彼此不兼容；
- 语义、布局、样式、渲染指令混在一层；
- 扩展方式是不断增加关键字与符号；
- AI 只能整段重写文本，没有稳定对象身份。

Drawdown 的回应是分层：

```
Model      有什么、彼此什么关系
  ↓
View       选什么、怎么组织
  ↓
Layout     放在哪、多大、怎么连
  ↓
Theme      语义如何变成视觉
  ↓
Renderer   SVG / Canvas / HTML
```

换主题不改结构，换布局不改关系，AI 改语义而不是坐标。

## 快速开始

要求 Node.js `^24.11` 或 `>=26`（原生运行 TypeScript）与 pnpm。

```bash
pnpm install

# 编译为 SVG
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg

# 只校验
pnpm exec drawdown check examples/architecture.draw

# 格式化
pnpm exec drawdown fmt examples/order-system.draw --write

# 查看 Typed IR
pnpm exec drawdown ir examples/order-system.draw

# 机器可读的能力清单（给 AI / Agent 用）
pnpm exec drawdown schema
```

一段合法的 `.draw` 文档：

```draw
graph "Order System" {
  customer: person "Customer"
  web: application "Web App"

  backend: group "Backend" {
    api: service "Order API" with critical {
      runtime: "nodejs"
      memory: 1024
    }
    worker: service "Worker"
    db: database "PostgreSQL"
  }

  customer -> web: "places order"
  web -> backend.api: "POST /orders"
  backend.api -> backend.db: "save"
  backend.api -> backend.worker: "enqueue"
  backend.worker -- backend.db: "reads"
}
```

没有坐标、颜色、形状。布局与主题由引擎决定。

## 现在能做什么

- `.draw` → 解析 → Typed IR → 布局 → SVG
- 节点、组、关系、隐式节点、作用域路径、命名关系
- 四种关系运算符、Trait、类型、属性、`@metadata` 注解
- Draft / Strict 两种校验模式，错误恢复
- View 方向（right / left / up / down）
- 内置主题与形状、Scene Graph、可访问性属性
- 语义操作 + Revision 冲突检测（内存层）
- CLI：`build` / `check` / `fmt` / `ir` / `schema`

## 现在还不能做什么

- 无损 CST 与「只改一个对象」的文本 Patch（V1.1）
- 增量编译、LSP、MCP server
- 自定义主题 DSL、组件系统、Canvas / HTML 渲染
- Compound 布局、布局约束、ELK 适配器
- View 过滤、view-level grouping、跨文件 import
- Sequence / ER / Timeline 等领域模型

完整清单见 [路线图](docs/roadmap.md)，如实标注见每份 RFC 的「V1 实现状态」。

## 仓库结构

```
packages/
  core/       Typed IR、诊断、值、源码位置
  language/   lexer、parser、AST、formatter
  schema/     词表、类型/能力注册表、manifest
  compiler/   符号表、解析、Draft、校验、流水线
  view/       模型 → 视图投影
  layout/     Layout Graph、确定性 layered 引擎、几何
  renderer/   主题、Scene Graph、SVG 后端
  operations/ 语义操作、Revision、冲突
  cli/        build / check / fmt / ir / schema
docs/         设计语料与 VitePress 文档站点（入口 docs/guide/index.md）
examples/     .draw 示例、benchmark、golden SVG
test/         语法、编译器、布局、渲染、操作、CLI 测试
```

## 设计文档

- [文档导读](docs/guide/index.md)
- [RFC 0001 · 基础与架构](docs/rfc/0001-foundations.md)
- [RFC 0002 · 核心语义模型](docs/rfc/0002-core-model.md)
- [RFC 0003 · DSL 语法](docs/rfc/0003-dsl.md)
- [RFC 0004 · 编译器](docs/rfc/0004-compiler.md)
- [RFC 0005 · View 与布局](docs/rfc/0005-view-layout.md)
- [RFC 0006 · 主题与渲染](docs/rfc/0006-theme-renderer.md)
- [RFC 0007 · 扩展、AI 协议与交互](docs/rfc/0007-extensions-ai.md)
- [V1 语法规范](docs/spec/grammar.md)
- [V1 IR 规范](docs/spec/ir.md)
- [决策日志](docs/decisions.md)
- [术语表](docs/glossary.md)

## 开发

工具链由 Vite+ 统一管理，配置集中在 [`vite.config.ts`](vite.config.ts)：

```bash
pnpm check       # vp check（格式化 + Lint + 类型检查）后跑测试
pnpm test        # node --test test
pnpm typecheck   # tsc --noEmit，作为 tsrs 的对照
```

自动修复格式与可修复的 Lint 问题：

```bash
pnpm exec vp check --fix
```

Git 提交会通过 `.vite-hooks/pre-commit` 自动执行 `vp staged`，只检查暂存文件。查看状态或临时跳过：

```bash
pnpm exec vp hooks status
VP_GIT_HOOKS=0 git commit
```

文档站点使用 VitePress 编写与维护：

```bash
pnpm dev         # 本地预览（http://localhost:5173）
pnpm build       # 构建静态站点到 docs/.vitepress/dist
pnpm preview     # 预览构建产物
```

代码包不使用构建步骤：Node 直接运行 `.ts`，TypeScript 只用于类型检查；文档站点单独用 VitePress 构建。

## 名字

Drawdown（`draw` + `down`）：把想法写下来，把结构画出来。

## 许可证

[MIT](LICENSE)
