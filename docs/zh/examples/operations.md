<script setup>
import { data } from "../../.vitepress/examples/examples.data.ts";
import { OPERATION_CASES } from "../../.vitepress/examples/operations.ts";
</script>

# 语义操作

模型是事实来源，文本是投影。操作修改模型，文本投影只重写语义发生变化的语句。这是 AI Agent 与交互编辑器的变更面：它们不重写整块文本，也不产生坐标。

支持的操作有 `addElement`、`updateElement`、`removeElement`、`moveElement`、`addRelationship`、`updateRelationship`、`removeRelationship`、`annotate` 与 `transaction`。每个结果都会通过重新编译投影后的文本、比对 revision 来验证。

<OperationCompare
  v-for="operationCase in OPERATION_CASES"
  :key="operationCase.id"
  :operation-case="operationCase"
  :result="data.operations[operationCase.id]"
/>

## 投影保证什么

- 只重写受影响的语句；注释与无关语句保持原字节。
- `moveElement` 保留身份。作用域变化会改限定 id，所以投影写入显式 `id`，并重写所有指向旧路径的端点。
- `removeElement` 删除进出关系，以及指向该元素的 Annotation。
- `annotate` 把元数据追加到目标声明，而不是另起一条语句。
- 结果会重新编译验证。不一致就是失败，而不是静默的部分修改。

文本投影刻意放在独立包（`@drawdown/patch`）里：内存操作 API 保持小，不依赖解析器或编译器。

## Revision 与冲突

每份语义文档都有基于规范 JSON 的 SHA-256 revision。`applyOperations` 接受可选的 `baseRevision`；不匹配返回 `E_REVISION_CONFLICT`，文档保持不变。这是内存里的乐观并发，不是持久化协议。

浏览器 Playground 不执行语义操作。Revision 依赖 Node `crypto`，所以本页展示的是构建期由同一引擎生成、并由 Node 测试验证的结果。需要实时操作时用 CLI：

```bash
pnpm exec drawdown apply examples/order-system.draw \
  --ops '[{"op":"updateElement","id":"customer","patch":{"name":"Buyer"}}]'
```

## 为什么局部编辑重要

重写整个文件的 Agent 可能悄悄重排格式、丢注释、让编辑器光标失效。发送一个操作的 Agent 得到的是局部语句重写、一个新 revision 和可验证的 diff。上面的 Before/After 可以看到只有目标行移动。

## 可以试什么

- 对比 `ops-move`：节点移动、获得显式 `id`，边端点变成 `backend.db`。
- 对比 `ops-remove`：关系随元素一起消失。
- 在一份文件副本上运行上面的 CLI `apply`，检查 diff。
