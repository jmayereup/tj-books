export interface StyledRange {
  start: number;
  end: number;
  isBold?: boolean;
  isItalic?: boolean;
  isStrikethrough?: boolean;
  isCode?: boolean;
}

export type ParagraphBlockType =
  | 'paragraph'
  | 'blockquote'
  | 'heading'
  | 'hr'
  | 'unordered_list_item'
  | 'ordered_list_item';

export interface ParsedMarkdownParagraph {
  cleanText: string;
  ranges: StyledRange[];
  blockType: ParagraphBlockType;
  headingLevel?: number;
  listMarker?: string;
  isBlockquote: boolean;
  isHeader: boolean;
  isHorizontalRule: boolean;
}

/**
 * Matches standalone Markdown horizontal rules / scene breaks:
 * ---, ***, ___, * * *, - - -, _ _ _, • • •
 */
export const HORIZONTAL_RULE_PATTERN =
  /^(?:\*(?:\s*\*){2,}|-(?:\s*-){2,}|_(?:\s*_){2,}|•(?:\s*•){2,})$/;

/**
 * Matches one or more standard or Unicode line/paragraph separators:
 * CRLF, CR, LF, LS (\u2028), PS (\u2029), VT (\u000B), FF (\u000C), NEL (\u0085).
 */
export const PARAGRAPH_SPLIT_REGEX =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional handling of VT (\u000B) and FF (\u000C) paragraph breaks
  /(?:\r\n|\r|\n|\u2028|\u2029|\u000B|\u000C|\u0085)+/;

/**
 * Normalizes standard and Unicode line/paragraph separators to LF (\n) or
 * blank-line paragraph breaks (\n\n).
 */
export function normalizeLineBreaks(text: string): string {
  if (!text) return '';
  return (
    text
      .replace(/\r\n/g, '\n')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional handling of FF (\u000C) paragraph breaks
      .replace(/[\u2029\u000C]/g, '\n\n')
      // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional handling of VT (\u000B) line breaks
      .replace(/[\r\u2028\u000B\u0085]/g, '\n')
  );
}

const WORD_CHAR_REGEX = /[\p{L}\p{N}]/u;
const ESCAPABLE_CHAR_REGEX = /[\\`*_{}[\]()#+\-.!~|<>:]/;

const HTML_COMMENT_REGEX = /<!--[\s\S]*?-->/g;
const BR_TAG_REGEX = /<br\s*\/?>/gi;
const YAML_FRONTMATTER_REGEX = /^---\n([\s\S]*?)\n---(?:\n|$)/;
const FENCED_CODE_LINE_REGEX = /^[ \t]*(?:```|~~~)[^\n]*$/gm;
const REF_LINK_DEF_REGEX = /^[ \t]*\[[^\]]+\]:[ \t]+\S+.*$/gm;
const IMAGE_INLINE_REGEX =
  /^!\[[^\]]*\]\((?:[^()\s]+|\([^()]*\))*(?:\s+"[^"]*")?\)/;
const IMAGE_REF_REGEX = /^!\[[^\]]*\]\[[^\]]*\]/;
const LINK_INLINE_REGEX =
  /^\[([^\]]+)\]\((?:[^()\s]+|\([^()]*\))+(?:\s+"[^"]*")?\)/;
const LINK_REF_REGEX = /^\[([^\]]+)\]\[[^\]]*\]/;
const AUTOLINK_REGEX = /^<(https?:\/\/[^>\s]+)>/i;
const INLINE_HTML_TAG_REGEX = /^<(strong|b|em|i|del|s|code)>([\s\S]*?)<\/\1>/i;

interface StyleFlags {
  isBold?: boolean;
  isItalic?: boolean;
  isStrikethrough?: boolean;
  isCode?: boolean;
}

function hasAnyStyle(flags: StyleFlags): boolean {
  return Boolean(
    flags.isBold || flags.isItalic || flags.isStrikethrough || flags.isCode,
  );
}

function sameStyle(a: StyledRange, b: StyleFlags): boolean {
  return (
    Boolean(a.isBold) === Boolean(b.isBold) &&
    Boolean(a.isItalic) === Boolean(b.isItalic) &&
    Boolean(a.isStrikethrough) === Boolean(b.isStrikethrough) &&
    Boolean(a.isCode) === Boolean(b.isCode)
  );
}

