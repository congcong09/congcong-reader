/**
 * Many EPUBs converted from PDF (e.g. by `pdftohtml` / Calibre) store every
 * visual line of the PDF as its own `<p>` element. That makes paragraphs
 * un-reflowable: lines end mid-sentence and in a narrow column each source line
 * wraps into a second, short line.
 *
 * `normalizeHardWrappedParagraphs` merges consecutive inline-only `<p>` lines
 * when the previous line clearly continues into the next one (it doesn't end
 * with sentence-ending punctuation and is long enough to be a full line).
 * Well-formed EPUB paragraphs usually end with punctuation, so they are left
 * untouched.
 */

const TERMINAL_PUNCTUATION = /[。！？!?…]["'”’」』）)\]]*$/u;
const MIN_CONTINUATION_LENGTH = 10;

const BLOCK_OR_MEDIA_TAG =
  /<\/?(?:p|div|h[1-6]|ul|ol|li|dl|dt|dd|table|thead|tbody|tfoot|tr|td|th|blockquote|pre|section|article|figure|figcaption|header|footer|aside|nav|main|br|hr|img|svg|video|audio|canvas|iframe|object|script|style)\b/i;

const PARAGRAPH_RE = /<p(\s[^>]*)?>([\s\S]*?)<\/p>/gi;

interface ParagraphMatch {
  start: number;
  end: number;
  attrs: string;
  inner: string;
  simple: boolean;
  hasId: boolean;
  text: string;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&");
}

function plainText(inner: string): string {
  return decodeEntities(inner.replace(/<[^>]*>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function findParagraphs(html: string): ParagraphMatch[] {
  const matches: ParagraphMatch[] = [];
  PARAGRAPH_RE.lastIndex = 0;
  let match = PARAGRAPH_RE.exec(html);
  while (match) {
    const attrs = match[1] ?? "";
    const inner = match[2];
    const simple = !BLOCK_OR_MEDIA_TAG.test(inner);
    const text = simple ? plainText(inner) : "";
    matches.push({
      start: match.index,
      end: match.index + match[0].length,
      attrs,
      inner,
      simple: simple && text.length > 0,
      hasId: /\bid\s*=/i.test(attrs),
      text,
    });
    match = PARAGRAPH_RE.exec(html);
  }
  return matches;
}

function shouldMerge(previous: string, next: string): boolean {
  if ([...previous].length < MIN_CONTINUATION_LENGTH) return false;
  if (TERMINAL_PUNCTUATION.test(previous)) return false;
  if (!next) return false;
  return true;
}

function joinInner(previous: string, next: string, previousText: string, nextText: string): string {
  const last = previousText.at(-1) ?? "";
  const first = nextText.at(0) ?? "";
  if (/[A-Za-z0-9]$/.test(last) && /^[A-Za-z0-9]/.test(first)) {
    return `${previous} ${next}`;
  }
  return `${previous}${next}`;
}

function mergeRun(run: ParagraphMatch[]): string {
  const groups: ParagraphMatch[][] = [];
  let current: ParagraphMatch[] = [run[0]];
  for (let i = 1; i < run.length; i++) {
    const previous = run[i - 1];
    const candidate = run[i];
    const merge = !candidate.hasId && shouldMerge(previous.text, candidate.text);
    if (merge) {
      current.push(candidate);
    } else {
      groups.push(current);
      current = [candidate];
    }
  }
  groups.push(current);

  return groups
    .map((group) => {
      let inner = group[0].inner;
      let text = group[0].text;
      for (let i = 1; i < group.length; i++) {
        inner = joinInner(inner, group[i].inner, text, group[i].text);
        text = `${text}${group[i].text}`;
      }
      return `<p${group[0].attrs}>${inner}</p>`;
    })
    .join("");
}

export function normalizeHardWrappedParagraphs(html: string): string {
  const matches = findParagraphs(html);
  if (matches.length < 2) return html;

  let output = "";
  let cursor = 0;
  let index = 0;

  while (index < matches.length) {
    const first = matches[index];
    if (!first.simple) {
      index++;
      continue;
    }
    let runEnd = index;
    while (
      runEnd + 1 < matches.length &&
      matches[runEnd + 1].simple &&
      html.slice(matches[runEnd].end, matches[runEnd + 1].start).trim() === ""
    ) {
      runEnd++;
    }
    if (runEnd === index) {
      index++;
      continue;
    }
    const run = matches.slice(index, runEnd + 1);
    const hasMerge = run.some(
      (paragraph, i) =>
        i > 0 &&
        !paragraph.hasId &&
        shouldMerge(run[i - 1].text, paragraph.text),
    );
    if (!hasMerge) {
      index = runEnd + 1;
      continue;
    }
    output += html.slice(cursor, first.start);
    output += mergeRun(run);
    cursor = run[run.length - 1].end;
    index = runEnd + 1;
  }

  if (cursor === 0) return html;
  return output + html.slice(cursor);
}
