# 路线图

## M0 · 初始化纵切（已完成）

目标：验证「文本 → 语义 → 布局 → 视觉」整条链路。

- [x] pnpm workspace + 初始 9 个私有包
- [x] Core IR、诊断、值模型
- [x] Lexer / Parser / AST / Formatter
- [x] Schema Registry（core / graph 词表）
- [x] 多趟编译器：符号表、隐式节点、Draft/Strict、校验
- [x] View 投影
- [x] 确定性 layered 布局
- [x] 内置主题 + Scene Graph + SVG
- [x] 语义操作 + Revision
- [x] CLI：build / check / fmt / ir / schema
- [x] 示例、benchmark、golden、测试

验收：`pnpm check` 全绿；`drawdown build` 能对示例出图；相同输入两次渲染字节一致。

## M1 · 语言与编译器硬化（V1.1）

- [x] 无损 CST（保留全部 trivia 与 span）
- [x] 语义操作 → 文本投影（只改目标语句）
  - [x] 结构操作：add / update / remove element 与独立 relationship
  - [x] `moveElement` 与端点引用重写
  - [x] `annotate` 与注解 id / 顺序对齐
  - [x] chain link 改写
- [x] 增量解析（顶层语句窗口、无损拼接、全量解析安全回退；评估后本轮未采用 Lezer）
- [x] 增量编译 session（`cached` / `patched` / `assembled` / `full`；保守全量回退）
- [x] 声明 → 边解析图（查找探针、隐式创建者闭包）
- [x] 结构编辑的脏区语义装配（`assembled`；声明、draft 与校验仍全量重建）
- [x] View 级脏区投影与增量布局（几何键复用；稳定重排仍属 M2）
- [x] JSON Schema 属性校验（2020-12 子集；Type/Trait 组合）
- [ ] 跨文件 import 与多模型
- [x] View 过滤与视图级分组（命名视图、选择器、扁平视图组）
- [ ] 重复声明的 `extend` / `augment` 机制
- [ ] 稳定 ID 映射（跨会话）

## M2 · 布局

- [ ] ELK Adapter（先冻结 Layout Graph / Intent 再接入）
- [x] 布局约束：方向、对齐、顺序、pin（V1.5）
- [x] Compound Layout：容器内布局 + 跨容器连接（V1.6）
- [x] 布局稳定性：上一版布局引导分层、层内顺序与层起点（V1.7）
- [ ] ViewState：布局覆盖、位移上界、assisted mode
- [ ] Web Worker 执行
- [ ] 布局质量评测集（边交叉、重叠、稳定性）

## M3 · 视觉

- [x] 增量渲染：Scene Patch + 稳定 Scene ID
- [x] 自定义 Theme DSL 生效（V1.3）
- [x] 主题几何 token（字号、间距、节点尺寸）（V1.4）
- [x] 图标与图片资产：节点引用、类型 token、图标包、安全 SVG（V1.9）
- [ ] Shape Registry 扩展
- [ ] Component / Slot / Asset
- [ ] Canvas 与 HTML Overlay 后端
- [ ] 导出 API（PNG / PDF / JSON）
- [ ] 键盘导航与完整可访问性

## M4 · 生态与 AI

- [x] 扩展清单加载（声明式），支持 vocabulary 与 theme（V1.8）
- [ ] 扩展自动发现与依赖解析
- [ ] 扩展沙箱与权限
- [ ] MCP server 与 LSP
- [ ] 交互运行时：选择、拖拽、创建边
- [ ] ViewState 持久化
- [ ] Undo / Redo
- [ ] 多人协作（revision 冲突处理，CRDT 可选）

## 长期

- Sequence / State / ER / Timeline / Chart 领域模型
- Mermaid / D2 导入导出
- Agent 评测：生成成功率、语义正确率、局部编辑成本
- 与文档平台、设计工具的集成

## 质量指标

| 指标               | 目标                                                         |
| ------------------ | ------------------------------------------------------------ |
| 增量 ≡ 全量        | 所有增量路径的语义与诊断一致                                 |
| 呈现 ≡ 全量        | 每次更新的 View 与 Layout 与全量投影 + 布局一致              |
| 布局复用安全       | 只有几何键未变时才复用几何                                   |
| 无陈旧呈现         | 无效文档不返回 View 或 Layout                                |
| 场景补丁 ≡ 冷构建  | 每次更新的 Scene 与对最终 Layout 冷构建的 Scene 一致         |
| 场景对象身份       | 未变化的 Scene 对象按同一引用返回                            |
| View 选择 ≡ 冷投影 | 选中视图等于相同选择器的冷投影                               |
| 视图组不进入 IR    | 视图级分组不改变语义包含关系                                 |
| 复合容器包含       | 同级容器框不重叠；每个子项都在最近的容器框内                 |
| 稳定布局局部性     | 存活块保持层与层内顺序（约束除外）；只有新块与受影响的层移动 |
| 扁平布局兼容       | 没有容器组的 View 与 V1.5 Layout 逐字节一致                  |
| Formatter 幂等     | `format(format(x)) === format(x)`                            |
| CST 回放           | `printCst(parse(x).cst) === x` 恒成立                        |
| 渲染确定性         | 相同输入字节一致                                             |
| 主题只影响绘制     | 只改绘制的主题不改变 View、Layout 或几何                     |
| 主题几何隔离       | 只有解析后的布局几何变化才重算 Layout；标签不触发            |
| 语法错误恢复       | 截断输入仍产出 Draft + 诊断                                  |
| AI 编辑            | 单对象修改只产生局部文本变更                                 |

## 非目标

- 覆盖 Mermaid 全部图表类型。
- 自己发明通用布局算法。
- 把样式写进语义模型。
- 用坐标作为 AI 的主要编辑手段。
