# 决策日志

记录 Drawdown 的全部设计决策。`状态` 表示设计结论，`实现` 表示 V1 仓库中的落地程度。

- **Accepted**：方向已定，V1 按此实现。
- **Proposed**：方向合理，尚未实现或验证。
- **Deferred**：明确推迟。
- **Superseded**：被后续决策取代。

## D · 架构（第一阶段）

| ID    | 决策                                                   | 状态     | 实现                               |
| ----- | ------------------------------------------------------ | -------- | ---------------------------------- |
| D-001 | 采用 Model / View / Layout / Theme / Renderer 五层架构 | Accepted | Done（包边界）                     |
| D-002 | 统一 Document Core + 多种领域模型                      | Accepted | Partial（仅 Graph）                |
| D-003 | Graph Model 是第一个实现的领域模型                     | Accepted | Done                               |
| D-004 | 文本 DSL 是人类编辑入口，Typed IR 是语义执行核心       | Accepted | Done                               |
| D-005 | 对象身份与显示名称分离，支持稳定 ID                    | Accepted | Partial（ID-001 + 显式 id 持久化） |
| D-006 | 布局默认自动化，逐步开放约束与手动调整                 | Accepted | Partial（仅自动）                  |

## S · DSL 语法（第三阶段）

| ID    | 决策                                                              | 状态                         | 实现                                                          |
| ----- | ----------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------- |
| S-001 | Hybrid Syntax：Expression / Declaration / Composition 共存        | Accepted                     | Done                                                          |
| S-002 | Alias 与 Label 分离                                               | Accepted                     | Done                                                          |
| S-003 | 支持隐式节点创建                                                  | Accepted                     | Done                                                          |
| S-004 | 支持节点类型声明                                                  | Accepted                     | Done                                                          |
| S-005 | `->` / `<-` / `<->` / `--` 四种关系运算符                         | Accepted                     | Done                                                          |
| S-006 | 支持命名 Relationship                                             | Accepted                     | Done                                                          |
| S-007 | 支持链式简写                                                      | Accepted                     | Done                                                          |
| S-008 | 嵌套声明表达 Semantic Containment                                 | Accepted                     | Done                                                          |
| S-009 | Trait 独立于 Type 与 Property                                     | Accepted                     | Done                                                          |
| S-010 | JSON-like Property Values                                         | Accepted                     | Done（2020-12 子集；Draft 警告、Strict 错误）                 |
| S-011 | View / Theme 独立于 Model                                         | Accepted                     | Done（View 方向、选择与分组；V1.4 应用绘制 + 几何 Theme DSL） |
| S-012 | 通用表达式与宏                                                    | Deferred                     | 未引入                                                        |
| S-013 | 显式持久化 ID 的写法                                              | Accepted（V1 用 `id:` 属性） | Done                                                          |
| S-014 | 多模型、跨文件 import 语法                                        | Deferred                     | 仅解析 import                                                 |
| S-015 | View-level Grouping                                               | Accepted（V1.2）             | Done（扁平视图组按视图替代包含框）                            |
| S-016 | Edge 声明也接受与 Node 相同的 `with` trait 子句                   | Accepted                     | Done                                                          |
| S-017 | Trait 子句接受限定点号名（`with demo.audited`）                   | Accepted                     | Done                                                          |
| S-018 | View 选择：单键选择器对象；命中贡献子树；排除优先；边跟随可见端点 | Accepted                     | Done                                                          |

## C · 编译器（第四阶段）

