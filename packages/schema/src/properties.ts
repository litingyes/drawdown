import { isValue, type Value, type ValueObject } from "@drawdown/core";

type SchemaType =
  | "array"
  | "boolean"
  | "integer"
  | "null"
  | "number"
  | "object"
  | "string";

/**
 * The JSON Schema 2020-12 subset a vocabulary may declare for the property
 * record of a Type or Trait. `default` and `examples` are annotations; the
 * compiler never injects or rewrites values.
 */
export interface PropertySchema {
  readonly type?: SchemaType | readonly SchemaType[];
  readonly enum?: readonly Value[];
  readonly const?: Value;
  readonly properties?: Readonly<Record<string, PropertySchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly items?: PropertySchema;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly uniqueItems?: boolean;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
  readonly multipleOf?: number;
  readonly title?: string;
  readonly description?: string;
  readonly default?: Value;
  readonly examples?: readonly Value[];
}

export interface PropertySchemaSource {
  readonly kind: "type" | "trait";
  readonly id: string;
  readonly schema: PropertySchema;
}

export interface PropertyIssue {
  readonly kind: "invalid" | "required" | "unknown";
  readonly path: string;
  readonly message: string;
  readonly source: { readonly kind: "type" | "trait"; readonly id: string };
}

interface SchemaOwner {
  readonly kind: "type" | "trait";
  readonly id: string;
}

type Report = (issue: PropertyIssue) => void;

const SCHEMA_TYPES = new Set<string>([
  "array",
  "boolean",
  "integer",
  "null",
  "number",
  "object",
  "string",
]);

const SCHEMA_KEYS = new Set<string>([
  "type",
  "enum",
  "const",
  "properties",
  "required",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minLength",
  "maxLength",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "title",
  "description",
  "default",
  "examples",
]);

const ROOT_FORBIDDEN = new Set<string>([
  "items",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minLength",
  "maxLength",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
]);

const MAX_DEPTH = 32;

