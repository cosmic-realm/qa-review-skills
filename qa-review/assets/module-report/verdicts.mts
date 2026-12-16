// Opens a local page with a text box per module for the QA verdict. Saving writes qa-reports/verdicts.json
// and rebuilds the report. Run it with: npm run report:verdict
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { REPORTS, ROOT, esc, readVerdicts, writeVerdicts, updateModules } from './modules.mjs';
import type { ModuleState, Tone } from './types.mjs';

const CHOICES: Record<Tone, { label: string; signoff: string }> = {
  pass: { label: 'Approve for release', signoff: 'pass' },
  warn: { label: 'Conditional sign-off', signoff: 'warn' },
  fail: { label: 'Do not release', signoff: 'warn' },
};

async function readStates() {
  const browser = await chromium.launch();
  try {
    return (await updateModules(browser)).states;
  } finally {
    await browser.close();
  }
}

const rebuild = () =>
  new Promise<void>((resolve, reject) =>
    execFile(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, 'build.mts')], { cwd: ROOT }, (error, _out, stderr) => (error ? reject(new Error(stderr.trim() || error.message)) : resolve()))
  );

function form(m: ModuleState) {
  const { choice, text } = m.suggestion;
  const mine = m.signedOff && m.saved?.by ? m.saved : undefined;
  const options = Object.entries(CHOICES).map(([key, c]) => `<option value="${key}"${key === (mine?.tone ?? choice) ? ' selected' : ''}>${c.label}</option>`);
  return `<form class="section-card" data-slug="${esc(m.slug)}" data-signature="${esc(m.signature)}">
  <h2>${esc(m.name)}</h2>
  <p>${m.counts.PASS} of ${m.total} passed, ${m.counts.FAIL} failed, ${m.counts.BLOCKED} blocked.
    <strong>${m.signedOff ? 'Signed off' : 'Waiting for QA sign-off'}</strong></p>
  <p class="now"><b>In the report now:</b> ${esc(m.heading)}. ${esc(m.text)}</p>
  <p><b>Suggestion:</b> ${esc(m.suggestion.heading)}. ${esc(text)}</p>
  <label>Verdict <select name="choice" class="filter-select">${options.join('')}</select></label>
  <label>Reason <textarea name="text" rows="4" required maxlength="4000">${esc(mine?.text ?? text)}</textarea></label>
  <label>Your name <input name="by" class="search-input" required maxlength="80" value="${esc(mine?.by ?? '')}"></label>
  <button class="btn">Save and update the report</button> <span role="status"></span>
</form>`;
}

const page = (states: ModuleState[]) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>QA verdicts</title>
<link rel="stylesheet" href="/assets/report.css">
<style>main{max-width:860px;margin:0 auto;padding:24px}h1{margin-bottom:8px}form p{margin:8px 0;overflow-wrap:anywhere}.now{max-height:9em;overflow:auto}
label{display:block;margin:12px 0;font-weight:600}textarea,label input,label select{display:block;width:100%;max-width:none;margin-top:6px;padding:10px;font:inherit;font-weight:400;border:1px solid var(--border);border-radius:8px}</style></head>
<body><main><h1>QA verdicts</h1><p>Saved to qa-reports/verdicts.json. A verdict stays until the results of its module change.</p>
${[...states].sort((a, b) => Number(a.signedOff) - Number(b.signedOff)).map(form).join('\n')}</main>
<script>
const remember = { get: () => localStorage.getItem('qa-name') || '', set: (v) => localStorage.setItem('qa-name', v) };
for (const form of document.forms) {
  const note = form.querySelector('[role=status]');
  if (!form.by.value) form.by.value = remember.get();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const buttons = document.querySelectorAll('button');
    for (const b of buttons) b.disabled = true;
    note.textContent = 'Saving and rebuilding the report...';
    remember.set(form.by.value);
    try {
      const response = await fetch('/verdict', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form.dataset, choice: form.choice.value, text: form.text.value, by: form.by.value }) });
      note.textContent = await response.text();
    } catch {
      note.textContent = 'Not saved. Is "npm run report:verdict" still running?';
    }
    for (const b of buttons) b.disabled = false;
  });
}
</script></body></html>`;

async function save(body: string): Promise<[status: number, message: string]> {
  const { slug, signature, choice, text, by } = JSON.parse(body) as { slug: string; signature: string; choice: Tone; text: string; by: string };
  const state = (await readStates()).find((s) => s.slug === slug);
  const fields = [text, by].every((v) => typeof v === 'string' && v.trim() && v.length <= 4000);
  if (!state || !Object.hasOwn(CHOICES, choice) || !fields) return [400, 'Not saved. Fill in the reason and your name.'];
  if (state.signature !== signature) return [409, 'Not saved. The results changed since you opened this page. Reload it and check them.'];
  const at = new Date();
  const name = by.trim();
  const day = at.toLocaleDateString('en-GB', { dateStyle: 'medium' });
  const verdicts = readVerdicts();
  const { history = [], ...last } = verdicts[slug] ?? {};
  verdicts[slug] = {
    heading: `QA Verdict: ${CHOICES[choice].label}`,
    text: text.trim(),
    html: `${esc(text.trim()).replace(/\r?\n/g, '<br>')}<br><strong>Signed off by ${esc(name)} on ${day}</strong>`,
    badge: `Signed off by ${name}`,
    tone: choice,
    signoff: CHOICES[choice].signoff,
    signature,
    by: name,
    at: at.toISOString(),
    history: last.heading ? [...history, last] : history,
  };
  writeVerdicts(verdicts);
  await rebuild();
  return [200, 'Saved. The report is updated.'];
}

async function main() {
  let queue: Promise<unknown> = Promise.resolve(); // one save at a time, because each one rebuilds the report
  const server = http.createServer((req, res) => {
    const { port } = server.address() as AddressInfo;
    const send = (status: number, body: string | Buffer, type = 'text/plain') => res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8` }).end(body);
    // Only this page may talk to the server, and not a website that is open in the same browser
    if (req.headers.host !== `127.0.0.1:${port}`) return send(403, 'Forbidden');
    const answer = async () => {
      if (req.method === 'GET' && req.url === '/') return send(200, page(await readStates()), 'text/html');
      if (req.method === 'GET' && req.url === '/assets/report.css') return send(200, fs.readFileSync(path.join(REPORTS, 'assets/report.css')), 'text/css');
      if (req.method !== 'POST' || req.url !== '/verdict') return send(404, 'Not found');
      if (req.headers.origin !== `http://127.0.0.1:${port}`) return send(403, 'Forbidden');
      let body = '';
      for await (const chunk of req) if ((body += chunk).length > 20000) return send(413, 'Too long');
      const result = queue.then(() => save(body));
      queue = result.catch(() => {});
      send(...(await result));
    };
    answer().catch((error: Error) => send(500, `Something went wrong: ${error.message}`));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(Number(process.env.VERDICT_PORT) || 0, '127.0.0.1', resolve);
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  console.log(`QA verdicts: ${url}\nPress Ctrl+C to stop.`);
  if (process.argv.includes('--no-open')) return;
  const openers: Partial<Record<NodeJS.Platform, string[]>> = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] };
  const [command, ...args] = openers[process.platform] ?? ['xdg-open', url];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

main().catch((error) => {
  console.error(`The verdict page could not start: ${error.message}`);
  process.exitCode = 1;
});
