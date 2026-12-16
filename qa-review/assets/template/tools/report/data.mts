// Reads and checks everything that the report shows. Totals are counted here, never typed by hand.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type Verdict = 'pass' | 'pass-with-issues' | 'fail' | 'blocked';
export type Outcome = 'passed' | 'failed' | 'not run';

export interface Finding {
  id: string; title: string; severity: Severity; location: string; expected: string; actual: string;
  evidence: string; recommendation: string; area?: string; impact?: string; steps?: string[]; scenario?: string | string[]; screenshot?: string;
}
export interface TestCase { id: string; title: string; steps: string[]; expected: string; covers?: string; precondition?: string; data?: string }
export interface Criterion { criterion: string; target?: string; actual?: string; met?: boolean }
export interface Risk { risk: string; likelihood: Level; impact: Level; mitigation?: string; owner?: string }
export interface Action { action: string; owner?: string; due?: string }
type Level = 'low' | 'medium' | 'high';
export interface Review {
  title: string; target: string; summary: string; date?: string;
  verdict: { status: Verdict; reason: string; label?: string };
  environment?: Record<string, string>;
  scope?: { reviewed?: string[]; notReviewed?: string[] };
  entryCriteria?: string[];
  /** What had to be true before release, as agreed before testing. */
  exitCriteria?: Criterion[];
  risks?: Risk[];
  deviations?: string[];
  preparedBy?: string;
  signOff?: { role: string; name?: string; decision?: string; date?: string }[];
  openQuestions?: string[];
  findings?: Finding[];
  coverage?: { item: string; status: string; by?: string[]; gap?: string }[];
  testCases?: TestCase[];
  testIssues?: { scenario: string; reason: string }[];
  files?: { path: string; about: string }[];
  nextSteps?: (string | Action)[];
}
export interface CucumberStep {
  keyword?: string; name?: string; hidden?: boolean;
  result: { status: string; duration?: number; error_message?: string };
  embeddings?: { data: string; mime_type: string }[];
}
export interface CucumberFeature { name: string; elements: { type?: string; name: string; tags?: { name: string }[]; steps: CucumberStep[] }[] }
export interface ApiCall { by: 'page' | 'test'; method: string; url: string; status: number; durationMs: number }
export interface Endpoint { method: string; url: string; statuses: number[]; slowestMs: number; seenOn: string[] }
export interface Scenario {
  feature: string; name: string; /** The name, with a number when examples of an outline share it. */ title: string; calls: ApiCall[]; tags: string[]; status: Outcome; durationMs: number;
  steps: { text: string; status: string }[]; error: string; attachments: { type: string; data: string }[];
}
export interface Discovery { apis: (Endpoint & { firstParty: boolean })[] }

export interface Report {
  review: Review; findings: Finding[]; scenarios: Scenario[]; endpoints: Endpoint[]; date: string;
  totals: { passed: number; failed: number; notRun: number; durationMs: number; severity: Record<Severity, number> };
  /** Turns a path from findings.json, which is relative to that file, into a full path. */
  pathOf: (path: string) => string;
}

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low', 'info'];
export const DECISIONS: Record<Verdict, string> = { pass: 'Ready to release', 'pass-with-issues': 'Release with conditions', fail: 'Do not release', blocked: 'Not enough tested to decide' };
const LEVELS = ['low', 'medium', 'high'];
const COVERAGE = ['covered', 'partial', 'not-covered'];
const CALLS_TYPE = 'application/vnd.qa.api-calls+json';

/** One finding can explain several failing scenarios. */
export const scenariosOf = (f: Finding): string[] => (f.scenario === undefined ? [] : [f.scenario].flat());

function readJson<T>(path: string): T | undefined {
  if (!existsSync(path)) return undefined;
  const text = readFileSync(path, 'utf8').replace(/^﻿/, '');
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    console.error(`${path} is not valid JSON: ${(error as Error).message}`);
    process.exit(1);
  }
}

