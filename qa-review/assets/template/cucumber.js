const fs = require('node:fs');

// `npm run check` only parses the steps. It must not overwrite the results of a real run.
const dryRun = process.argv.includes('--dry-run');
if (!dryRun) fs.mkdirSync('reports', { recursive: true });

const common = {
  paths: ['features/**/*.feature'],
  requireModule: ['tsx/cjs'],
  require: ['src/support/**/*.ts', 'src/steps/**/*.ts'],
  format: dryRun ? [] : ['progress', 'json:reports/cucumber.json', 'html:reports/cucumber.html'],
  formatOptions: { snippetInterface: 'async-await' },
  parallel: Number(process.env.WORKERS ?? 0),
  // No retries: a retry that passes hides a flaky test. Set RETRIES only to measure flakiness.
  retry: Number(process.env.RETRIES ?? 0),
};

// Add a profile for each module of a large product, such as orders: { ...common, tags: '@orders' }.
module.exports = {
  default: common,
  smoke: { ...common, tags: '@smoke' },
};