function fail(owner: SchemaOwner, message: string) {
  throw new Error(
    `invalid property schema of ${owner.kind} \`${owner.id}\`: ${message}`,
  );
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function isValueObject(value: Value): value is ValueObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function describeKeyword(keyword: string) {
  return `\`${keyword}\``;
}

/**
 * Validate a schema at vocabulary registration time. Unsupported keywords are
 * rejected instead of being silently ignored.
 */
export function assertPropertySchema(
  schema: PropertySchema,
  owner: SchemaOwner,
  options: { readonly root?: boolean } = {},
) {
  assertSchema(schema, owner, options.root ?? false, 0);
}

/**
 * Check one property record against the ordered type-chain and Trait
 * schemas. Constraints compose conjunctively; the allowed root keys are the
 * union of every schema's `properties`.
 */
export function propertyIssues(
  properties: Readonly<Record<string, Value>>,
  sources: readonly PropertySchemaSource[],
) {
  const issues: PropertyIssue[] = [];

  if (sources.length === 0) return issues;

  const seen = new Set<string>();

  const reported: Report = (issue) => {
    const key = `${issue.kind}\u0000${issue.path}\u0000${issue.message}`;

    if (seen.has(key)) return;

    seen.add(key);

    issues.push(issue);
  };

  const allowed = new Set<string>();

  for (const source of sources) {
    for (const name of Object.keys(source.schema.properties ?? {})) {
      allowed.add(name);
    }
  }

  for (const source of sources) {
    checkValue(source.schema, properties, "", source, reported, true);
  }

  const closed = sources.find(
    (source) => source.schema.additionalProperties === false,
  );

  if (closed !== undefined) {
    for (const name of Object.keys(properties)) {
      if (allowed.has(name)) continue;

      reported(unknownIssue(name, [...allowed], closed));
    }
  }

  return issues;
}

function assertSchema(
  input: unknown,
  owner: SchemaOwner,
  root: boolean,
  depth: number,
) {
  if (depth > MAX_DEPTH) fail(owner, "schema nesting exceeds 32 levels");

  if (!isRecord(input)) {
    fail(owner, "schema must be an object");

    return;
  }

  for (const key of Object.keys(input)) {
    if (!SCHEMA_KEYS.has(key)) {
      fail(owner, `unsupported keyword ${describeKeyword(key)}`);
    }
  }

  if (root) {
    for (const key of Object.keys(input)) {
      if (ROOT_FORBIDDEN.has(key)) {
        fail(owner, `${describeKeyword(key)} cannot be used at the root`);
      }
    }
  }

  const type = input["type"];

  if (type !== undefined) {
    const types = Array.isArray(type) ? type : [type];

    if (types.length === 0) fail(owner, "`type` must not be empty");

    const seen = new Set<string>();

    for (const entry of types) {
      if (typeof entry !== "string" || !SCHEMA_TYPES.has(entry)) {
        fail(owner, `unknown property type \`${String(entry)}\``);
      }

      if (seen.has(entry)) fail(owner, `duplicate property type \`${entry}\``);

      seen.add(entry);
    }

    if (root && (types.length !== 1 || types[0] !== "object")) {
      fail(owner, "the root property schema must be an object schema");
    }
  }

  const enumValues = input["enum"];

  if (enumValues !== undefined) {
    if (!Array.isArray(enumValues) || enumValues.length === 0) {
      fail(owner, "`enum` must be a non-empty array");

      return;
    }

    for (const value of enumValues) {
      if (!isValue(value)) fail(owner, "`enum` values must be JSON-like");
    }
  }

  if (Object.hasOwn(input, "const") && !isValue(input["const"])) {
    fail(owner, "`const` must be a JSON-like value");
  }

  const schemaProperties = input["properties"];

  if (schemaProperties !== undefined) {
    if (!isRecord(schemaProperties)) {
      fail(owner, "`properties` must be an object");

      return;
    }

    for (const [name, child] of Object.entries(schemaProperties)) {
      if (name.length === 0) fail(owner, "property names must not be empty");

      if (root && name === "id") {
        fail(owner, "the reserved property `id` cannot be declared");
      }

      assertSchema(child, owner, false, depth + 1);
    }
  }

  const required = input["required"];

  if (required !== undefined) {
    if (!Array.isArray(required)) {
      fail(owner, "`required` must be an array");

      return;
    }

    const seen = new Set<string>();

    for (const name of required) {
      if (typeof name !== "string" || name.length === 0) {
        fail(owner, "`required` entries must be non-empty strings");
      }

      if (root && name === "id") {
        fail(owner, "the reserved property `id` cannot be required");
      }

      if (seen.has(name)) {
        fail(owner, `duplicate required property \`${name}\``);
      }

      seen.add(name);
    }
  }

  if (
    Object.hasOwn(input, "additionalProperties") &&
    typeof input["additionalProperties"] !== "boolean"
  ) {
    fail(owner, "`additionalProperties` must be a boolean");
  }

  if (input["items"] !== undefined) {
    assertSchema(input["items"], owner, false, depth + 1);
  }

  const minItems = readNumber(input, "minItems", owner);
  const maxItems = readNumber(input, "maxItems", owner);
  const minLength = readNumber(input, "minLength", owner);
  const maxLength = readNumber(input, "maxLength", owner);
  const minimum = readNumber(input, "minimum", owner);
  const maximum = readNumber(input, "maximum", owner);
  const exclusiveMinimum = readNumber(input, "exclusiveMinimum", owner);
  const exclusiveMaximum = readNumber(input, "exclusiveMaximum", owner);

  assertCount(minItems, "minItems", owner);

  assertCount(maxItems, "maxItems", owner);

  assertCount(minLength, "minLength", owner);

  assertCount(maxLength, "maxLength", owner);

  if (minItems !== undefined && maxItems !== undefined && minItems > maxItems) {
    fail(owner, "`minItems` must not exceed `maxItems`");
  }

  if (
    minLength !== undefined &&
    maxLength !== undefined &&
    minLength > maxLength
  ) {
    fail(owner, "`minLength` must not exceed `maxLength`");
  }

  if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
    fail(owner, "`minimum` must not exceed `maximum`");
  }

  if (
    exclusiveMinimum !== undefined &&
    exclusiveMaximum !== undefined &&
    exclusiveMinimum > exclusiveMaximum
  ) {
    fail(owner, "`exclusiveMinimum` must not exceed `exclusiveMaximum`");
  }

  const themeKeys = ["title", "description"];

  for (const key of themeKeys) {
    if (input[key] !== undefined && typeof input[key] !== "string") {
      fail(owner, `${describeKeyword(key)} must be a string`);
    }
  }

  const pattern = input["pattern"];

  if (pattern !== undefined) {
    if (typeof pattern !== "string") {
      fail(owner, "`pattern` must be a string");

      return;
    }

    try {
      RegExp(pattern);
    } catch {
      fail(owner, "`pattern` must be a valid regular expression");
    }
  }

  if (Object.hasOwn(input, "default") && !isValue(input["default"])) {
    fail(owner, "`default` must be a JSON-like value");
  }

  const examples = input["examples"];

  if (examples !== undefined) {
    if (!Array.isArray(examples)) {
      fail(owner, "`examples` must be an array");

      return;
    }

    for (const value of examples) {
      if (!isValue(value)) fail(owner, "`examples` values must be JSON-like");
    }
  }

  const multipleOf = readNumber(input, "multipleOf", owner);

  if (multipleOf !== undefined && multipleOf <= 0) {
    fail(owner, "`multipleOf` must be greater than 0");
  }
}

