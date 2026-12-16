const fs = require('node:fs');

// `npm run check` only parses the steps. It must not overwrite the results of a real run.
const dryRun = process.argv.includes('--dry-run');
if (!dryRun) fs.mkdirSync('reports', { recursive: true });

module.exports = {
  default: {
    paths: ['features/**/*.feature'],
    requireModule: ['tsx/cjs'],
    require: ['src/support/**/*.ts', 'src/steps/**/*.ts'],
    format: dryRun ? [] : ['progress', 'json:reports/cucumber.json'],
    formatOptions: { snippetInterface: 'async-await' },
    parallel: Number(process.env.WORKERS ?? 0),
    // No retries: a retry that passes hides a flaky test. Set RETRIES only to measure flakiness.
    retry: Number(process.env.RETRIES ?? 0),
  },
};
