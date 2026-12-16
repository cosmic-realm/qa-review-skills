// Shared by the scripts that make the overall report.

export type Status = 'PASS' | 'FAIL' | 'BLOCKED';
export type Tone = 'pass' | 'warn' | 'fail';

/** One scenario in reports/run-results.json, which after-run.mts writes after every run. */
export interface RunScenario {
  name: string;
  feature: string;
  uri: string;
  line: number;
  tags: string[];
  /** Cucumber's own status, such as PASSED or SKIPPED. */
  status: string;
  ms: number;
  error?: string;
  steps: string[];
}

export interface RunResults {
  finished: string;
  site: string;
  scenarios: RunScenario[];
}

/** A result that is ready to go into a module page. */
export interface PageResult {
  key: string;
  name: string;
  category: string;
  status: Status;
  error?: string;
  ms: number;
  passedSteps: number;
  totalSteps: number;
}

export interface PlannedScenario {
  name: string;
  line: number;
  key: string;
}

/** The verdict of one module, as saved in qa-reports/verdicts.json. */
export interface Verdict {
  heading: string;
  html: string;
  badge: string;
  tone: string;
  signoff: string;
  /** The results that the verdict was given for. */
  signature: string;
  text?: string;
  by?: string;
  at?: string;
  history?: Omit<Verdict, 'history'>[];
}

export interface Suggestion {
  choice: Tone;
  heading: string;
  text: string;
}

export interface PageState {
  counts: Record<Status, number>;
  total: number;
  signature: string;
  suggestion: Suggestion;
  signedOff: boolean;
  heading: string;
  text: string;
}

export interface ModuleState extends PageState {
  slug: string;
  name: string;
  saved?: Verdict;
}

export interface Shot {
  file: string;
  src: string;
  /** Private areas to paint over, as [left, top, right, bottom]. */
  cover: number[][];
}

export interface ModuleSource {
  slug: string;
  name: string;
  html: string;
  shots: Shot[];
}

export interface Defect {
  id: string;
  title: string;
  severity: string;
}

export type Counter = 'total' | 'passed' | 'failed';
export type Totals = Record<Counter, number> & { other: Record<string, number> };

/** One module page, read for the overall report. */
export interface ReportModule {
  slug: string;
  name: string;
  charts: string;
  results: Totals;
  defects: Defect[];
  typed: Partial<Record<Counter, number>>;
  tone: string;
  verdict: string;
  shots: number;
  html: string;
}
