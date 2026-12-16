// Turns a Markdown file that someone gave you into one HTML page that is ready to share. Nothing to install.
//
//   npx -y tsx tools/md-to-html.mts <file.md>... --out <folder>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { esc, shell } from './report/html.mjs';
import { renderMarkdown } from './report/markdown.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: '.' } } });
if (!positionals.length) {
  console.error('Usage: npx -y tsx tools/md-to-html.mts <file.md>... --out <folder>');
  process.exit(1);
}
mkdirSync(values.out, { recursive: true });
for (const file of positionals) {
  const name = basename(file, extname(file));
  const text = readFileSync(file, 'utf8');
  const title = /^#\s+(.+)$/m.exec(text)?.[1]?.replace(/[*`]/g, '') ?? name;
  const target = join(values.out, `${name}.html`);
  writeFileSync(target, shell(esc(title), 'document', `<main class="wrap prose">${renderMarkdown(text, file)}</main>`));
  console.log(`Wrote ${target}`);
}
