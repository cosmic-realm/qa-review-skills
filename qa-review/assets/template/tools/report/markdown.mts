// Shows Markdown from other people safely: no scripts, and only tags that cannot do harm.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { esc, imageSrc, isImage, picture } from './html.mjs';
import { Marked, type Tokens } from './marked.mjs';

const SAFE_TAG = /^<(?:br\s*\/?|\/?(?:details|summary|kbd|sub|sup))>$/i;
const decode = (path: string): string => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

/** `prefix` keeps heading anchors unique. The highest heading of the document gets level `top`, to fit under those of the page. */
export function renderMarkdown(markdown: string, source: string, prefix = '', top = 1): string {
  const text = markdown.replace(/^\uFEFF/, '');
  const highest = Math.min(...new Marked().lexer(text).flatMap((t) => (t.type === 'heading' ? [(t as Tokens.Heading).depth] : [])));
  const seen = new Map<string, number>();
  const slugOf = (text: string): string => {
    const slug = text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section';
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    return prefix + (n ? `${slug}-${n}` : slug);
  };
  return new Marked({
    gfm: true,
    renderer: {
      html: ({ text }) => text.replace(/<!--[\s\S]*?-->/g, '').split(/(<[^>]+>)/).map((part) => (SAFE_TAG.test(part) ? part : esc(part))).join(''),
      heading({ tokens, depth, text }) {
        const level = Math.min(6, depth - highest + top);
        return `<h${level} id="${esc(slugOf(text.replace(/[*`]/g, '')))}">${this.parser.parseInline(tokens)}</h${level}>`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        if (href.startsWith('#')) return `<a href="#${esc(prefix + href.slice(1))}">${inner}</a>`;
        // Files that a relative link points to are not inside this page.
        return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
      },
      image({ href, text }) {
        const local = resolve(dirname(source), decode(href));
        return isImage(local) && existsSync(local) ? picture(imageSrc(local), text) : `<em>Picture not included: ${esc(text || href)}</em>`;
      },
      code: ({ text }) => `<pre tabindex="0">${esc(text)}</pre>`,
      table(token: Tokens.Table) {
        const cell = (c: Tokens.TableCell): string => this.parser.parseInline(c.tokens);
        return `<div class="scroll" tabindex="0"><table><thead><tr>${token.header.map((c) => `<th scope="col">${cell(c)}</th>`).join('')}</tr></thead><tbody>${token.rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      },
    },
  }).parse(text, { async: false });
}