| ID    | 决策                                                                                                                                                                | 状态     | 实现                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------- |
| C-001 | 编译器模式：长期持有的 Language Service                                                                                                                             | Accepted | Partial（session 已实现；LSP 推迟）                                   |
| C-002 | 编译结构：CST → AST → Typed IR                                                                                                                                      | Accepted | Partial（无损 CST；IR 仍由 AST 构建）                                 |
| C-003 | 源代码保存：Source Text + Source Map                                                                                                                                | Accepted | Done（CST + `compile().locations`）                                   |
| C-004 | 语义解析：Multi-pass Compiler                                                                                                                                       | Accepted | Done                                                                  |
| C-005 | 引用解析：Scoped Symbol Table                                                                                                                                       | Accepted | Done                                                                  |
| C-006 | 容错模式：Draft / Strict                                                                                                                                            | Accepted | Done                                                                  |
| C-007 | 属性校验：JSON Schema + Semantic Validator                                                                                                                          | Accepted | Done（2020-12 子集）                                                  |
| C-008 | 增量解析：手写语句窗口；评估后未采用 Lezer                                                                                                                          | Accepted | 已实现（`IncrementalParser`）                                         |
| C-009 | 依赖更新：语义依赖图 + 探针验证的复用；结构编辑装配并保守回退全量                                                                                                   | Accepted | 已实现（session 解析图 + `assembled`）                                |
| C-010 | 布局：Layout Adapter，禁止污染 Semantic IR                                                                                                                          | Accepted | Done（adapter + 独立 IR）                                             |
| C-011 | 编辑接口：Transactional Semantic Operations                                                                                                                         | Accepted | Done（内存 + 结构文本投影）                                           |
| C-012 | 编辑器协议：LSP Compatibility                                                                                                                                       | Deferred | 未实现                                                                |
| C-013 | AI 接口：Structured Diagram Operations                                                                                                                              | Accepted | Done（操作 + schema --json）                                          |
| C-014 | 测试标准：Incremental / Full Compilation Equivalence                                                                                                                | Accepted | 已实现（parser/compiler/assembled fuzz + 字段等价）                   |
| C-015 | 无损 CST：token 叶子携带 leading trivia，parser 按 token 区间包裹成树                                                                                               | Accepted | Done（`printCst` 回放测试）                                           |
| C-016 | 文本投影 = 语义 diff + 局部语句重写；重编译并比较 revision；不可表达时原子失败                                                                                      | Accepted | Partial（结构操作）                                                   |
| C-017 | 增量 session：单次连续变更、span 安全复用、显式全量回退、不返回陈旧结果                                                                                             | Accepted | 已实现（`IncrementalParser` + `CompilerSession`）                     |
| C-018 | 脏区装配：用映射 span 维持单元身份、查找探针、隐式创建者闭包；复用注入普通 resolver                                                                                 | Accepted | 已实现（`assembled`）                                                 |
| C-019 | 属性 Schema：registry 声明的 JSON Schema 2020-12 子集；类型链 + Traits 合取组合，根允许键取并集；不支持的关键字在注册期报错；Draft 警告、Strict 错误，IR 保留原始值 | Accepted | Done（`@drawdown/schema`、`@drawdown/compiler`）                      |
| C-020 | 主题声明编译为与渲染器无关的 `ThemeSpec`；收集与校验在 `@drawdown/theme`；首个声明主题是默认投影输入，选择属于调用方状态                                            | Accepted | Done（`@drawdown/theme`、`@drawdown/compiler`、`@drawdown/pipeline`） |

## L · View 与布局（第五阶段）

