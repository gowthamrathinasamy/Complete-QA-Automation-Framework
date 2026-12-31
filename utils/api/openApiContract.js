const Ajv = require("ajv");
const addFormats = require("ajv-formats");

// OpenAPI 3.0 writes "exclusiveMinimum: true" beside "minimum"; JSON Schema expects one number.
function toJsonSchema(node) {
  if (Array.isArray(node)) {
    return node.map(toJsonSchema);
  }
  if (!node || typeof node !== "object") {
    return node;
  }
  const schema = Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, toJsonSchema(value)]),
  );
  for (const [exclusive, limit] of [
    ["exclusiveMinimum", "minimum"],
    ["exclusiveMaximum", "maximum"],
  ]) {
    if (schema[exclusive] === true) {
      schema[exclusive] = schema[limit];
      delete schema[limit];
    } else if (schema[exclusive] === false) {
      delete schema[exclusive];
    }
  }
  return schema;
}

class OpenApiContract {
  constructor(spec) {
    this.spec = spec;
    this.components = toJsonSchema(spec.components);
    // strict is off because OpenAPI keywords such as "example" are not JSON Schema keywords.
    this.ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
  }

  // Throws unless the status is documented for the operation and the body matches its schema.
  // The operation is written as in the document, for example "GET /api/products/{id}".
  async check(response, operation) {
    const [method, path] = operation.split(" ");
    const definition = this.spec.paths[path]?.[method.toLowerCase()];
    if (!definition) {
      throw new Error(`"${operation}" is not in the OpenAPI document.`);
    }

    const status = response.status();
    const documented = definition.responses[status];
    if (!documented) {
      throw new Error(
        `${operation} returned ${status}, but only ${Object.keys(definition.responses).join(", ")} are documented.`,
      );
    }

    const schema = documented.content?.["application/json"]?.schema;
    if (!schema) {
      const body = await response.text();
      if (body !== "") {
        throw new Error(`${operation} returned a body with ${status}, but none is documented.`);
      }
      return;
    }

    const validate = this.ajv.compile({ ...toJsonSchema(schema), components: this.components });
    if (!validate(await response.json())) {
      throw new Error(
        `${operation} ${status} does not match its schema: ${this.ajv.errorsText(validate.errors, { dataVar: "body" })}`,
      );
    }
  }
}

module.exports = { OpenApiContract };
