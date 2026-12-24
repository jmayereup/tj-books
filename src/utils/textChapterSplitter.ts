/**
 * Deterministic client-side chapter splitter for the explicit "Import Text" mode.
 *
 * Splits pasted or uploaded raw text into chapters without sending the prose
 * through an LLM rewrite loop, preserving wording verbatim for as-is imports.
 */

import {
  cleanMarkdownTitle,
  HORIZONTAL_RULE_PATTERN,
  preprocessImportedMarkdown,
  stripMarkdown,
} from './markdown';
import { countWords, normalizeLangCode } from './wordCounter';

export type SplitStrategy = 'auto_headings' | 'word_count' | 'chapter_count';

export interface SplitChapterDraft {
  chapterNumber: number;
  title: string;
  hasExplicitTitle: boolean;
  content: string;
  wordCount: number;
}

export interface SplitTextOptions {
  strategy: SplitStrategy;
  targetWordsPerChapter: number;
  targetChapterCount: number;
  language: string;
}

export interface SplitTextResult {
  chapters: SplitChapterDraft[];
  detectedHeadingsCount: number;
  totalWords: number;
  usedStrategy: SplitStrategy;
  detectedBookTitle?: string;
}

export const MAX_IMPORT_CHAPTERS = 50;
export const MAX_IMPORT_CHARS = 300_000;
export const MAX_IMPORT_WORDS = 50_000;

const EXPLICIT_CHAPTER_PATTERNS: RegExp[] = [
  // English chapter/part/section headings
  /^(?:chapter|part|section|book|act|prologue|epilogue)\b(?:\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten))?(?:\s*[:.\-—–]\s*.{0,120})?$/i,
  // Multilingual equivalents (Spanish, French, German, Italian, Portuguese, CJK, Thai)
  /^(?:cap[ií]tulo|chapitre|kapitel|capitolo|partie|parte|teil)\s+(?:\d+|[ivxlcdm]+)(?:\s*[:.\-—–]\s*.{0,120})?$/i,
  /^第\s*[\d一二三四五六七八九十百千万〇零]+\s*[章回节節部篇](?:\s*[:：.\-—–]?\s*.{0,100})?$/,
  /^บทที่\s*[\d๐-๙]+(?:\s*[:.\-—–]?\s*.{0,100})?$/,
];

const SETEXT_UNDERLINE_REGEX = /^(?:={3,}|-{3,})$/;

interface MatchedHeading {
  title: string;
  headingLevel?: number;
  isChapterKeyword: boolean;
}

function isChapterKeywordTitle(title: string): boolean {
  return EXPLICIT_CHAPTER_PATTERNS.some((p) => p.test(title));
}