| ID    | 决策                                                                                         | 状态     | 实现                                                                               |
| ----- | -------------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| L-001 | View 定位：Semantic Projection                                                               | Accepted | Done                                                                               |
| L-002 | Layout 模型：独立 Layout Graph                                                               | Accepted | Done                                                                               |
| L-003 | Theme 处理：布局前几何解析，布局后视觉渲染                                                   | Accepted | Done（V1.4 主题几何 token；绘制仍只在 Scene）                                      |
| L-004 | Layout 单位：Logical CSS Pixel                                                               | Accepted | Done                                                                               |
| L-005 | 坐标系：局部坐标 + 世界坐标                                                                  | Accepted | Partial（仅世界坐标）                                                              |
| L-006 | 默认算法：Auto Selection                                                                     | Proposed | 固定 layered                                                                       |
| L-007 | 主要算法引擎：elkjs                                                                          | Deferred | 内置引擎                                                                           |
| L-008 | 默认流程布局：ELK Layered                                                                    | Proposed | 内置 layered                                                                       |
| L-009 | 约束体系：Hard / Soft / Preferences                                                          | Deferred | 未实现                                                                             |
| L-010 | 嵌套布局：Compound Layout                                                                    | Accepted | Not started（扁平 + 派生包围盒）                                                   |
| L-011 | Port：Semantic Port 与 Layout Port 分离                                                      | Deferred | 未实现                                                                             |
| L-012 | 布局稳定性：Previous Layout + Assisted Mode                                                  | Deferred | 未实现（几何复用不移动既有节点）                                                   |
| L-013 | Geometry 与 Semantic IR 分离                                                                 | Accepted | Done                                                                               |
| L-014 | 执行环境：Web Worker                                                                         | Deferred | CLI 同步执行                                                                       |
| L-015 | Layout 更新：Revision + Cache + Stale Result Rejection                                       | Deferred | 未实现                                                                             |
| L-016 | 增量呈现：逐条投影指纹 + 基于 LayoutState 的几何键布局复用；全量回退；稳定重排仍 deferred    | Accepted | Done（`@drawdown/pipeline`、`reproject`、`relayout`）                              |
| L-017 | 命名视图：选择器 id 在编译期解析，投影期过滤并做向上组框闭包；未知选择是调用方错误，不是诊断 | Accepted | Done（`@drawdown/compiler`、`@drawdown/view`、`@drawdown/pipeline`、CLI `--view`） |
| L-018 | 视图级分组：扁平组替代该视图的语义包含框；先到先得；`~vg:` id 由视图名与组名派生             | Accepted | Done                                                                               |

## T · 主题与渲染（第六阶段）

| ID    | 决策                                                                                                                                                                                                                                                                                          | 状态     | 实现                                                                                      |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------- |
| T-001 | Theme 定位：Semantic Visual Mapping                                                                                                                                                                                                                                                           | Accepted | Partial（内置 + 声明主题）                                                                |
| T-002 | Token System 独立于 CSS                                                                                                                                                                                                                                                                       | Accepted | Partial（TS 常量）                                                                        |
| T-003 | Token 分类：Primitive / Semantic / Component / Geometry                                                                                                                                                                                                                                       | Accepted | Partial（内置 + 声明绘制与几何）                                                          |
| T-004 | Style Resolution：确定性优先级                                                                                                                                                                                                                                                                | Accepted | Partial（内置 + 声明覆盖；主题几何先于 Layout；无 View/Element 覆盖）                     |
| T-005 | Geometry / Paint 两套独立样式                                                                                                                                                                                                                                                                 | Accepted | Done（显式 `geometry` token；绘制只在 Scene）                                             |
| T-006 | Component Mapping：Semantic Type → Component                                                                                                                                                                                                                                                  | Accepted | Partial（registry hint + 声明形状映射）                                                   |
| T-007 | Trait Styling：独立规则、可组合                                                                                                                                                                                                                                                               | Accepted | Done                                                                                      |
| T-008 | Shape：独立 Shape Registry                                                                                                                                                                                                                                                                    | Accepted | Partial（内置 6 形状）                                                                    |
| T-009 | Rich Node：Component Recipe + Slots                                                                                                                                                                                                                                                           | Deferred | 未实现                                                                                    |
| T-010 | Visual IR：Renderer-independent Scene Graph                                                                                                                                                                                                                                                   | Accepted | Done                                                                                      |
| T-011 | Renderer：Backend Plugin                                                                                                                                                                                                                                                                      | Accepted | Partial（单 SVG 后端）                                                                    |
| T-012 | V1 Renderer：SVG-first                                                                                                                                                                                                                                                                        | Accepted | Done                                                                                      |
| T-013 | Interactive HTML：HTML Overlay                                                                                                                                                                                                                                                                | Deferred | 未实现                                                                                    |
| T-014 | Canvas：后续扩展                                                                                                                                                                                                                                                                              | Deferred | 未实现                                                                                    |
| T-015 | Asset：独立 Asset Registry                                                                                                                                                                                                                                                                    | Deferred | 未实现                                                                                    |
| T-016 | Accessibility：Scene Graph 原生支持                                                                                                                                                                                                                                                           | Accepted | Partial（role / aria-label）                                                              |
| T-017 | Export：独立 Export API                                                                                                                                                                                                                                                                       | Accepted | Partial（build → SVG）                                                                    |
| T-018 | Incremental Rendering：Scene Patch + Stable Scene ID                                                                                                                                                                                                                                          | Accepted | Done（`patchScene`、`PipelineSession.scene`）                                             |
| T-019 | Scene Patch 契约：scene id 由语义 id 派生；逐对象值指纹决定复用；未变化对象保持身份；header 与 z-order 单独比较；V1.1 的 SVG 后端保持冷渲染                                                                                                                                                   | Accepted | Done（`patchScene`、`PipelineSession.scenePatch`）                                        |
| T-020 | Theme DSL：theme 块是内置或声明基底上的局部覆盖层；绘制值是字面量，几何是显式对象，不做 token 间接；重名或保留名是错误，非法值在 Draft 警告、Strict 报错                                                                                                                                      | Accepted | Done（`@drawdown/theme`）                                                                 |
| T-021 | 主题选择优先级：显式 `Theme` 对象 > 显式名称/id > 首个声明主题 > 内置 `default`；显式选择未知主题是调用方错误；没有布局几何的主题不改变 View 与 Layout                                                                                                                                        | Accepted | Done（`present`、`PipelineSession`、CLI、Playground）                                     |
| T-022 | 主题几何 token：显式 `geometry` 对象独立于绘制；布局 token（`fontSize`、`nodeGap`、`layerGap`、`padding`、`groupPadding`、`groupTitleHeight`、`minNodeWidth`、`nodeHeight`）在布局前解析为 `LayoutIntent` 并进入几何键，`labelFontSize` 只作用于 Scene；只有解析后的布局几何变化才重算 Layout | Accepted | Done（`@drawdown/theme`、`@drawdown/layout`、`@drawdown/renderer`、`@drawdown/pipeline`） |

