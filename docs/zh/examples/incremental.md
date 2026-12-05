<script setup>
import Demo from "../../.vitepress/theme/components/IncrementalDemo.vue";
import StableDemo from "../../.vitepress/theme/components/StableLayoutDemo.vue";
</script>

# 增量会话

`PipelineSession` 让解析、编译、View 投影、布局与 Scene 渲染跟随文本编辑保持同步。它是一层保守的复用，不是第二个渲染器：默认冷布局下，每次更新都必须等于冷启动的 compile → project → layout → render 链；可选的稳定布局在本页末尾说明。

<Demo />

## 编辑序列

演示对同一份文档做六次编辑：

| 步骤 | 编辑               | 验证什么                     |
| ---- | ------------------ | ---------------------------- |
| 1    | 改注释文字         | 解析与语义复用               |
| 2    | 加一个属性         | 补丁声明，复用呈现           |
| 3    | 改节点标签         | 重新布局，打 Scene 补丁      |
| 4    | 加一个节点和一条边 | 全量编译，重新布局           |
| 5    | 制造一个语法错误   | invalid 状态，不显示旧 Scene |
| 6    | 恢复               | invalid 区间之后全量重建     |

日志记录 compiler mode、presentation mode、layout 决策、Scene 决策、View 复用与 Scene Patch 计数。只改 trivia 的步骤应复用一切；改标签的步骤必须重算几何。

## 模式

| 编译        | 含义                           |
| ----------- | ------------------------------ |
| `cached`    | 语法与语义未变，复用上一次结果 |
| `patched`   | 稳定声明原地打补丁             |
| `assembled` | 通过解析图做脏区装配           |
| `full`      | 全量解析；安全回退             |

| 呈现        | 含义                             |
| ----------- | -------------------------------- |
| `cached`    | View 与几何都未变                |
| `projected` | View 条目重建；几何 key 未变     |
| `relaid`    | 几何 key 变化；全量确定性布局    |
| `full`      | 没有可复用的呈现；冷投影与冷布局 |
| `invalid`   | 没有 View、Layout、Scene         |

| Scene     | 含义                        |
| --------- | --------------------------- |
| `reused`  | 所有 Scene 对象都保留       |
| `patched` | 变化对象替换；patch 列出 id |
| `rebuilt` | 没有旧 Scene；全部新建      |

`stats.mode` 描述呈现路径，`stats.compile.mode` 描述编译路径，两者可以不同：改属性可能让编译器打补丁，而呈现完全 cached。

## Scene Patch

Scene 从最终 Layout 确定性构建。未变化对象保留上一次的身份；patch 报告 `added`、`updated`、`removed`、最终 z-order 以及 header 是否变化。SVG 后端仍序列化整个 Scene，所以输出字节与冷构建一致。

## 编辑之间的稳定布局

几何复用在几何键不变时才有效。一旦标签、节点或边发生变化，冷布局就会从零重算，所有节点都可能移动。V1.7 增加可选的稳定重排：上一版放置引导分层、层内顺序与层起点，存活节点留在原位。

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, { stability: "stable" });
```

<StableDemo />

两个会话接收同一批编辑：左边是冷布局，右边开启稳定模式；表格统计移动的存活节点矩形数量。

| 步骤 | 编辑             | 冷布局   | 稳定布局 |
| ---- | ---------------- | -------- | -------- |
| 1    | 往最后一层加节点 | 移动 3   | 移动 0   |
| 2    | 加一个很宽的标签 | 移动 3   | 移动 0   |
| 3    | 删掉一条边       | 移动 7   | 移动 0   |
| 4    | 加一个属性       | 复用布局 | 复用布局 |

稳定布局不会移动存活节点：往最后一层加节点、加一个很宽的标签、甚至删掉一条边，其它矩形都留在原位。冷布局会重新居中前面的层，并在删边后把图压缩。属性编辑不改变任何几何输入，两个会话都复用布局。

稳定重排是可选项，因为它无法承诺与冷布局逐字段相等。它的契约——层单调、顺序保持、层起点与位移——见 [V1.7 稳定布局规范](../spec/stable-layout.md)。Playground 也有一个 **稳定布局** 开关。

## 等价性与限制

会话保证：

- 每次更新的 `state`、AST、CST、源位置映射与诊断都等于对最终文本做全量编译；
- `view` 等于对最终文档做全量 `project`；默认冷模式下 `layout` 等于全量 `layout`，开启 `stability: "stable"` 时 Layout 遵循[稳定布局契约](../spec/stable-layout.md)，不与冷布局逐字段相等；
- `scene` 等于对最终 Layout 做冷 `buildScene`；
- invalid 文档不返回任何呈现。

限制是刻意的：

- 词法仍是整文档；解析窗口是顶层语句；
- 布局会复用、冷重算，或在会话选择稳定模式时做稳定重排；
- 会话同步执行，不支持并发调用；
- 还没有 worker、LSP、MCP server。

`test/pipeline` 的测试把冷模式的每次更新与全量链对比；稳定模式由 `test/pipeline/stability.test.ts` 覆盖。演示的序列也在 `test/docs` 中断言。

## 可以试什么

1. 一步步点 **下一步编辑**，看日志变化。
2. 第 5 步图消失。这是有意的：invalid 文档不能显示上一次的 Scene。
3. 第 6 步回到 full，而不是复用旧状态。
4. 点 **重置** 再跑一遍；模式是确定性的。
