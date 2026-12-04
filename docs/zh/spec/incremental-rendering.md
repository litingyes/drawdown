# 增量场景渲染 · V1.1 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/renderer` 与 `packages/pipeline` 实现）
- 对应 RFC：[0006 主题与渲染](../rfc/0006-theme-renderer.md)
- 相关：[V1.1 增量视图投影与布局](incremental-view-layout.md)、[V1.1 增量解析与增量编译](incremental.md)

## 1. 目的

编译、View 投影与 Layout 已经可以增量执行，但 Scene Graph 及其 SVG 输出过去在每次编辑后都从头构建。本规范把增量会话延伸到渲染层：

```txt
上一版 View + Layout + Scene
          │
   文本编辑 → 增量编译
          │
     脏区 View 投影
          │
   几何键驱动的 Layout 复用
          │
   值指纹驱动的 Scene 补丁
          │
   与全量构建一致的 Scene
```

不变量是：

> 每次更新后，Scene Graph 都与对最终 Layout 从零构建的 Scene 完全相等。未变化的 Scene 对象保持上一版的对象身份；补丁列出全部新增、更新、删除的 Scene 对象 id 以及最终 z-order。

Scene Patch 是 Render IR 的契约，不是文本编辑功能，与 `@drawdown/patch` 文本投影包无关。V1.1 的 SVG 后端仍然整体序列化 Scene；补丁是给未来的 DOM、Canvas、HTML 后端消费的。

## 2. Scene 身份

Scene 对象以“语义 id + 对象角色”派生出的 id 作为键：

| 语义对象 | Scene 对象               | Scene id                                         |
| -------- | ------------------------ | ------------------------------------------------ |
| group    | 容器框、标题             | `group:<semanticId>`、`group-label:<semanticId>` |
| node     | 形状、标签               | `node:<semanticId>`、`label:<semanticId>`        |
| 关系     | 路径、标签（仅有标签时） | `edge:<semanticId>`、`edge-label:<semanticId>`   |

只要语义 id 稳定，Scene id 就跨编辑稳定。每个对象还单独暴露 `semanticId`，供选择与可访问性使用；它不是补丁的匹配键。

z-order 就是 `buildScene` 的构造顺序：

1. group 框；
2. edge 路径；
3. 逐节点的 node 形状与标签；
4. edge 标签；
5. group 标题。

补丁不会自行重排对象；`patch.order` 报告当前 z-order。

## 3. 补丁 API

```ts
import { patchScene } from "@drawdown/renderer";

const update = patchScene(layout, theme, {
  previous: previousScene,
  title: "Orders",
});

update.scene; // SceneGraph，等于冷构建 buildScene(layout, theme, options)
update.patch.mode; // "reused" | "patched" | "rebuilt"
update.patch.header; // "reused" | "updated"
update.patch.added; // Scene 对象 id，按新 z-order
update.patch.updated; // Scene 对象 id，按新 z-order
update.patch.removed; // Scene 对象 id，按上一版 z-order
update.patch.order; // 当前全部 id，按 z-order
update.patch.reordered; // 两版共有 id 的相对顺序是否改变
update.patch.reused; // 保持上一版身份的对象数量
```

`buildScene(layout, theme, options)` 仍是冷路径。`patchScene` 调用它，与 `previous` 比较，并返回一个新的 `SceneGraph`；其中未变化的对象就是上一版的实例。`previous` 可省略；首次补丁是 `rebuilt`，所有对象都是新增。

## 4. 复用规则

### 4.1 对象指纹

每个 Scene 对象用 `canonicalJson(object)` 生成指纹。id 相同且指纹相等的对象按引用复用；id 相同但指纹不同记为 `updated`；新 id 记为 `added`；只在上一版存在的 id 记为 `removed`。

`removed` 按上一版 Scene 顺序；`added` 与 `updated` 按新 Scene 顺序。

### 4.2 Header

Scene header 单独比较：

- `width`、`height`；
- `background`、`markerColor`、`fontFamily`；
- `title`（缺失与 `undefined` 等价）。

只有 header 变化时，`header: "updated"`，对象集合不变。标题变化或画布尺寸变化不会重建对象。

### 4.3 模式与计数

| 模式      | 条件                                                    |
| --------- | ------------------------------------------------------- |
| `rebuilt` | 没有上一版 Scene                                        |
| `reused`  | 没有 added / updated / removed，header 未变，顺序也未变 |
| `patched` | 其他任何差异                                            |

`reused + added.length + updated.length` 是当前对象总数；`removed` 不计入。补丁可以报告所有对象都复用了，但仍因 header 或 z-order 变化而处于 `patched`。

`reordered` 只比较两版共有的 id：插入或删除对象不算重排，交换两个幸存对象才算。

### 4.4 常见变更的影响

| 编辑             | Scene 影响                                              |
| ---------------- | ------------------------------------------------------- |
| trait 或类型样式 | 形状对象更新；标签可能复用                              |
| 标签文本         | 形状（可访问性标签与尺寸）和标签对象都更新              |
| 边标签           | 路径（可访问性标签）和边标签对象都更新                  |
| group 标签       | group 框（可访问性标签）和 group 标题都更新             |
| 仅位置变化       | 边界或路径点变化的那些对象更新                          |
| 标题或画布尺寸   | 仅 header                                               |
| 纯重排           | 所有对象复用，`reordered` 为 true                       |
| 主题绘制变化     | header 以及使用该 token 的所有对象；View 与 Layout 复用 |
| 主题布局几何变化 | header 与受影响对象更新；View 复用，Layout 重算         |
| 主题标签字号变化 | 文字对象及其标签框更新；View 与 Layout 复用             |