function matchHeadingLine(line: string): MatchedHeading | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (HORIZONTAL_RULE_PATTERN.test(trimmed)) return null;

  // ATX Markdown headings (# through ######)
  const atxMatch = trimmed.match(/^(#{1,6})\s+(.{1,160})$/);
  if (atxMatch) {
    const cleaned = cleanMarkdownTitle(atxMatch[2].replace(/\s+#+\s*$/, ''));
    if (!cleaned) return null;
    return {
      title: cleaned,
      headingLevel: atxMatch[1].length,
      isChapterKeyword: isChapterKeywordTitle(cleaned),
    };
  }

  // Skip blockquotes and list items for standalone chapter-pattern matching
  if (/^(?:>\s?|[-*+]\s+|\d+[.)]\s+)/.test(trimmed)) {
    return null;
  }

  const cleaned = cleanMarkdownTitle(trimmed);
  if (!cleaned || cleaned.length > 130) return null;

  if (isChapterKeywordTitle(cleaned)) {
    return {
      title: cleaned,
      isChapterKeyword: true,
    };
  }

  return null;
}

function trimSectionLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;

  while (start < end) {
    const t = lines[start].trim();
    if (!t || HORIZONTAL_RULE_PATTERN.test(t)) {
      start++;
    } else {
      break;
    }
  }

  while (end > start) {
    const t = lines[end - 1].trim();
    if (!t || HORIZONTAL_RULE_PATTERN.test(t)) {
      end--;
    } else {
      break;
    }
  }

  return lines.slice(start, end);
}

interface HeadingDetectionOutput {
  chapters: SplitChapterDraft[];
  detectedBookTitle?: string;
}

function detectChapterHeadingsInternal(
  normalized: string,
  language: string,
): HeadingDetectionOutput | null {
  if (!normalized) return null;

  const lines = normalized.split('\n');

  // Pass 1: Split strictly on explicit headings (ATX, Setext, or chapter-pattern lines)
  // while keeping internal horizontal rules intact as scene breaks inside chapters.
  const headingSections: Array<{
    title: string;
    hasExplicitTitle: boolean;
    headingLevel?: number;
    isChapterKeyword: boolean;
    lines: string[];
  }> = [];

  let current = {
    title: '',
    hasExplicitTitle: false,
    headingLevel: undefined as number | undefined,
    isChapterKeyword: false,
    lines: [] as string[],
  };
  let foundAnyHeading = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';

    // Check Setext heading: non-empty line followed by === or ---
    if (
      prevBlank &&
      trimmed &&
      trimmed.length <= 130 &&
      !HORIZONTAL_RULE_PATTERN.test(trimmed) &&
      !/^(?:>\s?|[-*+]\s+|\d+[.)]\s+|#{1,6}\s+)/.test(trimmed) &&
      i + 1 < lines.length &&
      SETEXT_UNDERLINE_REGEX.test(lines[i + 1].trim())
    ) {
      const cleanedTitle = cleanMarkdownTitle(trimmed);
      if (cleanedTitle) {
        if (current.hasExplicitTitle || current.lines.some((l) => l.trim())) {
          headingSections.push(current);
        }
        const level = lines[i + 1].trim().startsWith('=') ? 1 : 2;
        current = {
          title: cleanedTitle,
          hasExplicitTitle: true,
          headingLevel: level,
          isChapterKeyword: isChapterKeywordTitle(cleanedTitle),
          lines: [],
        };
        foundAnyHeading = true;
        i += 1; // Consume underline
        continue;
      }
    }

    const heading =
      prevBlank && (nextBlank || trimmed.startsWith('#'))
        ? matchHeadingLine(trimmed)
        : null;

    if (heading) {
      if (current.hasExplicitTitle || current.lines.some((l) => l.trim())) {
        headingSections.push(current);
      }
      current = {
        title: heading.title,
        hasExplicitTitle: true,
        headingLevel: heading.headingLevel,
        isChapterKeyword: heading.isChapterKeyword,
        lines: [],
      };
      foundAnyHeading = true;
      continue;
    }

    current.lines.push(line);
  }

  if (current.hasExplicitTitle || current.lines.some((l) => l.trim())) {
    headingSections.push(current);
  }

  if (foundAnyHeading) {
    let detectedBookTitle: string | undefined;
    const processed = headingSections.map((sec) => ({
      ...sec,
      content: trimSectionLines(sec.lines)
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    }));

    // If the first heading was a standalone H1 (or non-chapter-keyword title) with
    // empty content (only blank lines / horizontal rules before the next heading),
    // treat it as the book title instead of a phantom chapter.
    if (
      processed.length >= 2 &&
      processed[0].hasExplicitTitle &&
      !processed[0].content &&
      (processed[0].headingLevel === 1 || !processed[0].isChapterKeyword)
    ) {
      detectedBookTitle = processed[0].title;
    }

    const nonEmpty = processed.filter((sec) => sec.content.length > 0);
    if (nonEmpty.length >= 2) {
      return {
        detectedBookTitle,
        chapters: nonEmpty.map((sec, idx) => ({
          chapterNumber: idx + 1,
          title: sec.title,
          hasExplicitTitle: sec.hasExplicitTitle,
          content: sec.content,
          wordCount: countWords(stripMarkdown(sec.content), language),
        })),
      };
    }

    // Even if fewer than 2 non-empty chapters exist, return detectedBookTitle if found
    // after checking scene breaks below.
    if (detectedBookTitle) {
      const sceneSplit = splitOnSceneBreaks(normalized, language);
      if (sceneSplit) {
        return { chapters: sceneSplit, detectedBookTitle };
      }
      return { chapters: [], detectedBookTitle };
    }
  }

  // Pass 2: Fallback to scene-break dividers when fewer than 2 heading sections exist
  const sceneSplit = splitOnSceneBreaks(normalized, language);
  if (sceneSplit) {
    return { chapters: sceneSplit };
  }

  return null;
}