function readNumber(
  input: Record<string, unknown>,
  keyword: string,
  owner: SchemaOwner,
) {
  const value = input[keyword];

  if (value === undefined) return undefined;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(owner, `${describeKeyword(keyword)} must be a finite number`);

    return undefined;
  }

  return value;
}

function assertCount(
  value: number | undefined,
  keyword: string,
  owner: SchemaOwner,
) {
  if (value === undefined) return;

  if (!Number.isInteger(value) || value < 0) {
    fail(owner, `${describeKeyword(keyword)} must be a non-negative integer`);
  }
}

function checkValue(
  schema: PropertySchema,
  value: Value,
  path: string,
  source: PropertySchemaSource,
  reported: Report,
  root: boolean,
) {
  const types =
    schema.type === undefined
      ? undefined
      : Array.isArray(schema.type)
        ? schema.type
        : [schema.type];

  if (types !== undefined && !types.some((type) => matchesType(type, value))) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be of type ${types.join(" or ")}`,
      ),
    );

    return;
  }

  const enumValues = schema.enum;

  if (
    enumValues !== undefined &&
    !enumValues.some((entry) => canonical(entry) === canonical(value))
  ) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be one of: ${literalList(enumValues)}`,
      ),
    );
  }

  if (
    Object.hasOwn(schema, "const") &&
    schema.const !== undefined &&
    canonical(schema.const) !== canonical(value)
  ) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be ${literal(schema.const)}`,
      ),
    );
  }

  if (typeof value === "string")
    checkString(schema, value, path, source, reported);

  if (typeof value === "number") {
    checkNumber(schema, value, path, source, reported);
  }

  if (Array.isArray(value)) {
    checkArray(schema, value, path, source, reported);
  }

  if (isValueObject(value)) {
    checkObject(schema, value, path, source, reported, root);
  }
}

function checkString(
  schema: PropertySchema,
  value: string,
  path: string,
  source: PropertySchemaSource,
  reported: Report,
) {
  const length = Array.from(value).length;

  if (schema.minLength !== undefined && length < schema.minLength) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must have at least ${count(schema.minLength, "character")}`,
      ),
    );
  }

  if (schema.maxLength !== undefined && length > schema.maxLength) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must have at most ${count(schema.maxLength, "character")}`,
      ),
    );
  }

  if (schema.pattern !== undefined && !RegExp(schema.pattern).test(value)) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must match /${schema.pattern}/`,
      ),
    );
  }
}

function checkNumber(
  schema: PropertySchema,
  value: number,
  path: string,
  source: PropertySchemaSource,
  reported: Report,
) {
  if (schema.minimum !== undefined && value < schema.minimum) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be at least ${schema.minimum}`,
      ),
    );
  }

  if (schema.maximum !== undefined && value > schema.maximum) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be at most ${schema.maximum}`,
      ),
    );
  }

  if (
    schema.exclusiveMinimum !== undefined &&
    value <= schema.exclusiveMinimum
  ) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be greater than ${schema.exclusiveMinimum}`,
      ),
    );
  }

  if (
    schema.exclusiveMaximum !== undefined &&
    value >= schema.exclusiveMaximum
  ) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must be less than ${schema.exclusiveMaximum}`,
      ),
    );
  }

  if (schema.multipleOf !== undefined) {
    const ratio = value / schema.multipleOf;

    if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
      reported(
        invalidIssue(
          source,
          path,
          `${subject(path)} must be a multiple of ${schema.multipleOf}`,
        ),
      );
    }
  }
}

