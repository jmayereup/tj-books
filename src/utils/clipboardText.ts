import { normalizeLineBreaks } from './markdown';

const NON_CONTENT_SELECTOR =
  'script, style, noscript, template, svg, head, meta, link, [hidden], [aria-hidden="true"]';

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'main',
  'figure',
  'figcaption',
  'pre',
  'table',
  'tr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'li',
  'ul',
  'ol',
  'dl',
  'dt',
  'dd',
]);

const CELL_TAGS = new Set(['td', 'th']);

/**
 * Converts clipboard HTML into plain text while preserving block-level
 * paragraph breaks (<p>, <h1>–<h6>, <div>, <li>, <br>, <hr>, etc.).
 */
export function htmlToParagraphText(html: string): string {
  if (!html || typeof DOMParser === 'undefined') return '';

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body;
  if (!body) return '';

  for (const el of Array.from(body.querySelectorAll(NON_CONTENT_SELECTOR))) {
    el.remove();
  }

  let output = '';

  const walk = (node: Node, inPre: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.nodeValue || '';
      if (!value) return;
      output += inPre
        ? normalizeLineBreaks(value)
        : value.replace(/[\r\n\t ]+/g, ' ');
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') {
      output += '\n';
      return;
    }

    if (tag === 'hr') {
      output += '\n\n---\n\n';
      return;
    }

    if (CELL_TAGS.has(tag)) {
      for (const child of Array.from(el.childNodes)) {
        walk(child, inPre);
      }
      const next = el.nextElementSibling;
      if (next && CELL_TAGS.has(next.tagName.toLowerCase())) {
        output += ' ';
      }
      return;
    }

    if (BLOCK_TAGS.has(tag)) {
      output += '\n\n';
      const nextInPre = inPre || tag === 'pre';
      for (const child of Array.from(el.childNodes)) {
        walk(child, nextInPre);
      }
      output += '\n\n';
      return;
    }

    // Inline elements (including Google Docs wrappers around <p> tags)
    for (const child of Array.from(el.childNodes)) {
      walk(child, inPre);
    }
  };

  walk(body, false);

  return output
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripWhitespaceAndInvisibles(text: string): string {
  return text.replace(/[\s\u00A0\u00AD\u200B-\u200D\uFEFF]+/g, '');
}

/**
 * Extracts text from clipboard data, preferring HTML block structure when
 * text/plain dropped paragraph breaks while containing the same visible text.
 */
export function extractClipboardText(
  plainText: string,
  htmlText: string,
): { text: string; usedHtml: boolean } {
  const normalizedPlain = normalizeLineBreaks(plainText || '');

  if (htmlText) {
    const htmlPlain = htmlToParagraphText(htmlText);
    if (htmlPlain.length > 0) {
      if (!normalizedPlain.trim()) {
        return { text: htmlPlain, usedHtml: true };
      }

      const plainBreaks = (normalizedPlain.match(/\n+/g) || []).length;
      const htmlBreaks = (htmlPlain.match(/\n+/g) || []).length;

      if (
        htmlBreaks > plainBreaks &&
        stripWhitespaceAndInvisibles(htmlPlain) ===
          stripWhitespaceAndInvisibles(normalizedPlain)
      ) {
        return { text: htmlPlain, usedHtml: true };
      }
    }
  }

  return { text: normalizedPlain, usedHtml: false };
}