具体集合由指纹决定，不由代码中的固定表决定。

## 5. Pipeline 集成

`PipelineSession` 除了上一版 View 与 Layout，还保存上一版 Scene：

```ts
import { PipelineSession } from "@drawdown/pipeline";

const session = new PipelineSession(text, {
  path: "diagram.draw",
  theme: "Night", // 可选：Theme 对象、声明主题名或内置名
  // 不传时，每次 update 解析首个声明主题（没有则 default）
  title: "Orders", // 可选，默认取 graph 名
});

const update = session.update(change);

update.scene; // SceneGraph | undefined
update.scenePatch; // ScenePatch | undefined
update.stats.scene; // "reused" | "patched" | "rebuilt" | "none"
update.stats.reusedSceneObjects;
update.stats.rebuiltSceneObjects; // added + updated
update.stats.removedSceneObjects;
```

一次性入口 `present` 也返回 Scene：

```ts
const presented = present(compiled, { registry, theme, title });
presented.scene; // status === "rendered" 时存在
```

Scene 标题优先取显式 `title`，否则取 graph 名；CLI 自己保留文件名回退。

呈现模式与 Scene 模式相互独立：

| 呈现        | 典型 Scene 模式 | 含义                       |
| ----------- | --------------- | -------------------------- |
| `cached`    | `reused`        | View、几何与值都未变       |
| `projected` | `patched`       | 元数据或样式变化，几何复用 |
| `relaid`    | `patched`       | 几何变化，许多对象移动     |
| `full`      | `rebuilt`       | 冷启动或恢复后的首次渲染   |
| `invalid`   | `none`          | 没有 View、Layout 与 Scene |

`cached` 更新仍可能得到 `patched` Scene（例如仅标题变化，而标题属于 Scene header）；`projected` 更新也可能得到 `reused` Scene（变化没有进入 Scene）。

## 6. 无效文档与恢复

- 只有 `valid` 编译才产生 Scene。
- 使文档变为 `invalid` 或 `incomplete` 的编辑会清空缓存的 View、Layout 与 Scene；会话绝不把上一版 Scene 当作当前结果返回。
- 下一次有效编辑是 `rebuilt` 补丁：所有对象重新加入。
- 越界变更抛出 `RangeError`，Scene 保持不变。

## 7. 等价性与诊断

每次更新的公共结果仍是普通 `CompileResult`，外加可选的 `view`、`layout`、`scene`，以及更新结果上的 `scenePatch`。测试逐字段对比一条全量链：

- `view` 与 `project(...)` 深相等；
- `layout` 与使用当前主题布局选项的 `layout(view, layoutOptions)` 深相等；
- `scene` 与 `buildScene(layout, theme, options)` 深相等；
- `scenePatch` 精确描述上一版与当前 Scene 之间的差异；
- 未变化的 Scene 对象与上一版结果中的对象是同一引用。

测试不设墙钟时间断言；等价性、对象身份与“无陈旧结果”才是要求。

## 8. 限制

V1.1 有意停在 Render IR：

- SVG 后端仍重建整个字符串；尚无 SVG、DOM 或 Canvas 的补丁协议；
- `patchScene` 先构造全部候选对象再算指纹；它复用对象而不是复用遍历，也不消费 Layout 的脏区信息；
- 会话在每次 update 时从文档解析主题；显式 `Theme` 对象保持固定。绘制编辑复用 Layout 并通过 `patchScene` 生效；布局几何编辑先重算 Layout；
- z-order 就是 Scene 数组顺序，没有独立的重绘顺序模型；
- 尚无 Canvas 后端与 HTML Overlay；
- 稳定布局重排仍是独立的 M2 里程碑（L-012）。

## 9. 测试与指标

实现覆盖：

- renderer 测试：首次补丁、未变化复用、trait/type/标签/边标签/group 标签变化、标题与尺寸变化、合成的增删与重排、主题变化、空 Scene、ID 唯一且稳定；
- 一段脚本化编辑序列，每一步的 Scene 都等于冷构建；
- pipeline 测试：所有呈现模式、graph 改名、theme 与 title 选项、无效文档、恢复与越界变更；
- 确定性的值编辑与结构编辑 fuzz，逐次对比全量链，并覆盖 `reused`、`patched`、`rebuilt`、`none` 四种 Scene 模式；
- 仓库中检入的 golden SVG 必须逐字节不变。

质量指标：

| 指标              | 目标                                                     |
| ----------------- | -------------------------------------------------------- |
| 场景补丁 ≡ 冷构建 | 每次更新的 Scene 等于对最终 Layout 的 `buildScene`       |
| 场景对象身份      | 未变化对象按同一引用返回                                 |
| 补丁精确性        | `added` / `updated` / `removed` / `order` 与实际差异一致 |
| 无陈旧 Scene      | 无效文档不返回 Scene                                     |
| 渲染一致          | 补丁不改变 SVG 字节                                      |