function splitOnSceneBreaks(
  normalized: string,
  language: string,
): SplitChapterDraft[] | null {
  const lines = normalized.split('\n');
  const sections: string[][] = [];
  let current: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';

    if (prevBlank && nextBlank && HORIZONTAL_RULE_PATTERN.test(trimmed)) {
      const cleaned = trimSectionLines(current);
      if (cleaned.length > 0) {
        sections.push(cleaned);
      }
      current = [];
      continue;
    }
    current.push(lines[i]);
  }

  const trailing = trimSectionLines(current);
  if (trailing.length > 0) {
    sections.push(trailing);
  }

  const nonEmpty = sections
    .map((secLines) =>
      secLines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim(),
    )
    .filter(Boolean);

  if (nonEmpty.length < 2) {
    return null;
  }

  return nonEmpty.map((content, idx) => ({
    chapterNumber: idx + 1,
    title: '',
    hasExplicitTitle: false,
    content,
    wordCount: countWords(stripMarkdown(content), language),
  }));
}

/**
 * Attempts to split text using explicit heading lines or scene dividers.
 * Returns null if fewer than 2 non-empty sections are detected.
 */
export function detectChapterHeadings(
  rawText: string,
  language: string = 'en',
): SplitChapterDraft[] | null {
  const { text: normalized } = preprocessImportedMarkdown(rawText);
  const result = detectChapterHeadingsInternal(normalized, language);
  if (!result || result.chapters.length < 2) return null;
  return result.chapters;
}

function splitIntoSentences(text: string, language: string): string[] {
  const code = normalizeLangCode(language);
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter !== 'undefined') {
    try {
      const segmenter = new Intl.Segmenter(code, { granularity: 'sentence' });
      const result: string[] = [];
      for (const seg of segmenter.segment(text)) {
        const s = seg.segment.trim();
        if (s) result.push(s);
      }
      if (result.length > 1) return result;
    } catch {
      // Fallback below
    }
  }

  const parts = text
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [text];
}

function packUnitsByWordCount(
  paragraphs: string[],
  targetWordsPerChapter: number,
  language: string,
): string[] {
  const safeTarget = Math.max(50, Math.round(targetWordsPerChapter));
  const units: Array<{ text: string; words: number; breakAfter: string }> = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = countWords(trimmed, language);

    if (words > safeTarget * 1.6) {
      if (trimmed.includes('\n')) {
        const lines = trimmed
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          const line = lines[lIdx];
          const lineBreakAfter = lIdx === lines.length - 1 ? '\n\n' : '\n';
          const lineWords = countWords(line, language);
          if (lineWords > safeTarget * 1.6) {
            const sentences = splitIntoSentences(line, language);
            for (let i = 0; i < sentences.length; i++) {
              units.push({
                text: sentences[i],
                words: countWords(sentences[i], language),
                breakAfter: i === sentences.length - 1 ? lineBreakAfter : ' ',
              });
            }
          } else {
            units.push({
              text: line,
              words: lineWords,
              breakAfter: lineBreakAfter,
            });
          }
        }
      } else {
        const sentences = splitIntoSentences(trimmed, language);
        for (let i = 0; i < sentences.length; i++) {
          units.push({
            text: sentences[i],
            words: countWords(sentences[i], language),
            breakAfter: i === sentences.length - 1 ? '\n\n' : ' ',
          });
        }
      }
    } else {
      units.push({ text: trimmed, words, breakAfter: '\n\n' });
    }
  }

  if (units.length === 0) return [];

  const buckets: Array<typeof units> = [];
  let currentBucket: typeof units = [];
  let currentWords = 0;

  for (const unit of units) {
    if (currentBucket.length > 0 && currentWords + unit.words > safeTarget) {
      buckets.push(currentBucket);
      currentBucket = [unit];
      currentWords = unit.words;
    } else {
      currentBucket.push(unit);
      currentWords += unit.words;
    }
  }
  if (currentBucket.length > 0) {
    buckets.push(currentBucket);
  }

  // Balance the last two chapters to avoid tiny orphan endings
  if (buckets.length >= 2) {
    const lastIdx = buckets.length - 1;
    const prevIdx = buckets.length - 2;
    const lastWords = buckets[lastIdx].reduce((s, u) => s + u.words, 0);
    const prevWords = buckets[prevIdx].reduce((s, u) => s + u.words, 0);

    if (lastWords < safeTarget * 0.4) {
      if (lastWords + prevWords <= safeTarget * 1.35) {
        buckets[prevIdx] = [...buckets[prevIdx], ...buckets[lastIdx]];
        buckets.pop();
      } else {
        while (buckets[prevIdx].length > 1) {
          const prevSum = buckets[prevIdx].reduce((s, u) => s + u.words, 0);
          const lastSum = buckets[lastIdx].reduce((s, u) => s + u.words, 0);
          const candidate = buckets[prevIdx][buckets[prevIdx].length - 1];
          const nextDiff = Math.abs(
            prevSum - candidate.words - (lastSum + candidate.words),
          );
          const currDiff = Math.abs(prevSum - lastSum);
          if (nextDiff < currDiff) {
            buckets[lastIdx].unshift(
              buckets[prevIdx].pop() as (typeof units)[0],
            );
          } else {
            break;
          }
        }
      }
    }
  }

  return buckets
    .map((bucket) => {
      let out = '';
      for (let i = 0; i < bucket.length; i++) {
        out += bucket[i].text;
        if (i < bucket.length - 1) {
          out += bucket[i].breakAfter;
        }
      }
      return out.trim();
    })
    .filter(Boolean);
}

