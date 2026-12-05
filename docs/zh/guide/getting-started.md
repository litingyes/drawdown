# 快速开始

Drawdown 用文本描述结构，由引擎完成布局与视觉。这一页会在几分钟内带你跑通 `.draw` → SVG。

## 环境要求

- Node.js ≥ 24（开发时直接运行 TypeScript；构建包是可选的）
- pnpm

## 安装

```bash
pnpm install
```

## 第一个图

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

编译为 SVG：

```bash
pnpm exec drawdown build examples/order-system.draw --out examples/out/order-system.svg
```

仓库里已经包含渲染结果：查看 [order-system.svg](https://github.com/litingyes/drawdown/blob/release/examples/expected/order-system.svg) 与 [order-system.draw](https://github.com/litingyes/drawdown/blob/release/examples/order-system.draw)。更多示例见 [examples/](https://github.com/litingyes/drawdown/tree/release/examples)。

也可以先跳过 CLI，打开 [Playground](/zh/playground)：它在浏览器里运行同一个编译器，并显示 IR、Layout、Scene 与增量会话统计，包括当前选中的视图与主题。[示例](/zh/examples/)一节为每一层准备了一页。

## CLI 命令

| 命令                                             | 作用                                       |
| ------------------------------------------------ | ------------------------------------------ |
| `pnpm exec drawdown build <file> --out <path>`   | 编译为 SVG                                 |
| `pnpm exec drawdown build <file> --view <name>`  | 编译指定的命名视图                         |
| `pnpm exec drawdown build <file> --theme <name>` | 使用声明或内置主题编译                     |
| `pnpm exec drawdown check <file>`                | 只校验，不输出                             |
| `pnpm exec drawdown fmt <file> --write`          | 格式化源码                                 |
| `pnpm exec drawdown ir <file>`                   | 输出 Typed IR                              |
| `pnpm exec drawdown apply <file> --ops <ops>`    | 应用语义操作并投影回文本                   |
| `pnpm exec drawdown schema`                      | 输出机器可读的能力清单（给 AI / Agent 用） |

## 开发

```bash
pnpm check       # vp check（格式化 + Lint + 类型检查）后跑测试
pnpm test        # node --test test
pnpm typecheck   # tsc --noEmit，作为 tsrs 的对照
```

## 下一步

- [示例](/zh/examples/)：每个已落地功能都有可编译示例
- [Playground](/zh/playground)：在浏览器里编辑并检查文档
- [文档导读](/zh/guide/)：设计语料的全貌与阅读顺序
- [V1 语法规范](/zh/spec/grammar)
- [V1.1 文本投影规范](/zh/spec/text-projection)
- [路线图](/zh/roadmap)