## E · 扩展与 AI 协议（第七阶段，本次新增）

| ID    | 决策                                                                                       | 状态     | 实现                                                |
| ----- | ------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------- |
| E-001 | 扩展单元 = npm 包 + `drawdown` 清单，不修改 Core 语法                                      | Proposed | 未实现                                              |
| E-002 | 扩展种类：vocabulary / theme / shape / component / renderer / layout / importer / exporter | Proposed | 未实现                                              |
| E-003 | 类型命名空间 `prefix:name`，内置 core / graph，冲突为注册错误                              | Accepted | Done（内置）                                        |
| E-004 | 能力注册表由宿主注入，编译核心保持纯函数                                                   | Accepted | Done                                                |
| E-005 | 未知类型 / Trait：Draft 警告，Strict 错误                                                  | Accepted | Done                                                |
| E-006 | 清单版本 apiVersion + engines；不兼容扩展跳过并诊断                                        | Proposed | 未实现                                              |
| E-007 | 语义操作是 AI / 画布唯一变更入口，文本是投影                                               | Accepted | Partial（内存操作 + 文本投影；chain link 改写待做） |
| E-008 | Revision 内容哈希 + baseRevision，冲突结构化、不半写                                       | Accepted | Done                                                |
| E-009 | AI 发现：`drawdown schema --json` + MCP                                                    | Accepted | Partial（CLI 清单）                                 |
| E-010 | 布局覆盖属于 ViewState，不进 DSL / IR                                                      | Proposed | 未实现                                              |
| E-011 | 交互编辑映射为操作；拖拽不修改语义                                                         | Proposed | 未实现                                              |
| E-012 | 信任边界：声明式扩展安全，代码扩展显式信任，SVG 净化                                       | Proposed | 未实现                                              |
| E-013 | Undo/Redo = 操作事务日志，文本与画布共享                                                   | Proposed | 未实现                                              |
| E-014 | V1 不做 CRDT，冲突以诊断暴露                                                               | Accepted | Done（冲突诊断）                                    |
| E-015 | 移动元素时把声明带显式 `id:` 写进目标容器，并重写所有解析到它的端点                        | Accepted | Done                                                |
| E-016 | annotation id 与数组顺序由文本决定；投影只对齐，不写入 id                                  | Accepted | Done                                                |
| E-017 | 链语句按需拆分：未改动段保留为链，被改动或需要固定 id 的链接单独成边并写显式 id            | Accepted | Done                                                |

