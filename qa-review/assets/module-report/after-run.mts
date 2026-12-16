// Cucumber formatter: saves what the module pages need from a run, then updates them and the overall report.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Formatter, formatterHelpers, type IFormatterOptions } from '@cucumber/cucumber';
import type { RunResults, RunScenario } from './types.mjs';

type Attempt = ReturnType<IFormatterOptions['eventDataCollector']['getTestCaseAttempts']>[number];

const HERE = path.dirname(fileURLToPath(import.meta.url)); // import.meta.dirname is missing here, because this file is loaded with require
const ROOT = path.resolve(HERE, '../..');
const toMs = (t?: { seconds: number; nanos: number }) => (t ? t.seconds * 1000 + t.nanos / 1e6 : 0);
/** Error messages go into pages that people share. */
const clean = (text = '') =>
  text
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email hidden]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP hidden]')
    .replace(/\b\d{8,}\b/g, '[number hidden]');

function siteOfRun(): string {
  try {
    return new URL(process.env.BASE_URL ?? '').host;
  } catch {
    return '';
  }
}

function readScenario({ gherkinDocument, pickle, testCase, stepResults, worstTestStepResult }: Attempt): RunScenario {
  const steps = testCase.testSteps.map((step) => {
    const result = stepResults[step.id] as Attempt['worstTestStepResult'] | undefined;
    const text = pickle.steps.find((s) => s.id === step.pickleStepId)?.text;
    return { isHook: !step.pickleStepId, text: text ?? 'Setup or cleanup', status: String(result?.status ?? 'UNKNOWN'), message: clean(result?.message), ms: toMs(result?.duration) };
  });
  const stopped = steps.find((s) => !['PASSED', 'SKIPPED'].includes(s.status));
  return {
    name: pickle.name,
    feature: gherkinDocument.feature?.name ?? pickle.uri,
    uri: pickle.uri.replace(/\\/g, '/'),
    line: formatterHelpers.PickleParser.getPickleLocation({ gherkinDocument, pickle }).line,
    tags: pickle.tags.map((t) => t.name),
    status: String(worstTestStepResult.status),
    ms: steps.reduce((sum, s) => sum + s.ms, 0),
    error: stopped && clean(`${stopped.text}: ${stopped.message.split('\n')[0] || stopped.status.toLowerCase()}`).slice(0, 300),
    steps: steps.filter((s) => !s.isHook).map((s) => s.status),
  };
}

/** A problem here must not fail the tests. */
function updateReport(): void {
  if (process.env.CI) return;
  try {
    const { site } = JSON.parse(fs.readFileSync(path.join(ROOT, 'qa-reports/report.json'), 'utf8')) as { site: string };
    const tested = siteOfRun();
    if (tested !== site) {
      console.log(`\nThe module report is for ${site}, and this run tested ${tested || 'a site that BASE_URL does not name'}, so the report was not changed.`);
      return;
    }
    console.log('\nUpdating the module report...');
    execFileSync(process.execPath, ['--import', 'tsx', path.join(HERE, 'build.mts'), '--after-run'], { cwd: ROOT, stdio: 'inherit' });
  } catch (error) {
    console.warn(`The module report was not updated. The test results are not affected. ${(error as Error).message}`);
  }
}

export default class AfterRunFormatter extends Formatter {
  constructor(options: IFormatterOptions) {
    super(options);
    options.eventBroadcaster.on('envelope', ({ testRunFinished }) => {
      if (!testRunFinished) return;
      const attempts = this.eventDataCollector.getTestCaseAttempts().filter((a) => !a.willBeRetried);
      const results: RunResults = { finished: new Date(toMs(testRunFinished.timestamp)).toISOString(), site: siteOfRun(), scenarios: attempts.map(readScenario) };
      this.log(JSON.stringify(results, null, 2));
    });
  }

  override async finished(): Promise<void> {
    await super.finished(); // closes run-results.json, which the report reads
    updateReport();
  }
}
