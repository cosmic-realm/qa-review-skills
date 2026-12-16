#!/usr/bin/env node
// Copies the test project template into a new folder and points it at the site under test.
//
//   node scripts/scaffold.mjs <target-folder> --url https://example.com [--api-url https://api.example.com]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { url: { type: 'string' }, 'api-url': { type: 'string', default: '' } },
});
const [folder] = positionals;
if (!folder || !values.url) {
  console.error('Usage: node scaffold.mjs <target-folder> --url <site> [--api-url <api>]');
  process.exit(2);
}

const target = resolve(folder);
if (existsSync(target) && readdirSync(target).length) {
  console.error(`${target} is not empty. Choose a new folder, so that no existing work is overwritten.`);
  process.exit(1);
}

const template = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'template');
// The filter skips anything that a local run left behind in the template.
cpSync(template, target, { recursive: true, filter: (path) => !/[\\/](node_modules|reports|discovery)$/.test(path.slice(template.length)) });

// Empty folders do not survive packaging, so create them here.
for (const path of ['features/api', 'src/api/schemas']) mkdirSync(join(target, path), { recursive: true });

const settings = readFileSync(join(target, '.env.example'), 'utf8')
  .replace(/^BASE_URL=.*$/m, () => `BASE_URL=${new URL(values.url).href.replace(/\/$/, '')}`)
  .replace(/^API_BASE_URL=.*$/m, () => `API_BASE_URL=${values['api-url']}`);
writeFileSync(join(target, '.env'), settings);
console.log(`Created ${target}\nNext, in that folder: npm install, npm run browsers, npm run discover -- --url ${values.url}`);