/**
 * Splits a raw text into chapter drafts according to the requested strategy.
 */
export function splitTextIntoChapters(
  rawText: string,
  options: SplitTextOptions,
): SplitTextResult {
  const { strategy, targetWordsPerChapter, targetChapterCount, language } =
    options;
  const { text: normalized, frontmatterTitle } =
    preprocessImportedMarkdown(rawText);
  if (!normalized) {
    return {
      chapters: [],
      detectedHeadingsCount: 0,
      totalWords: 0,
      usedStrategy: strategy,
      ...(frontmatterTitle ? { detectedBookTitle: frontmatterTitle } : {}),
    };
  }

  const totalWords = countWords(stripMarkdown(normalized), language);
  const headingResult = detectChapterHeadingsInternal(normalized, language);
  const headingDrafts = headingResult?.chapters ?? [];
  const detectedHeadingsCount = headingDrafts.length;
  const detectedBookTitle =
    frontmatterTitle || headingResult?.detectedBookTitle;

  if (strategy === 'auto_headings' && headingDrafts.length >= 2) {
    return {
      chapters: headingDrafts.slice(0, MAX_IMPORT_CHAPTERS),
      detectedHeadingsCount,
      totalWords,
      usedStrategy: 'auto_headings',
      ...(detectedBookTitle ? { detectedBookTitle } : {}),
    };
  }

  const blankLineBlocks = normalized
    .split(/\n\s*\n/)
    .filter((p) => p.trim().length > 0);
  const paragraphs =
    blankLineBlocks.length === 1 && normalized.includes('\n')
      ? normalized.split(/\n+/).filter((p) => p.trim().length > 0)
      : blankLineBlocks;
  const effectiveStrategy: SplitStrategy =
    strategy === 'chapter_count' ? 'chapter_count' : 'word_count';

  let computedTargetWords = targetWordsPerChapter;
  if (effectiveStrategy === 'chapter_count') {
    const safeCount = Math.min(
      Math.max(1, Math.round(targetChapterCount)),
      MAX_IMPORT_CHAPTERS,
    );
    if (safeCount === 1) {
      return {
        chapters: [
          {
            chapterNumber: 1,
            title: '',
            hasExplicitTitle: false,
            content: normalized,
            wordCount: totalWords,
          },
        ],
        detectedHeadingsCount,
        totalWords,
        usedStrategy: 'chapter_count',
        ...(detectedBookTitle ? { detectedBookTitle } : {}),
      };
    }
    computedTargetWords = Math.max(50, Math.ceil(totalWords / safeCount));
  } else {
    // Ensure we don't blow past MAX_IMPORT_CHAPTERS on very long texts
    const minWordsForCap = Math.ceil(totalWords / MAX_IMPORT_CHAPTERS);
    computedTargetWords = Math.max(targetWordsPerChapter, minWordsForCap);
  }

  const chunks = packUnitsByWordCount(
    paragraphs,
    computedTargetWords,
    language,
  );
  const chapters: SplitChapterDraft[] = chunks
    .slice(0, MAX_IMPORT_CHAPTERS)
    .map((content, idx) => ({
      chapterNumber: idx + 1,
      title: '',
      hasExplicitTitle: false,
      content,
      wordCount: countWords(stripMarkdown(content), language),
    }));

  return {
    chapters,
    detectedHeadingsCount,
    totalWords,
    usedStrategy: effectiveStrategy,
    ...(detectedBookTitle ? { detectedBookTitle } : {}),
  };
}