function appendTextWithFlags(
  state: { cleanText: string; ranges: StyledRange[] },
  text: string,
  flags: StyleFlags,
): void {
  if (!text) return;
  const start = state.cleanText.length;
  state.cleanText += text;
  const end = state.cleanText.length;

  if (!hasAnyStyle(flags) || end <= start) return;

  const prev = state.ranges[state.ranges.length - 1];
  if (prev && prev.end === start && sameStyle(prev, flags)) {
    prev.end = end;
  } else {
    const range: StyledRange = { start, end };
    if (flags.isBold) range.isBold = true;
    if (flags.isItalic) range.isItalic = true;
    if (flags.isStrikethrough) range.isStrikethrough = true;
    if (flags.isCode) range.isCode = true;
    state.ranges.push(range);
  }
}

function findClosingDelimiter(
  str: string,
  fromIndex: number,
  delimiterChar: string,
  len: number,
  checkWordBoundary: boolean,
): { innerEnd: number; afterClose: number } | null {
  let i = fromIndex;
  while (i < str.length) {
    if (str[i] === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }

    if (str[i] === delimiterChar) {
      let runEnd = i;
      while (runEnd < str.length && str[runEnd] === delimiterChar) {
        runEnd++;
      }
      const runLen = runEnd - i;

      if (runLen >= len) {
        const charBefore = i > 0 ? str[i - 1] : '';
        const charAfter = runEnd < str.length ? str[runEnd] : '';
        const canCloseWhitespace =
          Boolean(charBefore) && !/\s/.test(charBefore);
        const canCloseBoundary =
          !checkWordBoundary || !charAfter || !WORD_CHAR_REGEX.test(charAfter);

        if (canCloseWhitespace && canCloseBoundary && i > fromIndex) {
          // Consume trailing `len` delimiters from the end of the run so nested
          // delimiters like `**bold *italic***` close inner first.
          const innerEnd = runEnd - len;
          if (innerEnd > fromIndex) {
            return { innerEnd, afterClose: runEnd };
          }
        }
      }

      i = runEnd;
      continue;
    }

    i++;
  }
  return null;
}