function checkArray(
  schema: PropertySchema,
  value: readonly Value[],
  path: string,
  source: PropertySchemaSource,
  reported: Report,
) {
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must have at least ${count(schema.minItems, "item")}`,
      ),
    );
  }

  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    reported(
      invalidIssue(
        source,
        path,
        `${subject(path)} must have at most ${count(schema.maxItems, "item")}`,
      ),
    );
  }

  if (schema.uniqueItems === true) {
    const seen = new Set<string>();
    let duplicate = false;

    for (const entry of value) {
      const key = canonical(entry);

      if (seen.has(key)) {
        duplicate = true;

        break;
      }

      seen.add(key);
    }

    if (duplicate) {
      reported(
        invalidIssue(
          source,
          path,
          `${subject(path)} must not contain duplicate items`,
        ),
      );
    }
  }

  const items = schema.items;

  if (items !== undefined) {
    value.forEach((entry, index) => {
      checkValue(items, entry, `${path}[${index}]`, source, reported, false);
    });
  }
}

function checkObject(
  schema: PropertySchema,
  value: Readonly<Record<string, Value>>,
  path: string,
  source: PropertySchemaSource,
  reported: Report,
  root: boolean,
) {
  for (const [name, child] of Object.entries(value)) {
    const childPath = path.length === 0 ? name : `${path}.${name}`;
    const childSchema = schema.properties?.[name];

    if (childSchema !== undefined) {
      checkValue(childSchema, child, childPath, source, reported, false);

      continue;
    }

    if (!root && schema.additionalProperties === false) {
      reported(
        unknownIssue(childPath, Object.keys(schema.properties ?? {}), source),
      );
    }
  }

  for (const name of schema.required ?? []) {
    if (Object.hasOwn(value, name)) continue;

    const childPath = path.length === 0 ? name : `${path}.${name}`;

    reported({
      kind: "required",
      message: `missing required property \`${childPath}\``,
      path: childPath,
      source: ownerOf(source),
    });
  }
}

function matchesType(type: string, value: Value) {
  switch (type) {
    case "array":
      return Array.isArray(value);
    case "boolean":
      return typeof value === "boolean";
    case "integer":
      return typeof value === "number" && Number.isInteger(value);
    case "null":
      return value === null;
    case "number":
      return typeof value === "number";
    case "object":
      return (
        value !== null && typeof value === "object" && !Array.isArray(value)
      );
    case "string":
      return typeof value === "string";
    default:
      return false;
  }
}

function ownerOf(source: PropertySchemaSource) {
  return { kind: source.kind, id: source.id };
}

function invalidIssue(
  source: PropertySchemaSource,
  path: string,
  message: string,
) {
  return {
    kind: "invalid",
    message,
    path,
    source: ownerOf(source),
  } satisfies PropertyIssue;
}

function unknownIssue(
  path: string,
  allowed: readonly string[],
  source: PropertySchemaSource,
) {
  const message =
    allowed.length === 0
      ? `property \`${path}\` is not allowed; the schema allows no properties`
      : `property \`${path}\` is not allowed; allowed properties: ${allowed
          .map((name) => `\`${name}\``)
          .join(", ")}`;

  return {
    kind: "unknown",
    message,
    path,
    source: ownerOf(source),
  } satisfies PropertyIssue;
}

function subject(path: string) {
  return path.length === 0 ? "the property record" : `property \`${path}\``;
}

function count(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

function literal(value: Value) {
  return typeof value === "string" ? JSON.stringify(value) : canonical(value);
}

function literalList(values: readonly Value[]) {
  return values.map(literal).join(", ");
}

const canonical: (value: Value) => string = (value) => {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(",")}]`;
  }

  if (isValueObject(value)) {
    const keys = Object.keys(value).toSorted();

    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key]!)}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
};