export function load(paths: { findings: string; results: string; discovery: string }): Report {
  const review = readJson<Review>(paths.findings);
  if (!review) {
    console.error(`${paths.findings} not found. It holds the decision and the findings; see references/report.md in the qa-review skill.`);
    process.exit(1);
  }
  const pathOf = (path: string): string => resolve(dirname(paths.findings), path);
  const scenarios = readScenarios(readJson<CucumberFeature[]>(paths.results) ?? []);
  const findings = [...(review.findings ?? [])].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
  const status = (wanted: Outcome): number => scenarios.filter((s) => s.status === wanted).length;
  const report: Report = {
    review, findings, scenarios, pathOf,
    endpoints: listEndpoints(scenarios, readJson<Discovery>(paths.discovery)),
    date: review.date ?? new Date().toISOString().slice(0, 10),
    totals: {
      passed: status('passed'), failed: status('failed'), notRun: status('not run'),
      durationMs: scenarios.reduce((sum, s) => sum + s.durationMs, 0),
      severity: Object.fromEntries(SEVERITIES.map((s) => [s, findings.filter((f) => f.severity === s).length])) as Record<Severity, number>,
    },
  };
  validate(report, paths);
  return report;
}

function readScenarios(features: CucumberFeature[]): Scenario[] {
  const found = features.flatMap((feature) =>
    feature.elements
      .filter((e) => e.type !== 'background')
      .map((e) => {
        const statuses = e.steps.map((s) => s.result.status);
        const attachments = e.steps.flatMap((s) => s.embeddings ?? []).map((a) => ({
          type: a.mime_type,
          data: a.mime_type.startsWith('image/') ? a.data : Buffer.from(a.data, 'base64').toString('utf8'),
        }));
        return {
          feature: feature.name,
          name: e.name,
          title: e.name,
          calls: attachments.filter((a) => a.type === CALLS_TYPE).flatMap((a) => JSON.parse(a.data) as ApiCall[]),
          tags: (e.tags ?? []).map((t) => t.name),
          status: (statuses.includes('failed') ? 'failed' : statuses.every((s) => s === 'passed') ? 'passed' : 'not run') as Outcome,
          durationMs: e.steps.reduce((sum, s) => sum + (s.result.duration ?? 0), 0) / 1e6,
          steps: e.steps
            .filter((s) => !s.hidden || s.result.status === 'failed')
            .map((s) => ({ text: `${s.keyword ?? ''}${s.name ?? ''}`.trim(), status: s.result.status })),
          error: clean(e.steps.find((s) => s.result.error_message)?.result.error_message ?? ''),
          attachments: attachments.filter((a) => a.type !== CALLS_TYPE),
        };
      }),
  );
  const sameName = (s: Scenario) => found.filter((x) => x.name === s.name && x.feature === s.feature);
  return found.map((s) => (sameName(s).length > 1 ? { ...s, title: `${s.name} (example ${sameName(s).indexOf(s) + 1})` } : s));
}

/** Endpoints from discovery, plus those that the tests reached by using the product. */
function listEndpoints(scenarios: Scenario[], discovery?: Discovery): Endpoint[] {
  const list = new Map<string, Endpoint>();
  for (const a of discovery?.apis ?? []) if (a.firstParty) list.set(`${a.method} ${a.url}`, { ...a, statuses: [...a.statuses], seenOn: [...a.seenOn] });
  const calls = scenarios.flatMap((s) => s.calls);
  for (const call of calls) {
    const url = call.url.replace(/\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{16,})(?=\/|$)/gi, '/{id}');
    const key = `${call.method} ${url}`;
    const entry = list.get(key) ?? { method: call.method, url, statuses: [], slowestMs: 0, seenOn: [] };
    entry.statuses = [...new Set([...entry.statuses, call.status])];
    entry.slowestMs = Math.max(entry.slowestMs, call.durationMs);
    entry.seenOn = [...new Set([...entry.seenOn, call.by === 'page' ? 'pages, during tests' : 'API tests'])];
    list.set(key, entry);
  }
  // A test may probe an address that does not exist. That is not an endpoint of the product.
  return [...list.values()].filter((e) => e.seenOn.some((s) => s !== 'API tests') || e.statuses.some((s) => s < 400));
}

