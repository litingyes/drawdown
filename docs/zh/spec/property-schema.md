# 词汇表属性 Schema · V1.1 规范

- 版本：0.1
- 状态：Accepted（已在 `packages/schema` 与 `packages/compiler` 实现）
- 对应 RFC：[0002 核心语义模型](../rfc/0002-core-model.md)、[0004 编译器](../rfc/0004-compiler.md)
- 相关：[V1 IR](ir.md)、[V1 语法](grammar.md)

## 1. 目的

属性是类型化数据，不是任意 JSON 垃圾桶。本规范定义词汇表如何声明对象属性记录的形状、Type 继承链与 Trait 的 Schema 如何组合，以及编译器如何报告违规，同时不破坏 Draft 模式的编辑体验。

设计保持三条边界：

- Schema 属于 **Capability Registry**，不进入 `.draw` 文本；
- Schema 只校验**属性记录**，从不改写它；
- Typed IR 仍然存原始 JSON-like `Value`，所以布局、主题与渲染器都不需要知道校验。

## 2. Schema 的位置

`TypeDefinition` 与 `TraitDefinition` 各接受一个可选 `schema`。Schema 描述整个属性记录，因此根是 object schema。

```ts
import {
  builtinVocabularies,
  createRegistry,
  type Vocabulary,
} from "@drawdown/schema";

const demo: Vocabulary = {
  prefix: "demo",
  types: [
    {
      id: "demo:task",
      vocabulary: "demo",
      capabilities: ["connectable", "labelable", "annotation-target"],
      schema: {
        required: ["owner"],
        additionalProperties: false,
        properties: {
          owner: { type: "string", minLength: 1 },
          priority: { type: "integer", minimum: 1, maximum: 5 },
          tags: {
            type: "array",
            items: { type: "string" },
            uniqueItems: true,
          },
        },
      },
    },
  ],
  traits: [
    {
      id: "demo:audited",
      vocabulary: "demo",
      schema: {
        required: ["reviewer"],
        properties: { reviewer: { type: "string" } },
      },
    },
  ],
};

const registry = createRegistry([...builtinVocabularies(), demo]);
```

文本只写值：

```draw
graph "Plan" {
  ship: demo.task "Ship" with demo.audited {
    owner: "platform"
    priority: 3
    reviewer: "ops"
  }
}
```

Trait 与 Type 一样接受点号命名空间写法：`with demo.audited` 会归一化为 `demo:audited`。

Registry 由宿主注入。V1.1 不能在文档里声明 Schema；扩展 manifest 加载已在 V1.8 落地（`@drawdown/extensions`）。

## 3. Schema 语言

V1.1 接受 JSON Schema 2020-12 的一个子集。子集刻意保持小：覆盖类型化数据与组合，而不是整个规范。

### 3.1 支持的关键字

| 关键字                                  | 值                    | 含义                                                                |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------- |
| `type`                                  | 单个类型或类型数组    | `string`、`number`、`integer`、`boolean`、`object`、`array`、`null` |
| `enum`                                  | 非空值数组            | 与其中一个成员深比较相等                                            |
| `const`                                 | 单个值                | 与该值深比较相等                                                    |
| `properties`                            | Schema 对象           | 每个命名属性的 Schema                                               |
| `required`                              | 属性名数组            | 每个名字都必须存在                                                  |
| `additionalProperties`                  | boolean               | `false` 时禁止未知键                                                |
| `items`                                 | Schema                | 应用到每个数组项                                                    |
| `minItems` / `maxItems`                 | 非负整数              | 数组长度边界                                                        |
| `uniqueItems`                           | boolean               | 任意两项不得深比较相等                                              |
| `minLength` / `maxLength`               | 非负整数              | 按 Unicode 码点计算的字符串长度                                     |
| `pattern`                               | 正则字符串            | ECMA-262 搜索，不自动锚定                                           |
| `minimum` / `maximum`                   | 有限数字              | 包含边界                                                            |
| `exclusiveMinimum` / `exclusiveMaximum` | 有限数字              | 不包含边界                                                          |
| `multipleOf`                            | 大于零的有限数字      | 数值整除，带很小的浮点容差                                          |
| `title` / `description`                 | 字符串                | 出现在 manifest 里的注解                                            |
| `default` / `examples`                  | JSON-like 值 / 值数组 | 仅作注解，从不注入                                                  |

### 3.2 不支持的关键字

以下关键字会在词汇表注册时被拒绝，而不是静默失效：

