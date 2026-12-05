# 术语表

| 中文           | English                    | 定义                                                                                                                       |
| -------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 模型           | Model                      | 描述事实的语义层：元素、关系、类型、属性。不含坐标与视觉。                                                                 |
| 视图           | View                       | 从模型中选择与组织内容的投影。                                                                                             |
| 布局           | Layout                     | 把 View 转成几何：位置、尺寸、路径、约束。                                                                                 |
| 主题           | Theme                      | 语义到视觉的映射：Token、类型样式、形状、组件。                                                                            |
| 主题 DSL       | Theme DSL                  | 声明式 `theme` 块，在内置或声明基底上覆盖绘制与可选几何 token；V1.4 在布局前解析几何。                                     |
| 声明主题       | Declared Theme             | 文档中的命名 `theme` 块；局部覆盖层，首个声明主题是默认值。                                                                |
| 主题选择       | Theme Selection            | 调用方选择 Theme 对象、声明名或内置名；未知选择是调用方错误。                                                              |
| 渲染器         | Renderer                   | 把 Scene Graph 输出为 SVG / Canvas / HTML 的后端。                                                                         |
| 元素           | Element                    | 具有身份的模型对象。节点、组、关系都是元素或一等对象。                                                                     |
| 关系           | Relationship               | 一等对象，拥有 ID、类型、属性与有序端点列表。                                                                              |
| 端点           | RelationshipEnd            | 关系的参与端：`{ role, ref }`。                                                                                            |
| 角色           | Role                       | 端点在关系中的语义名，如 `source` / `target` / `end`。                                                                     |
| 包含           | Containment                | 语义上的父子关系，子元素最多一个父元素，无环。                                                                             |
| 视觉分组       | Visual Grouping            | View 层的展示性分组，不改变模型。                                                                                          |
| 视图选择       | View Selection             | 选择命名视图及其投影元素；属于调用方渲染输入，不是模型数据。                                                               |
| 选择器         | Selector                   | 单键对象（`type` / `trait` / `id` / `group`），在 View 中选择元素及其子树。                                                |
| 视图组         | View Group                 | 视图级扁平分组，替代某个 View 的语义包含框，不改变模型。                                                                   |
| 布局块         | Layout Block               | 语义容器在父级作用域中占据的矩形：内部范围加上分组内边距与标题带；同级块不会重叠。                                         |
| 复合布局       | Compound Layout            | 语义容器先排内部、再作为整体参与父级的布局方式；视图级分组仍是扁平覆盖层。                                                 |
| 身份           | ID                         | 不透明的稳定标识。IR 的身份依据。                                                                                          |
| 别名           | Alias                      | 源码中的符号，用于文本引用，可重命名。                                                                                     |
| 名称           | Name / Label               | 展示文本，可自由修改，不承担身份。                                                                                         |
| 类型           | Type                       | 对象是什么，规范形式 `prefix:name`。                                                                                       |
| Trait          | Trait                      | 附加语义能力或分类，独立于 Type 与 Property。                                                                              |
| 属性           | Property                   | 类型化的结构化数据。                                                                                                       |
| 属性 Schema    | Property Schema            | 词汇表 Type 或 Trait 为属性值声明的 JSON Schema 子集，由编译器校验。                                                       |
| 注解           | Annotation                 | 关联到一个或多个元素的说明，不渲染为节点。                                                                                 |
| 草稿           | Draft                      | 允许未解析引用的中间模型。                                                                                                 |
| 严格模式       | Strict Mode                | 未解析引用、未知类型等升级为错误的编译模式。                                                                               |
| 类型化中间表示 | Typed IR                   | 编译后的语义数据结构，系统核心资产。                                                                                       |
| 无损 CST       | Lossless CST               | 保留全部原文、注释与空白的语法树。V1.1 已实现。                                                                            |
| 文本投影       | Text Projection            | 把语义操作结果写回局部 `.draw` 编辑，并通过重编译验证。                                                                    |
| 增量解析       | Incremental Parsing        | 只重新解析受编辑影响的语法窗口，复用未变化的语句。                                                                         |
| 增量编译       | Incremental Compilation    | 复用或补丁上一版语义结果，使编辑结果与全量编译等价而无需总是全量执行。                                                     |
| 语义依赖图     | Semantic Dependency Graph  | session 级记录：每条 edge/chain 站点的查找探针、解析结果与隐式创建。                                                       |
| 脏区装配       | Dirty-Region Assembly      | 只重算依赖输入发生变化的站点，同时重建 draft 的装配方式。                                                                  |
| 查找探针       | Lookup Probe               | 名字查找的有序一步：作用域/名字符号检查或子作用域检查。                                                                    |
| 复用计划       | Reuse Plan                 | 可把上一版端点解析注入普通 resolver 的干净站点集合。                                                                       |
| 稳定单元身份   | Stable Unit Identity       | 通过把语句 span 映射过文本变更而跨编辑保持的 session 级单元 id。                                                           |
| 装配模式       | Assembled Mode             | `assembled` session 模式：结构编辑复用解析，失败则全量回退。                                                               |
| 语法窗口       | Syntax Window              | 为一次文本变更而重新解析的连续顶层语句区间。                                                                               |
| 拓扑键         | Topology Key               | 稳定身份与结构的指纹，决定语义结果能否原地补丁。                                                                           |
| 源码映射       | Source Map                 | 编译器输出，把对象 id 映射到声明语句、作用域、alias 以及 chain/匿名位置。                                                  |
| 文本编辑       | Text Edit                  | 针对原文的互不重叠 `{ start, end, newText }` 替换。                                                                        |
| 隐式元素回收   | Implicit GC                | 删除不再被引用的隐式元素，因为文本无法声明它们。                                                                           |
| 匿名 ID 稳定化 | Anonymous ID Stabilization | 给后续匿名关系补显式 id，避免删除使它们重新编号。                                                                          |
| 语义操作       | Semantic Operation         | 对 IR 的结构化修改指令，AI 与画布的唯一变更入口。                                                                          |
| 修订           | Revision                   | 文档内容的哈希，用于并发控制与缓存。                                                                                       |
| 能力           | Capability                 | 类型可执行的语义行为：container / connectable / labelable 等。                                                             |
| 形状           | Shape                      | 渲染用的几何原语。                                                                                                         |
| 组件           | Component                  | 带插槽与语义的视觉组件，由 Shape 组合而成。                                                                                |
| 场景图         | Scene Graph                | 与渲染后端无关的视觉中间表示。                                                                                             |
| 视图状态       | ViewState                  | 布局覆盖等交互状态，独立于文档与 IR。                                                                                      |
| 能力清单       | Capability Manifest        | 机器可读的语言/类型/形状清单，供 AI 发现。                                                                                 |
| 增量投影       | Incremental Projection     | 复用未变化的 View 投影条目，只重建变化的条目。                                                                             |
| 几何键         | Geometry Key               | 所有布局输入的指纹；键相等即可安全复用几何。                                                                               |
| 布局状态       | Layout State               | 上一版 View + Layout + 解析后的 intent，是增量重排所需的快照。                                                             |
| 稳定布局       | Stable Layout              | 可选的布局模式：用上一版放置引导重排，存活块保持层与层内顺序，仍存活的层保持横轴起点。                                     |
| 布局快照       | Layout Snapshot            | 会话内记录每个块的 scope、layer、index 与层起点；稳定重排消费它，它不进入 IR 或 Scene。                                    |
| 位移           | Layout Movement            | 一次重排后报告的保持、移动、新增与删除的节点矩形数量。                                                                     |
| 扩展           | Extension                  | 带 `drawdown` 清单的 npm 包，提供声明式 vocabulary 与 theme。                                                              |
| 扩展清单       | Extension Manifest         | `package.json` 中的 `drawdown` 字段：`apiVersion`、`id`、`engines` 与 provide 列表。                                       |
| 扩展宿主       | Extension Host             | 负责解析扩展 specifier 并读取其 JSON 文件的环境；加载器本身不做 I/O。                                                      |
| 呈现会话       | Pipeline Session           | 编译器 session + View 投影 + Layout + Scene，随文本编辑更新。                                                              |
| 场景补丁       | Scene Patch                | 两个 Scene Graph 之间的差异：新增、更新、删除的对象 id、最终 z-order 与复用计数。                                          |
| 稳定场景 ID    | Stable Scene ID            | 由语义 id 与对象角色派生的 Scene 对象 id；语义 id 不变时跨编辑稳定。                                                       |
| 布局约束       | Layout Constraint          | 视图级 L2 意图：把节点并入同一层（`align`）、固定层内顺序（`order`）或贴住层的交叉轴边缘（`pin`）；编译期解析，不进入 IR。 |
| 同层对齐       | Layer Alignment            | `align` 约束：一组节点共享一层，在 `right` 视图中是一列、在 `down` 视图中是一行；最靠后的成员决定层号。                    |
| 钉边           | Pin                        | `pin` 约束：把节点放到本层交叉轴的 `start` 或 `end`，边相对视图方向。                                                      |
