/**
 * Deterministic client-side chapter splitter for the explicit "Import Text" mode.
 *
 * Splits pasted or uploaded raw text into chapters without sending the prose
 * through an LLM rewrite loop, preserving wording verbatim for as-is imports.
 */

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
}

export const MAX_IMPORT_CHAPTERS = 50;
export const MAX_IMPORT_CHARS = 300_000;
export const MAX_IMPORT_WORDS = 50_000;

const HEADING_PATTERNS: RegExp[] = [
  // Markdown headings (# Title or ## Title)
  /^#{1,3}\s+(.{1,120})$/,
  // English chapter/part/section headings
  /^(?:chapter|part|section|book|act|prologue|epilogue)\b(?:\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten))?(?:\s*[:.\-—–]\s*.{0,100})?$/i,
  // Multilingual equivalents (Spanish, French, German, Italian, Portuguese, CJK, Thai)
  /^(?:cap[ií]tulo|chapitre|kapitel|capitolo|partie|parte|teil)\s+(?:\d+|[ivxlcdm]+)(?:\s*[:.\-—–]\s*.{0,100})?$/i,
  /^第\s*[\d一二三四五六七八九十百千万〇零]+\s*[章回节節部篇](?:\s*[:：.\-—–]?\s*.{0,80})?$/,
  /^บทที่\s*[\d๐-๙]+(?:\s*[:.\-—–]?\s*.{0,80})?$/,
];

const SCENE_BREAK_PATTERN = /^(?:\*{3,}|-{3,}|_{3,}|•\s*•\s*•)$/;

function normalizeText(rawText: string): string {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function matchHeadingLine(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 130) return null;

  for (const pattern of HEADING_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) {
      // For Markdown headings, strip the leading # markers
      if (trimmed.startsWith('#') && match[1]) {
        return match[1].trim();
      }
      return trimmed;
    }
  }
  return null;
}

/**
 * Attempts to split text using explicit heading lines or scene dividers.
 * Returns null if fewer than 2 non-empty sections are detected.
 */
export function detectChapterHeadings(
  rawText: string,
  language: string = 'en',
): SplitChapterDraft[] | null {
  const normalized = normalizeText(rawText);
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const sections: Array<{
    title: string;
    hasExplicitTitle: boolean;
    lines: string[];
  }> = [];

  let current: {
    title: string;
    hasExplicitTitle: boolean;
    lines: string[];
  } = {
    title: '',
    hasExplicitTitle: false,
    lines: [],
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';

    if (prevBlank && nextBlank && SCENE_BREAK_PATTERN.test(trimmed)) {
      if (current.lines.some((l) => l.trim().length > 0)) {
        sections.push(current);
      }
      current = { title: '', hasExplicitTitle: false, lines: [] };
      continue;
    }

    const headingTitle =
      prevBlank && (nextBlank || trimmed.startsWith('#'))
        ? matchHeadingLine(trimmed)
        : null;

    if (headingTitle !== null) {
      if (current.lines.some((l) => l.trim().length > 0)) {
        sections.push(current);
      }
      current = {
        title: headingTitle,
        hasExplicitTitle: true,
        lines: [],
      };
      continue;
    }

    current.lines.push(line);
  }

  if (current.lines.some((l) => l.trim().length > 0)) {
    sections.push(current);
  }

  const nonEmpty = sections
    .map((sec) => ({
      title: sec.title,
      hasExplicitTitle: sec.hasExplicitTitle,
      content: sec.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    }))
    .filter((sec) => sec.content.length > 0);

  if (nonEmpty.length < 2) {
    return null;
  }

  return nonEmpty.map((sec, idx) => ({
    chapterNumber: idx + 1,
    title: sec.title,
    hasExplicitTitle: sec.hasExplicitTitle,
    content: sec.content,
    wordCount: countWords(sec.content, language),
  }));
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
      const sentences = splitIntoSentences(trimmed, language);
      for (let i = 0; i < sentences.length; i++) {
        units.push({
          text: sentences[i],
          words: countWords(sentences[i], language),
          breakAfter: i === sentences.length - 1 ? '\n\n' : ' ',
        });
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
            buckets[lastIdx].unshift(buckets[prevIdx].pop() as (typeof units)[0]);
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
  const normalized = normalizeText(rawText);
  if (!normalized) {
    return {
      chapters: [],
      detectedHeadingsCount: 0,
      totalWords: 0,
      usedStrategy: strategy,
    };
  }

  const totalWords = countWords(normalized, language);
  const headingDrafts = detectChapterHeadings(normalized, language);
  const detectedHeadingsCount = headingDrafts ? headingDrafts.length : 0;

  if (strategy === 'auto_headings' && headingDrafts && headingDrafts.length >= 2) {
    return {
      chapters: headingDrafts.slice(0, MAX_IMPORT_CHAPTERS),
      detectedHeadingsCount,
      totalWords,
      usedStrategy: 'auto_headings',
    };
  }

  const paragraphs = normalized.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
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
      };
    }
    computedTargetWords = Math.max(50, Math.ceil(totalWords / safeCount));
  } else {
    // Ensure we don't blow past MAX_IMPORT_CHAPTERS on very long texts
    const minWordsForCap = Math.ceil(totalWords / MAX_IMPORT_CHAPTERS);
    computedTargetWords = Math.max(targetWordsPerChapter, minWordsForCap);
  }

  const chunks = packUnitsByWordCount(paragraphs, computedTargetWords, language);
  const chapters: SplitChapterDraft[] = chunks
    .slice(0, MAX_IMPORT_CHAPTERS)
    .map((content, idx) => ({
      chapterNumber: idx + 1,
      title: '',
      hasExplicitTitle: false,
      content,
      wordCount: countWords(content, language),
    }));

  return {
    chapters,
    detectedHeadingsCount,
    totalWords,
    usedStrategy: effectiveStrategy,
  };
}
