// Small building blocks for the report's HTML.
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const asset = (name: string, encoding: BufferEncoding = 'utf8'): string => readFileSync(new URL(name, import.meta.url)).toString(encoding);

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
export const label = (text: string): string => text.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const seconds = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

const LINE = 'fill="none" stroke="currentColor" stroke-width="2.6"';
const ICONS: Record<string, string> = {
  critical: '<path d="M8 .8 15.2 8 8 15.2.8 8z"/>',
  high: '<path d="M8 1.6 15.4 14.4H.6z"/>',
  medium: '<path d="M2 2h12v12H2z"/>',
  low: '<circle cx="8" cy="8" r="6.2"/>',
  info: `<circle cx="8" cy="8" r="5.2" ${LINE}/>`,
  passed: `<path d="m2 8.6 4 4L14 4" ${LINE}/>`,
  failed: `<path d="m3 3 10 10M13 3 3 13" ${LINE}/>`,
  'not run': `<path d="M2.5 8h11" ${LINE}/>`,
  partial: `<circle cx="8" cy="8" r="6" ${LINE}/><path d="M8 2a6 6 0 0 1 0 12z"/>`,
};
const SAME: Record<string, string> = { covered: 'passed', met: 'passed', 'not-covered': 'failed', 'not met': 'failed', skipped: 'not run', undefined: 'not run', pending: 'not run', ambiguous: 'not run', 'not checked': 'not run' };
const keyOf = (kind: string): string => SAME[kind] ?? (ICONS[kind] ? kind : 'info');
export const icon = (kind: string): string => `<svg class="i i-${keyOf(kind).replace(' ', '-')}" viewBox="0 0 16 16" aria-hidden="true">${ICONS[keyOf(kind)]}</svg>`;
/** A state is always an icon with a word, so that it never depends on colour alone. */
export const badge = (kind: string, text = label(kind)): string => `<span class="badge">${icon(kind)}${esc(text)}</span>`;

export const table = (head: string[], rows: string[][], className = ''): string =>
  `<div class="scroll" tabindex="0"><table class="${className}"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((c, i) => `<td data-label="${head[i] ?? ''}">${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
export const list = (items: string[], tag: 'ul' | 'ol' = 'ul'): string => `<${tag}>${items.map((i) => `<li>${i}</li>`).join('')}</${tag}>`;
export const pre = (text: string): string => `<pre tabindex="0">${esc(text)}</pre>`;

const IMAGES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
export const isImage = (path: string): boolean => extname(path).toLowerCase() in IMAGES;
export const imageSrc = (path: string): string => `data:${IMAGES[extname(path).toLowerCase()]};base64,${readFileSync(path).toString('base64')}`;
/** A picture that opens at full size when pressed. */
export const picture = (src: string, alt: string): string => `<button type="button" class="picture"><img loading="lazy" src="${src}" alt="${esc(alt)}"></button>`;

/** The page around the content. Styles, font and script are inside it, so the file works offline and by email. */
export const shell = (title: string, className: string, body: string): string => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>@font-face{font-family:"Mona Sans";src:url(data:font/woff2;base64,${asset('mona-sans.woff2', 'base64')}) format("woff2");font-weight:200 900;font-stretch:75% 125%}
${asset('style.css')}</style></head><body class="${className}">
${body}
<script>${asset('app.js')}</script></body></html>
`;
