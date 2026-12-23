import { parseMarkdownParagraph, stripMarkdown } from './markdown';
import { segmentText } from './segmenter';

export interface SentenceChunk {
  /** Unique id for keying, e.g. "p0-s0" */
  id: string;
  /** Index of the paragraph */
  pIdx: number;
  /** Index of the sentence within the paragraph */
  sIdx: number;
  /** Cleaned text for TTS to speak */
  speechText: string;
  /** Raw segment text */
  rawText: string;
  /** Start character index in the paragraph's cleanText */
  startChar: number;
  /** End character index in the paragraph's cleanText */
  endChar: number;
}

export interface ChapterSentence extends SentenceChunk {
  /** Global sequential index across all sentences in the chapter */
  globalIndex: number;
}

/**
 * Parses markdown markers (bold, italics, headers, blockquotes)
 * to get the exact clean text and character offsets matching InteractiveParagraph.
 */
export function getParagraphCleanText(rawParagraphText: string): string {
  return parseMarkdownParagraph(rawParagraphText).cleanText;
}

/**
 * Segments a paragraph's clean text into sentence chunks.
 */
export function segmentParagraphIntoSentences(
  cleanText: string,
  pIdx: number,
  langCode: string,
): SentenceChunk[] {
  if (!cleanText || !cleanText.trim()) return [];

  const chunks: SentenceChunk[] = [];

  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new Intl.Segmenter(langCode, {
        granularity: 'sentence',
      });
      const rawSegments = Array.from(segmenter.segment(cleanText));

      let sIdx = 0;
      for (const seg of rawSegments) {
        const trimmed = seg.segment.trim();
        if (!trimmed) continue;

        // Find trimmed offsets within seg.segment
        const trimStart = seg.segment.indexOf(trimmed);
        const startChar = seg.index + (trimStart >= 0 ? trimStart : 0);
        const endChar = startChar + trimmed.length;
        const speechText = stripMarkdown(trimmed);

        if (speechText) {
          chunks.push({
            id: `p${pIdx}-s${sIdx}`,
            pIdx,
            sIdx,
            speechText,
            rawText: trimmed,
            startChar,
            endChar,
          });
          sIdx++;
        }
      }

      if (chunks.length > 0) {
        return chunks;
      }
    } catch (e) {
      console.warn(
        'Intl.Segmenter sentence segmentation error, falling back to regex:',
        e,
      );
    }
  }

  // Regex fallback: split on terminal punctuation (. ! ? 。 ！？) followed by whitespace or end-of-string
  // In Thai, space can also denote clause/sentence boundaries
  const isThai = langCode === 'th' || langCode.startsWith('th-');
  const sentencePattern = isThai
    ? /([.!?。！？]+|\s{2,}|\n+)/
    : /([.!?。！？]+["'”’]?\s+|\n+)/;

  const parts = cleanText.split(sentencePattern);
  let currPos = 0;
  let accumulated = '';
  let accStart = 0;
  let sIdx = 0;

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;

    if (part.match(sentencePattern)) {
      accumulated += part;
      const trimmed = accumulated.trim();
      if (trimmed) {
        const trimOffset = accumulated.indexOf(trimmed);
        const startChar = accStart + (trimOffset >= 0 ? trimOffset : 0);
        const endChar = startChar + trimmed.length;
        const speechText = stripMarkdown(trimmed);

        if (speechText) {
          chunks.push({
            id: `p${pIdx}-s${sIdx}`,
            pIdx,
            sIdx,
            speechText,
            rawText: trimmed,
            startChar,
            endChar,
          });
          sIdx++;
        }
      }
      currPos += part.length;
      accumulated = '';
      accStart = currPos;
    } else {
      if (!accumulated) {
        accStart = currPos;
      }
      accumulated += part;
      currPos += part.length;
    }
  }

  if (accumulated.trim()) {
    const trimmed = accumulated.trim();
    const trimOffset = accumulated.indexOf(trimmed);
    const startChar = accStart + (trimOffset >= 0 ? trimOffset : 0);
    const endChar = startChar + trimmed.length;
    const speechText = stripMarkdown(trimmed);

    if (speechText) {
      chunks.push({
        id: `p${pIdx}-s${sIdx}`,
        pIdx,
        sIdx,
        speechText,
        rawText: trimmed,
        startChar,
        endChar,
      });
    }
  }

  return chunks;
}