`$ref`、`$defs`、`oneOf`、`anyOf`、`allOf`、`not`、`if`、`then`、`else`、`patternProperties`、`propertyNames`、`dependentRequired`、`dependentSchemas`、`format`、`contains`、`prefixItems`，以及 3.1 之外的任何关键字。`additionalProperties` 只支持 boolean 形式，对象形式会被拒绝。

注册期确立 Schema 的可信性。如果宿主绕过注册，校验只保证子集内的确定性行为。

### 3.3 注册规则

出现以下情况时，`createRegistry` 与 `registerVocabulary` 抛出 `Error`：

- 不是对象，或嵌套超过 32 层；
- 使用 3.1 之外的关键字，或关键字类型错误；
- `enum` 为空、`type` 重复、`required` 重复，或 `pattern` 非法；
- 计数为负、不是整数，或 `minLength > maxLength`、`minItems > maxItems`、`minimum > maximum`、`exclusiveMinimum > exclusiveMaximum`；
- 在根 `properties` 或根 `required` 中声明 `id`；
- 挂在 Type / Trait 之外的对象上。

注册失败是原子的：词汇表不会加入，类型与 Trait 不会进入索引，之前的注册不受影响。

### 3.4 根规则与保留的 `id`

Type/Trait Schema 描述属性记录，因此：

- 根 `type` 如果存在，必须是 `"object"`；
- 根层不允许 item、字符串与数字关键字；
- `id` 由 IR 保留。它在校验前就被抽取，所以 Schema 不能声明或要求它。嵌套对象里名为 `id` 的属性是普通数据，允许。

## 4. 组合

对象按有序的 Schema 来源列表校验：

1. 它的 Type；
2. Type 的父类型，由近到远；
3. 它的 Traits，按书写顺序。

类型为 `graph:service`、带 `graph:critical` 的对象：

| 顺序 | 来源                   |
| ---- | ---------------------- |
| 1    | `graph:service`        |
| 2    | `graph:node`           |
| 3    | Trait `graph:critical` |

组合规则：

- **约束取合取。** 每个来源都校验同一份记录，每个失败都报告。
- **根层允许键取并集。** 允许集合是所有来源根 `properties` 的并集。某个来源写 `additionalProperties: false` 时，只有超出并集的键才算未知。这是相对严格 `allOf` 语义的刻意偏差，保证父类型与 Trait 的属性合法。
- **required 取并集。** 任一来源要求的属性都必须存在。
- **嵌套对象保持局部。** 属性值内部，`properties`、`required`、`additionalProperties` 只作用于该对象自己的 Schema。
- **相同 issue 只报一次。** 按 `kind + path + message` 去重，保留第一个声明来源。

例如，`demo:task` 封闭根记录，`demo:audited` 增加 `reviewer`。组合后允许 `owner`、`priority`、`tags` 与 `reviewer`，而 `extra` 仍然是未知属性。

## 5. 校验语义

值是 JSON-like：字符串、有限数字、布尔、`null`、数组与对象。检查器遵循：

- 类型不匹配只报一条 issue，并不再下钻该值。
- `enum` 与 `const` 做结构化比较：对象键顺序不影响，`"1"` 与 `1` 不相等。
- 字符串长度按 Unicode 码点；`pattern` 是不锚定的 ECMA-262 搜索。
- 数值边界默认包含；`exclusive*` 不包含；`multipleOf` 允许 `1e-9` 相对容差。
- 数组先查长度与唯一性，再检查每一项。
- 只有声明 `additionalProperties: false` 的对象才查未知键；根记录使用第 4 节的并集。
- 从不应用 `default`，也从做类型转换。IR 保留文本写下的原值。
- 与值的运行时类型不匹配的关键字（例如对数字用 `minLength`）会被忽略，与 JSON Schema 一致。

缺少属性是 `required` issue，不是 `invalid` issue。

## 6. 诊断

新增三个稳定码：

| 码                    | 含义                                                 | Draft   | Strict |
| --------------------- | ---------------------------------------------------- | ------- | ------ |
| `W_PROPERTY_INVALID`  | 值违反 type、enum、const、长度、模式、数值或数组规则 | warning | error  |
| `W_PROPERTY_REQUIRED` | 缺少 required 属性                                   | warning | error  |
| `W_PROPERTY_UNKNOWN`  | 封闭 Schema 不允许该属性                             | warning | error  |

码不随严重级变化；Strict 提高同一个码的 severity，与 `W_UNKNOWN_TYPE` 一致。带违规的 Draft 文档保持 `valid` 并可渲染，因此编辑属性值时图不会消失。

