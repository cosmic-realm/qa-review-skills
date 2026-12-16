#!/usr/bin/env node
// Installs the qa-review skill for Claude Code, Codex, Gemini CLI and Antigravity. Run it again to update.
//
//   node install.mjs                      for you, in every project
//   node install.mjs --project <folder>   for one project, so that a team can commit it
//   node install.mjs --only claude        or: --only agents (Codex, Gemini CLI and Antigravity)
//   node install.mjs --uninstall
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const NAME = 'qa-review';
const PLACES = { claude: ['.claude', 'Claude Code'], agents: ['.agents', 'Codex, Gemini CLI and Antigravity'] };
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

let values;
try {
  ({ values } = parseArgs({ options: { project: { type: 'string' }, only: { type: 'string' }, uninstall: { type: 'boolean', default: false } } }));
} catch (error) {
  stop(error.message);
}
if (values.only && !PLACES[values.only]) stop(`--only must be one of: ${Object.keys(PLACES).join(', ')}`);
if (values.project && !existsSync(values.project)) stop(`${values.project} does not exist.`);

const source = join(dirname(fileURLToPath(import.meta.url)), NAME);
const root = values.project ? resolve(values.project) : homedir();
const isOurs = (folder) => existsSync(join(folder, 'SKILL.md')) && /^name:\s*qa-review\s*$/m.test(readFileSync(join(folder, 'SKILL.md'), 'utf8'));
// Tests of the skill itself, and files that only exist after someone ran something in it.
const SKIP = new Set(['evals', 'node_modules', '.env', 'reports']);

for (const [key, [folder, tools]] of Object.entries(PLACES)) {
  if (values.only && values.only !== key) continue;
  const target = join(root, folder, 'skills', NAME);
  const exists = existsSync(target);
  if (exists && !isOurs(target)) stop(`${target} holds something else, so it was left alone. Move it away and run this again.`);
  if (values.uninstall) {
    if (exists) rmSync(target, { recursive: true });
    console.log(`${exists ? 'Removed from' : 'Was not installed in'} ${target}`);
    continue;
  }
  // Copy first and swap at the end, so that a failed copy never leaves half a skill behind.
  const fresh = `${target}.new`;
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, fresh, { recursive: true, filter: (path) => path === source || !SKIP.has(basename(path)) });
  if (exists) rmSync(target, { recursive: true });
  renameSync(fresh, target);
  console.log(`${exists ? 'Updated' : 'Installed'} for ${tools}: ${target}`);
}
if (!values.uninstall) console.log('Start a new session in your tool, then ask for a QA review.');
