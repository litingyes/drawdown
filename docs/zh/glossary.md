# 术语表

| 中文           | English             | 定义                                                               |
| -------------- | ------------------- | ------------------------------------------------------------------ |
| 模型           | Model               | 描述事实的语义层：元素、关系、类型、属性。不含坐标与视觉。         |
| 视图           | View                | 从模型中选择与组织内容的投影。                                     |
| 布局           | Layout              | 把 View 转成几何：位置、尺寸、路径、约束。                         |
| 主题           | Theme               | 语义到视觉的映射：Token、类型样式、形状、组件。                    |
| 渲染器         | Renderer            | 把 Scene Graph 输出为 SVG / Canvas / HTML 的后端。                 |
| 元素           | Element             | 具有身份的模型对象。节点、组、关系都是元素或一等对象。             |
| 关系           | Relationship        | 一等对象，拥有 ID、类型、属性与有序端点列表。                      |
| 端点           | RelationshipEnd     | 关系的参与端：`{ role, ref }`。                                    |
| 角色           | Role                | 端点在关系中的语义名，如 `source` / `target` / `end`。             |
| 包含           | Containment         | 语义上的父子关系，子元素最多一个父元素，无环。                     |
| 视觉分组       | Visual Grouping     | View 层的展示性分组，不改变模型。                                  |
| 身份           | ID                  | 不透明的稳定标识。IR 的身份依据。                                  |
| 别名           | Alias               | 源码中的符号，用于文本引用，可重命名。                             |
| 名称           | Name / Label        | 展示文本，可自由修改，不承担身份。                                 |
| 类型           | Type                | 对象是什么，规范形式 `prefix:name`。                               |
| Trait          | Trait               | 附加语义能力或分类，独立于 Type 与 Property。                      |
| 属性           | Property            | 类型化的结构化数据。                                               |
| 注解           | Annotation          | 关联到一个或多个元素的说明，不渲染为节点。                         |
| 草稿           | Draft               | 允许未解析引用的中间模型。                                         |
| 严格模式       | Strict Mode         | 未解析引用、未知类型等升级为错误的编译模式。                       |
| 类型化中间表示 | Typed IR            | 编译后的语义数据结构，系统核心资产。                               |
| 无损 CST       | Lossless CST        | 保留全部原文、注释与空白的语法树。V1.1 已实现；文本 Patch 未实现。 |
| 语义操作       | Semantic Operation  | 对 IR 的结构化修改指令，AI 与画布的唯一变更入口。                  |
| 修订           | Revision            | 文档内容的哈希，用于并发控制与缓存。                               |
| 能力           | Capability          | 类型可执行的语义行为：container / connectable / labelable 等。     |
| 形状           | Shape               | 渲染用的几何原语。                                                 |
| 组件           | Component           | 带插槽与语义的视觉组件，由 Shape 组合而成。                        |
| 场景图         | Scene Graph         | 与渲染后端无关的视觉中间表示。                                     |
| 视图状态       | ViewState           | 布局覆盖等交互状态，独立于文档与 IR。                              |
| 能力清单       | Capability Manifest | 机器可读的语言/类型/形状清单，供 AI 发现。                         |