诊断指向声明该对象的语句；属性级 span 仍在 Deferred。`related` 指出声明失败约束的 Schema：

```
declared by type `graph:service`
declared by trait `demo:audited`
```

消息是确定性的，且不以句号结尾：

```txt
property `memory` must be of type integer
property `note` must be of type string or null
property `runtime` must be one of: "nodejs", "deno"
property `mode` must be "strict"
missing required property `owner`
property `runtme` is not allowed; allowed properties: `runtime`
property `extra` is not allowed; the schema allows no properties
property `owner` must have at least 2 characters
property `owner` must have at most 32 characters
property `slug` must match /^[a-z-]+$/
property `memory` must be at least 0
property `replicas` must be greater than 0
property `cpu` must be at most 64
property `cpu` must be less than 64
property `ratio` must be a multiple of 0.5
property `tags` must have at least 1 item
property `tags` must have at most 3 items
property `tags` must not contain duplicate items
property `limits.cpu` must be at least 1
property `tags[1]` must be of type string
```

消息里的字符串用 JSON 引号，数组与对象用 canonical JSON。诊断顺序依次是来源顺序、属性书写顺序、`required` 顺序。

## 7. 内置 Schema

内置 graph 词汇表声明两个开放 Schema。"开放"意味着不封闭 `additionalProperties`；文档可以继续使用 `provider`、`timeout`、`limits` 等自定义属性。

`graph:node`（被 `person`、`application`、`service`、`database`、`queue`、`external` 继承）：

```json
{
  "properties": {
    "tags": {
      "type": "array",
      "items": { "type": "string" },
      "uniqueItems": true,
      "description": "Free-form labels attached to the element."
    }
  }
}
```

`graph:service`（同时继承 `graph:node`）：

```json
{
  "properties": {
    "runtime": { "type": "string" },
    "memory": { "type": "integer", "minimum": 0 },
    "replicas": { "type": "integer", "minimum": 1 }
  }
}
```

没有任何内置属性是 required。最小写法 `service "API"` 仍然合法。

## 8. Manifest

`drawdown schema` 为每个带 Schema 的 Type 与 Trait 输出**声明时的** Schema。继承不会被摊平，Agent 可以沿 `extends` 用与编译器相同的方式组合。

```json
{
  "id": "graph:service",
  "extends": "graph:node",
  "capabilities": ["connectable", "labelable", "annotation-target"],
  "shape": "rounded-rect",
  "schema": {
    "properties": {
      "runtime": { "type": "string" },
      "memory": { "type": "integer", "minimum": 0 },
      "replicas": { "type": "integer", "minimum": 1 }
    }
  }
}
```

## 9. 与其他功能的关系

- **语义操作**可以写任意 `Value`。校验发生在下一次编译；Draft 下操作仍可投影，Strict 下非法文档无法通过投影校验。
- **增量会话**对每个装配后的 Draft 校验。`cached` 路径重映射 validated diagnostics；`patched` 路径重新校验补丁后的 Draft；两者都与全量编译一致，包括诊断 span。
- **文本投影**不受影响：Schema 从不增加、删除或改写语法。
- **View、Layout、Theme、Renderer** 不读取 Schema。
- **Annotation**（`@owner(...)`）与 `name` 之类的保留字段不是属性，不由本功能校验。

## 10. 局限与下一步

Deferred：

- `$ref`、`$defs` 与组合关键字；
- 属性级源码 span；
- 应用 `default`、类型转换与 `format`；
- 跨字段约束（`if` / `then`、依赖）；
- 在文档中声明 Schema（扩展 manifest 的 Schema 已在 V1.8 加载）；
- 带参数的 Trait。

## 11. 验收不变量

| 不变量      | 目标                                         |
| ----------- | -------------------------------------------- |
| 没有 Schema | 零属性诊断；行为不变                         |
| 内置 Schema | 参考文档继续合法，渲染结果逐字节不变         |
| Draft 违规  | 文档 `valid`、warning、图仍渲染              |
| Strict 违规 | 文档 `invalid`、同一个码、error severity     |
| 组合        | 约束合取；允许键与 required 取并集           |
| 注册        | 不支持或不安全的 Schema 抛错，且什么都不注册 |
| Manifest    | 声明 Schema 存在；继承保持显式               |
| 增量 ≡ 全量 | 每条会话路径的诊断与 span 一致               |
| 确定性      | 同一输入的 issue 顺序与消息文本稳定          |
