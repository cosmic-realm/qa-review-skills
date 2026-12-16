// Adds the module report to a Cucumber project: one page per feature, and one overall report as HTML and PDF.
// It never overwrites a file. It prints what is left to do by hand.
//
//   npx -y tsx scripts/add-module-report.mts <project> --product "City Bikes" --url https://staging.example.com [--environment Staging] [--features "features/**/*.feature"]
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    product: { type: 'string' },
    url: { type: 'string' },
    environment: { type: 'string', default: 'Test environment' },
    features: { type: 'string', default: 'features/**/*.feature' },
  },
});
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};
if (!positionals[0] || !values.product || !values.url) stop('Usage: npx -y tsx add-module-report.mts <project> --product <name> --url <site> [--environment <name>] [--features <glob>]');

const project = resolve(positionals[0]);
const packageFile = join(project, 'package.json');
const tools = join(project, 'tools', 'module-report');
if (!existsSync(packageFile)) stop(`${project} has no package.json.`);
if (existsSync(tools)) stop(`${tools} already exists, so nothing was changed.`);
const site = new URL(values.url!).host;

const source = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'module-report');
const pageAssets = join(source, 'page-assets');
cpSync(source, tools, { recursive: true, filter: (path) => path !== pageAssets });
const assets = join(project, 'qa-reports', 'assets');
mkdirSync(assets, { recursive: true });
for (const file of readdirSync(pageAssets)) cpSync(join(pageAssets, file), join(assets, file), { force: false });

const settings = join(project, 'qa-reports', 'report.json');
if (!existsSync(settings)) {
  const content = { product: values.product, environment: values.environment, site, features: values.features, hide: {}, screenshots: {} };
  writeFileSync(settings, `${JSON.stringify(content, null, 2)}\n`);
}

const todo: string[] = [];
const text = readFileSync(packageFile, 'utf8');
const json = JSON.parse(text);
json.scripts ??= {};
const scripts = { 'report:modules': 'tsx tools/module-report/build.mts', 'report:verdict': 'tsx tools/module-report/verdicts.mts' };
for (const [name, command] of Object.entries(scripts)) {
  if (json.scripts[name] && json.scripts[name] !== command) todo.push(`package.json already has "${name}". Add this under another name: ${command}`);
  else json.scripts[name] = command;
}
writeFileSync(packageFile, `${JSON.stringify(json, null, text.match(/\n([ \t]+)"/)?.[1] ?? 2)}\n`);
const installed = { ...json.dependencies, ...json.devDependencies };
const missing = ['@cucumber/cucumber', '@playwright/test', 'tsx', 'typescript'].filter((name) => !installed[name]);
if (missing.length) todo.push(`npm install --save-dev ${missing.join(' ')}`);

// The skill's own template has a known cucumber.js. Any other configuration belongs to the team, so it is only described.
const FORMATTER = './tools/module-report/after-run.cjs:reports/run-results.json';
const config = join(project, 'cucumber.js');
const current = existsSync(config) ? readFileSync(config, 'utf8') : '';
const known = "'html:reports/cucumber.html']";
if (current.includes(known)) {
  writeFileSync(config, current.replace(known, () => `'html:reports/cucumber.html', '${FORMATTER}']`));
} else {
  todo.push(`In the Cucumber configuration, add this formatter for real runs, not for dry runs: '${FORMATTER}'`);
}

console.log(`Added the module report for ${values.product} (${site}). Runs against another site never change it.`);
if (todo.length) console.log(`Still to do by hand:\n${todo.map((t) => `- ${t}`).join('\n')}`);
console.log('Next: run the tests. The report is then in qa-reports/all-modules-report.html and .pdf');