/**
 * Builds an ordered, flattened array of all chapter sentences from effective display paragraphs.
 */
export function buildChapterSentences(
  displayParagraphs: { original: string; translation?: string }[],
  langCode: string,
): ChapterSentence[] {
  const allSentences: ChapterSentence[] = [];
  let globalIndex = 0;

  for (let pIdx = 0; pIdx < displayParagraphs.length; pIdx++) {
    const dp = displayParagraphs[pIdx];
    const cleanText = getParagraphCleanText(dp.original);
    const paraSentences = segmentParagraphIntoSentences(
      cleanText,
      pIdx,
      langCode,
    );

    for (const s of paraSentences) {
      allSentences.push({
        ...s,
        globalIndex,
      });
      globalIndex++;
    }
  }

  return allSentences;
}

/**
 * Accurately finds the global sentence index for the currently selected word or word range,
 * matching character offsets within paragraph sentence chunks, with fallback to selectedWord context.
 */
export function findSentenceIndexForSelection(
  selectedWordRange: [number, number] | null,
  selectedWord: { word: string; context?: string } | null,
  chapterWords: { word: string; pIdx: number; indexInPara: number }[],
  chapterSentences: ChapterSentence[],
  displayParagraphs: { original: string }[],
  langCode: string,
  segmentMatchingSet?: Set<string>,
): number {
  if (chapterSentences.length === 0) return 0;

  // 1. Try selectedWordRange first if valid
  if (selectedWordRange !== null) {
    const startFlatIdx = selectedWordRange[0];
    const clickedWord = chapterWords[startFlatIdx];
    if (clickedWord) {
      const pIdx = clickedWord.pIdx;
      const dp = displayParagraphs[pIdx];
      if (dp) {
        const cleanPara = getParagraphCleanText(dp.original);
        const segments = segmentText(cleanPara, langCode, segmentMatchingSet);

        let wordCount = 0;
        let wordCharOffset = 0;
        let currentOffset = 0;
        let found = false;

        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg.isWordLike) {
            if (wordCount === clickedWord.indexInPara) {
              wordCharOffset = currentOffset;
              found = true;
              break;
            }
            wordCount++;
          }
          currentOffset += seg.segment.length;
        }

        const candidateSentences = chapterSentences.filter(
          (s) => s.pIdx === pIdx,
        );
        if (candidateSentences.length > 0) {
          if (found) {
            const target = candidateSentences.find(
              (s) =>
                wordCharOffset >= s.startChar && wordCharOffset < s.endChar,
            );
            if (target) {
              return target.globalIndex;
            }
          }
          const textMatch = candidateSentences.find((s) =>
            s.rawText.toLowerCase().includes(clickedWord.word.toLowerCase()),
          );
          return textMatch?.globalIndex ?? candidateSentences[0].globalIndex;
        }
      }
    }
  }

  // 2. Fallback using selectedWord
  if (selectedWord) {
    const wordClean = selectedWord.word.trim().toLowerCase();
    let targetPIdx = -1;
    const ctx = selectedWord.context;
    if (ctx) {
      targetPIdx = displayParagraphs.findIndex((dp) => dp.original === ctx);
      if (targetPIdx === -1) {
        targetPIdx = displayParagraphs.findIndex(
          (dp) => dp.original.includes(ctx) || ctx.includes(dp.original),
        );
      }
    }
    if (targetPIdx === -1 && wordClean) {
      targetPIdx = displayParagraphs.findIndex((dp) =>
        dp.original.toLowerCase().includes(wordClean),
      );
    }

    if (targetPIdx !== -1) {
      const candidateSentences = chapterSentences.filter(
        (s) => s.pIdx === targetPIdx,
      );
      if (candidateSentences.length > 0) {
        const textMatch = candidateSentences.find((s) =>
          s.rawText.toLowerCase().includes(wordClean),
        );
        return textMatch?.globalIndex ?? candidateSentences[0].globalIndex;
      }
    }

    if (wordClean) {
      const globalMatch = chapterSentences.find((s) =>
        s.rawText.toLowerCase().includes(wordClean),
      );
      if (globalMatch) {
        return globalMatch.globalIndex;
      }
    }
  }

  return 0;
}
