import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats.default(ajv);

/** Checks data against src/api/schemas/<name>.json. Returns the problems found, or an empty list. */
export function schemaErrors(name: string, data: unknown): string[] {
  const validate =
    ajv.getSchema(name) ??
    ajv.compile({ ...JSON.parse(readFileSync(join(__dirname, 'schemas', `${name}.json`), 'utf8')), $id: name });
  if (validate(data)) return [];
  return (validate.errors ?? []).map((e) => `${e.instancePath || '(root)'} ${e.message ?? 'is invalid'}`);
}