function parseInlineMarkdown(
  str: string,
  state: { cleanText: string; ranges: StyledRange[] },
  flags: StyleFlags,
  prevCharOutside = '',
): void {
  let i = 0;

  while (i < str.length) {
    const ch = str[i];

    // 1. Backslash escapes
    if (
      ch === '\\' &&
      i + 1 < str.length &&
      ESCAPABLE_CHAR_REGEX.test(str[i + 1])
    ) {
      appendTextWithFlags(state, str[i + 1], flags);
      i += 2;
      continue;
    }

    // 2. Inline code (`...`) - no nested emphasis parsing inside
    if (ch === '`') {
      let closeIdx = -1;
      for (let j = i + 1; j < str.length; j++) {
        if (str[j] === '`') {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx > i + 1) {
        appendTextWithFlags(state, str.slice(i + 1, closeIdx), {
          ...flags,
          isCode: true,
        });
        i = closeIdx + 1;
        continue;
      }
      appendTextWithFlags(state, ch, flags);
      i += 1;
      continue;
    }

    // 3. Images (![alt](url) or ![alt][ref]) -> strip completely
    if (ch === '!') {
      const rest = str.slice(i);
      const imgInline = rest.match(IMAGE_INLINE_REGEX);
      if (imgInline) {
        i += imgInline[0].length;
        continue;
      }
      const imgRef = rest.match(IMAGE_REF_REGEX);
      if (imgRef) {
        i += imgRef[0].length;
        continue;
      }
    }

    // 4. Inline and reference links ([label](url) or [label][ref])
    if (ch === '[') {
      const rest = str.slice(i);
      const linkInline = rest.match(LINK_INLINE_REGEX);
      if (linkInline) {
        const prevChar = i > 0 ? str[i - 1] : prevCharOutside;
        parseInlineMarkdown(linkInline[1], state, flags, prevChar);
        i += linkInline[0].length;
        continue;
      }
      const linkRef = rest.match(LINK_REF_REGEX);
      if (linkRef) {
        const prevChar = i > 0 ? str[i - 1] : prevCharOutside;
        parseInlineMarkdown(linkRef[1], state, flags, prevChar);
        i += linkRef[0].length;
        continue;
      }
    }

    // 5. Autolinks & simple inline HTML pairs
    if (ch === '<') {
      const rest = str.slice(i);
      const autoMatch = rest.match(AUTOLINK_REGEX);
      if (autoMatch) {
        appendTextWithFlags(state, autoMatch[1], flags);
        i += autoMatch[0].length;
        continue;
      }

      const htmlMatch = rest.match(INLINE_HTML_TAG_REGEX);
      if (htmlMatch) {
        const tag = htmlMatch[1].toLowerCase();
        const inner = htmlMatch[2];
        const prevChar = i > 0 ? str[i - 1] : prevCharOutside;
        if (tag === 'code') {
          appendTextWithFlags(state, inner, { ...flags, isCode: true });
        } else {
          const nextFlags: StyleFlags = { ...flags };
          if (tag === 'strong' || tag === 'b') nextFlags.isBold = true;
          if (tag === 'em' || tag === 'i') nextFlags.isItalic = true;
          if (tag === 'del' || tag === 's') nextFlags.isStrikethrough = true;
          parseInlineMarkdown(inner, state, nextFlags, prevChar);
        }
        i += htmlMatch[0].length;
        continue;
      }
    }

    // 6. Strikethrough (~~...~~)
    if (ch === '~' && str[i + 1] === '~') {
      const afterOpen = i + 2;
      if (afterOpen < str.length && !/\s/.test(str[afterOpen])) {
        const close = findClosingDelimiter(str, afterOpen, '~', 2, false);
        if (close) {
          const inner = str.slice(afterOpen, close.innerEnd);
          const prevChar = i > 0 ? str[i - 1] : prevCharOutside;
          parseInlineMarkdown(
            inner,
            state,
            { ...flags, isStrikethrough: true },
            prevChar,
          );
          i = close.afterClose;
          continue;
        }
      }
      appendTextWithFlags(state, '~', flags);
      i += 1;
      continue;
    }

    // 7. Emphasis delimiters (* and _)
    if (ch === '*' || ch === '_') {
      const checkWordBoundary = ch === '_';
      const prevChar = i > 0 ? str[i - 1] : prevCharOutside;
      const canOpenBoundary =
        !checkWordBoundary || !prevChar || !WORD_CHAR_REGEX.test(prevChar);

      let runEnd = i;
      while (runEnd < str.length && str[runEnd] === ch) {
        runEnd++;
      }
      const runLen = runEnd - i;

      if (canOpenBoundary) {
        const maxTry = Math.min(runLen, 3);
        let matched = false;

        for (let len = maxTry; len >= 1; len--) {
          const openEnd = i + len;
          if (openEnd >= str.length || /\s/.test(str[openEnd])) {
            continue;
          }
          const close = findClosingDelimiter(
            str,
            openEnd,
            ch,
            len,
            checkWordBoundary,
          );
          if (close) {
            const inner = str.slice(openEnd, close.innerEnd);
            const nextFlags: StyleFlags = { ...flags };
            if (len === 3) {
              nextFlags.isBold = true;
              nextFlags.isItalic = true;
            } else if (len === 2) {
              nextFlags.isBold = true;
            } else {
              nextFlags.isItalic = true;
            }
            parseInlineMarkdown(inner, state, nextFlags, prevChar);
            i = close.afterClose;
            matched = true;
            break;
          }
        }

        if (matched) continue;
      }

      // Unmatched delimiter: emit single character literally and advance by 1
      appendTextWithFlags(state, ch, flags);
      i += 1;
      continue;
    }

    // 8. Plain text
    appendTextWithFlags(state, ch, flags);
    i += 1;
  }
}

/**
 * Canonical single-paragraph Markdown parser shared across the reader,
 * TTS sentence chunker, highlight offset calculations, and exports.
 */
export function parseMarkdownParagraph(text: string): ParsedMarkdownParagraph {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return {
      cleanText: '',
      ranges: [],
      blockType: 'paragraph',
      isBlockquote: false,
      isHeader: false,
      isHorizontalRule: false,
    };
  }

  if (HORIZONTAL_RULE_PATTERN.test(trimmed)) {
    return {
      cleanText: '',
      ranges: [],
      blockType: 'hr',
      isBlockquote: false,
      isHeader: false,
      isHorizontalRule: true,
    };
  }

  let raw = trimmed;
  let blockType: ParagraphBlockType = 'paragraph';
  let headingLevel: number | undefined;
  let listMarker: string | undefined;
  let isBlockquote = false;
  let isHeader = false;

  if (/^(?:>\s?)+/.test(raw)) {
    blockType = 'blockquote';
    isBlockquote = true;
    raw = raw.replace(/^(?:>\s?)+/, '');
  } else {
    const headingMatch = raw.match(/^(#{1,6})\s+/);
    if (headingMatch) {
      blockType = 'heading';
      headingLevel = headingMatch[1].length;
      isHeader = true;
      raw = raw.replace(/^(#{1,6})\s+/, '').replace(/\s+#+\s*$/, '');
    } else if (/^[-*+]\s+/.test(raw)) {
      blockType = 'unordered_list_item';
      raw = raw.replace(/^[-*+]\s+/, '');
    } else {
      const orderedMatch = raw.match(/^(\d+[.)])\s+/);
      if (orderedMatch) {
        blockType = 'ordered_list_item';
        listMarker = orderedMatch[1];
        raw = raw.replace(/^(\d+[.)])\s+/, '');
      }
    }
  }

  // Strip inline HTML comments and convert <br> to a single space
  raw = raw.replace(HTML_COMMENT_REGEX, '').replace(BR_TAG_REGEX, ' ');

  const state: { cleanText: string; ranges: StyledRange[] } = {
    cleanText: '',
    ranges: [],
  };
  parseInlineMarkdown(raw, state, {});

  return {
    cleanText: state.cleanText,
    ranges: state.ranges,
    blockType,
    headingLevel,
    listMarker,
    isBlockquote,
    isHeader,
    isHorizontalRule: false,
  };
}

/**
 * Strips Markdown formatting from single-line titles (story titles, chapter titles,
 * headings) so raw `**`, `#`, `_`, `[text](url)`, etc. never appear in UI or exports.
 */
export function cleanMarkdownTitle(title: string): string {
  if (!title) return '';
  const parsed = parseMarkdownParagraph(title);
  if (parsed.isHorizontalRule) return '';
  return parsed.cleanText.replace(/\s+/g, ' ').trim();
}

/**
 * Strips inline and block Markdown formatting syntax for clean TTS reading,
 * word counting, previews, and plain-text exports.
 */
export function stripMarkdown(text: string): string {
  if (!text) return '';
  let normalized = normalizeLineBreaks(text.replace(/^\uFEFF/, ''));

  normalized = normalized.replace(YAML_FRONTMATTER_REGEX, '');
  normalized = normalized
    .replace(HTML_COMMENT_REGEX, '')
    .replace(BR_TAG_REGEX, '\n')
    .replace(FENCED_CODE_LINE_REGEX, '')
    .replace(REF_LINK_DEF_REGEX, '');

  const lines = normalized.split('\n').map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    const parsed = parseMarkdownParagraph(trimmed);
    if (parsed.isHorizontalRule) return '';
    if (parsed.blockType === 'ordered_list_item' && parsed.listMarker) {
      return `${parsed.listMarker} ${parsed.cleanText}`.trim();
    }
    return parsed.cleanText;
  });

  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Preprocesses pasted or uploaded Markdown text for chapter splitting while
 * preserving literary inline formatting (*italic*, **bold**, ~~strike~~, `code`,
 * blockquotes, lists, headings, and scene breaks) for the reader.
 */
export function preprocessImportedMarkdown(rawText: string): {
  text: string;
  frontmatterTitle?: string;
} {
  if (!rawText) return { text: '' };

  let text = normalizeLineBreaks(rawText.replace(/^\uFEFF/, '')).replace(
    /[ \t]+\n/g,
    '\n',
  );

  let frontmatterTitle: string | undefined;
  const fmMatch = text.match(YAML_FRONTMATTER_REGEX);
  if (fmMatch) {
    const fmBody = fmMatch[1];
    const titleMatch = fmBody.match(/^title\s*:\s*(.+)$/im);
    if (titleMatch?.[1]) {
      const unquoted = titleMatch[1]
        .trim()
        .replace(/^(['"])([\s\S]*)\1$/, '$2');
      const cleaned = cleanMarkdownTitle(unquoted);
      if (cleaned) frontmatterTitle = cleaned;
    }
    text = text.slice(fmMatch[0].length);
  }

  // Remove HTML comments, convert <br> to newlines, remove hard-break trailing backslashes
  text = text
    .replace(HTML_COMMENT_REGEX, '')
    .replace(BR_TAG_REGEX, '\n')
    .replace(/\\[ \t]*\n/g, '\n');

  // Remove fenced code delimiter lines and reference link definition lines
  text = text
    .replace(FENCED_CODE_LINE_REGEX, '')
    .replace(REF_LINK_DEF_REGEX, '');

  // Remove bare empty blockquote lines
  text = text.replace(/^[ \t]*(?:>[ \t]*)+$/gm, '');

  // Remove image markdown and unwrap links to their label (preserving inner emphasis)
  text = text
    .replace(/!\[[^\]]*\]\((?:[^()\s]+|\([^()]*\))*(?:\s+"[^"]*")?\)/g, '')
    .replace(/!\[[^\]]*\]\[[^\]]*\]/g, '')
    .replace(/\[([^\]]+)\]\((?:[^()\s]+|\([^()]*\))+(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/gi, '$1');

  // Unescape non-emphasis markdown escapes while keeping \*, \_, \~, \` intact
  text = text.replace(/\\([#.\-:()[\]!+])/g, '$1');

  // Clean trailing spaces left by stripped markup and collapse excessive blank lines
  text = text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    text,
    ...(frontmatterTitle ? { frontmatterTitle } : {}),
  };
}

function wrapWithStyleTags(html: string, range?: StyledRange): string {
  if (!range) return html;
  let out = html;
  if (range.isCode) out = `<code>${out}</code>`;
  if (range.isStrikethrough) out = `<del>${out}</del>`;
  if (range.isItalic) out = `<em>${out}</em>`;
  if (range.isBold) out = `<strong>${out}</strong>`;
  return out;
}

/**
 * Splits a styled segment's HTML representation across Markdown StyledRanges
 * without ever running regexes over HTML/XML tags or attributes.
 */
export function renderStyledTextSegmentsHtml(
  segments: Array<{
    text: string;
    start: number;
    end: number;
    renderHtml?: (escapedText: string) => string;
  }>,
  ranges: StyledRange[],
  escapeFn: (s: string) => string,
): string {
  return segments
    .map((seg) => {
      const escaped = escapeFn(seg.text);
      const inner = seg.renderHtml ? seg.renderHtml(escaped) : escaped;
      const matchingRange = ranges.find(
        (r) => seg.start < r.end && seg.end > r.start,
      );
      return wrapWithStyleTags(inner, matchingRange);
    })
    .join('');
}

/**
 * Renders a Markdown paragraph (e.g. a translation line or plain inline text)
 * into safe HTML/XHTML using the canonical parser.
 */
export function renderMarkdownParagraphHtml(
  paragraph: string,
  escapeFn: (s: string) => string,
): {
  blockType: ParagraphBlockType;
  headingLevel?: number;
  listMarker?: string;
  innerHtml: string;
  cleanText: string;
} {
  const parsed = parseMarkdownParagraph(paragraph);
  const { cleanText, ranges } = parsed;

  if (!cleanText) {
    return {
      blockType: parsed.blockType,
      headingLevel: parsed.headingLevel,
      listMarker: parsed.listMarker,
      innerHtml: '',
      cleanText: '',
    };
  }

  let html = '';
  let cursor = 0;

  for (const range of ranges) {
    if (range.start > cursor) {
      html += escapeFn(cleanText.slice(cursor, range.start));
    }
    html += wrapWithStyleTags(
      escapeFn(cleanText.slice(range.start, range.end)),
      range,
    );
    cursor = range.end;
  }

  if (cursor < cleanText.length) {
    html += escapeFn(cleanText.slice(cursor));
  }

  return {
    blockType: parsed.blockType,
    headingLevel: parsed.headingLevel,
    listMarker: parsed.listMarker,
    innerHtml: html,
    cleanText,
  };
}