## V · 仓库初始化决策

| ID    | 决策                                                                                                                                                                                            | 理由                                                                                                                                      |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| V-001 | pnpm workspace，9 个私有包，零运行时依赖；Node 原生运行 TS                                                                                                                                      | 避免构建链；包边界先立住，暂不发布                                                                                                        |
| V-002 | 文件扩展名 `.draw`；scope `@drawdown/*`                                                                                                                                                         | 沿用对话候选；发布前核验                                                                                                                  |
| V-003 | V1 仅 Graph 领域；`graph { }` 隐式 model                                                                                                                                                        | 默认路径极简                                                                                                                              |
| V-004 | ID-001：显式 `id:` 优先，否则作用域限定 alias                                                                                                                                                   | 零配置可用，保留显式身份                                                                                                                  |
| V-005 | TYPE-001：无前缀 → `graph:`；`a.b` → `a:b`                                                                                                                                                      | 兼容两种写法，IR 统一                                                                                                                     |
| V-006 | 内置确定性 layered，不引入 elkjs；冻结 LayoutEngine                                                                                                                                             | 先验证纵切，再换引擎                                                                                                                      |
| V-007 | 布局覆盖属于独立 ViewState                                                                                                                                                                      | 回答对话开放问题                                                                                                                          |
| V-008 | 关系必须有 ID；单主类型 + Traits；Port 不进 Core                                                                                                                                                | 回答对话开放问题                                                                                                                          |
| V-009 | 初始化不自动提交 git                                                                                                                                                                            | 保留人工审阅与提交时机                                                                                                                    |
| V-010 | 工具链统一到 Vite+（`vite-plus`）：`vp check` 汇总 Oxfmt、Oxlint、tsrs；`vp staged` + `.vite-hooks` 承担提交前检查                                                                              | 单一配置文件 `vite.config.ts`；`pnpm check` = `vp check && pnpm test`；tsconfig 移除 `baseUrl` 以启用 tsrs                                |
| V-011 | 启用 landmines 全部规则；内置 Oxlint 只开 correctness / suspicious / perf，外加精选规则（`eqeqeq`、`prefer-const`、`no-var`、`no-duplicate-imports`、`consistent-type-imports`、`no-cycle` 等） | pedantic / style 整类会引入 `no-magic-numbers`、`import/no-named-export` 等与本仓库约定冲突的规则；`oxc/no-map-spread` 单独关闭，理由同前 |
| V-012 | 格式化全仓库（含 Markdown），`examples/` 冻结                                                                                                                                                   | 黄金 SVG 由测试逐字节比对，不能重排；`.draw` 不在 Oxfmt 支持范围内                                                                        |
| V-013 | 文档站中英双语：`docs/` 为英文默认 locale，`docs/zh/` 为中文 locale；导航与侧边栏由 `docs/.vitepress/config.mts` 的页面清单生成                                                                 | 英文是默认入口，中文保留原始设计语料；页面清单避免两种语言的结构漂移                                                                      |
| V-014 | 新增第 10 个私有包 `@drawdown/patch` 负责文本投影；`@drawdown/operations` 保持只依赖 core                                                                                                       | 文本投影是投影适配层，不是语义变更原语；把依赖方向挡在 operations 之外，避免内存 API 被编译器依赖拖重                                     |
| V-015 | 解析图只属于 session：`compile()` 不构建它，`CompileResult` 不携带它，公共查询门面是 `session.graph`                                                                                            | 让纯编译结果保持精简，把增量机制挡在 IR 契约之外                                                                                          |
| V-016 | 第 11 个私有包 `@drawdown/pipeline` 负责呈现会话；View 与 Layout 保留各自层内的增量原语                                                                                                         | 对齐 `CompilerSession`，同时不让依赖方向倒挂；编译器仍在 View/Layout 之下                                                                 |
| V-017 | 第 12 个私有包 `@drawdown/theme` 负责 Theme 模型、内置主题、主题 spec 与选择；compiler、renderer、pipeline 依赖它                                                                               | 让 Theme 成为真正的层而不是 renderer 的子模块，并为未来的扩展主题留出位置                                                                 |