/** Drops terminal colours, stack frames inside node_modules, and the folders of this computer, because clients read this. */
function clean(text: string): string {
  return text
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((line) => !/node_modules|node:internal/.test(line))
    .join('\n')
    .replace(/(?:file:\/\/\/?)?(?:[A-Za-z]:)?[\\/][^\n()]*?[\\/]((?:src|features)[\\/])/g, '$1')
    .trim();
}

function validate({ review, findings, scenarios, totals, pathOf }: Report, paths: { findings: string }): void {
  const coverage = review.coverage ?? [];
  const problems: string[] = [];
  const need = (ok: unknown, message: string): void => {
    if (!ok) problems.push(message);
  };
  need(review.title, 'title is missing');
  need(review.target, 'target is missing (the URL or the name of what was reviewed)');
  need(review.summary, 'summary is missing');
  need(DECISIONS[review.verdict?.status], `verdict.status must be one of: ${Object.keys(DECISIONS).join(', ')}`);
  need(review.verdict?.reason, 'verdict.reason is missing');
  const ids = new Set<string>();
  findings.forEach((f, i) => {
    const name = f.id ?? `findings[${i}]`;
    need(f.id && !ids.has(f.id), `${name}: id is missing or used twice`);
    ids.add(f.id);
    need(SEVERITIES.includes(f.severity), `${name}: severity must be one of: ${SEVERITIES.join(', ')}`);
    for (const key of ['title', 'location', 'actual', 'expected', 'evidence', 'recommendation'] as const) need(f[key], `${name}: ${key} is missing`);
    for (const wanted of scenariosOf(f)) need(scenarios.some((s) => s.name === wanted), `${name}: no scenario in the results is called "${wanted}"`);
    if (f.screenshot) need(existsSync(pathOf(f.screenshot)), `${name}: screenshot ${f.screenshot} does not exist`);
  });
  coverage.forEach((c, i) => {
    need(c.item && COVERAGE.includes(c.status), `coverage[${i}]: needs an item, and a status that is one of: ${COVERAGE.join(', ')}`);
  });
  (review.testCases ?? []).forEach((c, i) => {
    need(c.id && c.title && c.steps?.length && c.expected, `testCases[${i}]: needs an id, a title, steps and an expected result`);
  });
  for (const f of review.files ?? []) need(existsSync(pathOf(f.path)), `files: ${f.path} does not exist`);
  (review.risks ?? []).forEach((r, i) => need(r.risk && LEVELS.includes(r.likelihood) && LEVELS.includes(r.impact), `risks[${i}]: needs a risk, and a likelihood and impact that are one of: ${LEVELS.join(', ')}`));
  (review.exitCriteria ?? []).forEach((c, i) => need(c.criterion, `exitCriteria[${i}]: needs a criterion, and ideally target, actual and met`));
  need(review.verdict?.status !== 'pass' || !review.exitCriteria?.some((c) => c.met === false), 'verdict is "pass", but an exit criterion is not met');
  const serious = totals.severity.critical + totals.severity.high;
  need(
    review.verdict?.status !== 'pass' || (!serious && !totals.failed),
    `verdict is "pass", but there are ${serious} critical or high findings and ${totals.failed} failed scenarios`,
  );
  // A failure that no finding explains is either an unreported bug or a broken test. Both need a decision.
  for (const s of scenarios.filter((x) => x.status === 'failed')) {
    need(
      findings.some((f) => scenariosOf(f).includes(s.name)) || (review.testIssues ?? []).some((t) => t.scenario === s.name),
      `failed scenario "${s.name}" is not explained: set "scenario" on its finding, or list it in testIssues`,
    );
  }
  if (problems.length) {
    console.error(`The report was not built. Fix these in ${paths.findings}:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
}
