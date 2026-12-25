import type React from 'react';
import { Fragment, memo, useMemo } from 'react';
import { getLanguageCodeFromName, type StoryHighlight } from '../../types';
import { parseMarkdownParagraph } from '../../utils/markdown';
import { segmentText } from '../../utils/segmenter';
import { HIGHLIGHT_STYLE_MAP } from './HighlightToolbar';

interface InteractiveParagraphProps {
  paragraphText: string;
  pIdx: number;
  language: string;
  handleWordClick: (
    wordClean: string,
    fullParagraph: string,
    pIdx: number,
    wIdx: number,
  ) => void;
  isBilingual?: boolean;
  glossaryWordsSet?: Set<string>;
  savedWordsSet?: Set<string>;
  activeWordRangeInPara?: [number, number] | null;
  activeSentenceRange?: { startChar: number; endChar: number } | null;
  alignment?: 'left' | 'center' | 'right' | 'justify';
  highlights?: StoryHighlight[];
  onHighlightClick?: (
    highlight: StoryHighlight,
    position: { x: number; y: number },
  ) => void;
  idPrefix?: string;
}

function InteractiveParagraph({
  paragraphText,
  pIdx,
  language,
  handleWordClick,
  isBilingual = false,
  glossaryWordsSet,
  savedWordsSet,
  activeWordRangeInPara = null,
  activeSentenceRange = null,
  alignment = 'justify',
  highlights,
  onHighlightClick,
  idPrefix = '',
}: InteractiveParagraphProps) {
  const langCode = getLanguageCodeFromName(language);
  const isSpaceLess = [
    'thai',
    'th',
    'japanese',
    'ja',
    'chinese',
    'zh',
    'lao',
    'lo',
    'khmer',
    'km',
    'burmese',
    'my',
  ].some((c) => language.toLowerCase().includes(c) || langCode === c);

  const {
    cleanText,
    ranges,
    blockType,
    headingLevel,
    listMarker,
    isBlockquote,
    isHorizontalRule,
  } = useMemo(() => {
    return parseMarkdownParagraph(paragraphText);
  }, [paragraphText]);

  const combinedSet = useMemo(() => {
    const combined = new Set<string>();
    glossaryWordsSet?.forEach((w) => {
      combined.add(w);
    });
    savedWordsSet?.forEach((w) => {
      combined.add(w);
    });
    return combined;
  }, [glossaryWordsSet, savedWordsSet]);

  const segments = useMemo(() => {
    return segmentText(cleanText, langCode, combinedSet);
  }, [cleanText, langCode, combinedSet]);

  const segmentsWithPositions = useMemo(() => {
    let currPos = 0;
    let wordCount = 0;
    const rawSegments = segments.map((seg, idx) => {
      const startPos = currPos;
      const endPos = currPos + seg.segment.length;
      currPos = endPos;

      const matchingRange = ranges.find(
        (r) => startPos < r.end && endPos > r.start,
      );

      // Check if segment overlaps any highlight
      const matchingHighlight = highlights?.find((h) => {
        return (
          (startPos >= h.startOffset && endPos <= h.endOffset) ||
          (startPos < h.endOffset && endPos > h.startOffset)
        );
      });

      const wordIndexInPara = seg.isWordLike ? wordCount++ : -1;

      return {
        ...seg,
        index: idx,
        startPos,
        endPos,
        wordIndexInPara,
        isBold: matchingRange?.isBold,
        isItalic: matchingRange?.isItalic,
        isStrikethrough: matchingRange?.isStrikethrough,
        isCode: matchingRange?.isCode,
        highlight: matchingHighlight,
        key: `seg-${pIdx}-${idx}-${seg.segment}`,
      };
    });

    return rawSegments.map((seg, idx, arr) => {
      const prevSeg = idx > 0 ? arr[idx - 1] : null;
      const nextSeg = idx < arr.length - 1 ? arr[idx + 1] : null;

      const isHighlight = !!seg.highlight;
      const isHighlightStart =
        isHighlight &&
        (!prevSeg || prevSeg.highlight?.id !== seg.highlight?.id);
      const isHighlightEnd =
        isHighlight &&
        (!nextSeg || nextSeg.highlight?.id !== seg.highlight?.id);

      return {
        ...seg,
        isHighlightStart,
        isHighlightEnd,
      };
    });
  }, [segments, ranges, highlights, pIdx]);

  const getInlineStyleClasses = (
    isBold = false,
    isItalic = false,
    isStrikethrough = false,
    isCode = false,
  ) => {
    let classes = '';
    if (isBold) classes += ' font-bold';
    if (isItalic) classes += ' italic';
    if (isStrikethrough) classes += ' line-through opacity-80';
    if (isCode) {
      classes +=
        ' font-mono text-[0.9em] bg-tj-bg-recessed px-1 py-0.5 rounded';
    }
    return classes;
  };

  const getHighlightClassNames = (
    highlight: StoryHighlight,
    isHighlightStart: boolean,
    isHighlightEnd: boolean,
    isBold = false,
    isItalic = false,
    isStrikethrough = false,
    isCode = false,
  ) => {
    const styleConfig =
      HIGHLIGHT_STYLE_MAP[highlight.color] || HIGHLIGHT_STYLE_MAP.yellow;
    const noteBorder =
      highlight.note && highlight.note.trim() ? styleConfig.borderClass : '';

    let roundedClass = 'rounded-none';
    if (isHighlightStart && isHighlightEnd) {
      roundedClass = 'rounded-xs';
    } else if (isHighlightStart) {
      roundedClass = 'rounded-l-xs rounded-r-none';
    } else if (isHighlightEnd) {
      roundedClass = 'rounded-r-xs rounded-l-none';
    }

    let paddingClass = 'px-0';
    if (isHighlightStart && isHighlightEnd) {
      paddingClass = isSpaceLess ? 'px-0.5' : 'px-1';
    } else if (isHighlightStart) {
      paddingClass = isSpaceLess ? 'pl-0.5 pr-0' : 'pl-1 pr-0';
    } else if (isHighlightEnd) {
      paddingClass = isSpaceLess ? 'pr-0.5 pl-0' : 'pr-1 pl-0';
    }

    const baseWeight = isBold ? '' : isSpaceLess ? '' : 'font-medium';
    const inlineClasses = getInlineStyleClasses(
      isBold,
      isItalic,
      isStrikethrough,
      isCode,
    );

    return `${styleConfig.bgClass} ${noteBorder} ${roundedClass} ${paddingClass} mx-0 cursor-pointer transition select-none ${baseWeight}${inlineClasses}`;
  };

  const getWordStyle = (
    word: string,
    isActive = false,
    isBold = false,
    isItalic = false,
    highlight?: StoryHighlight,
    isHighlightStart = true,
    isHighlightEnd = true,
    isStrikethrough = false,
    isCode = false,
    isActiveStart = true,
    isActiveEnd = true,
  ) => {
    const wordClean = word.toLowerCase().trim();
    const isSaved = savedWordsSet?.has(wordClean);
    const isGlossary = glossaryWordsSet?.has(wordClean);

    const baseWeight = isBold ? '' : isSpaceLess ? '' : 'font-medium';
    const inlineClasses = getInlineStyleClasses(
      isBold,
      isItalic,
      isStrikethrough,
      isCode,
    );

    const paddingClass = isSpaceLess ? 'px-0' : 'px-1 -mx-1';

    if (isActive && highlight) {
      const highlightClasses = getHighlightClassNames(
        highlight,
        isHighlightStart,
        isHighlightEnd,
        isBold,
        isItalic,
        isStrikethrough,
        isCode,
      );
      return `${highlightClasses} underline decoration-2 decoration-tj-primary underline-offset-4`;
    }

    if (isActive) {
      const activeRoundedClass =
        isActiveStart && isActiveEnd
          ? 'rounded-xs'
          : isActiveStart
            ? 'rounded-l-xs rounded-r-none'
            : isActiveEnd
              ? 'rounded-r-xs rounded-l-none'
              : 'rounded-none';
      return `text-tj-primary dark:text-tj-primary-hover bg-tj-primary/10 dark:bg-tj-primary/20 ${activeRoundedClass} underline decoration-2 decoration-tj-primary underline-offset-4 px-0 mx-0 cursor-pointer transition ${baseWeight}${inlineClasses} select-none`;
    }

    if (highlight) {
      return getHighlightClassNames(
        highlight,
        isHighlightStart,
        isHighlightEnd,
        isBold,
        isItalic,
        isStrikethrough,
        isCode,
      );
    }
    if (isSaved) {
      return `text-amber-800 dark:text-amber-300 border-b border-amber-500/35 dark:border-amber-400/20 hover:border-amber-600 dark:hover:border-amber-400 ${paddingClass} cursor-pointer transition ${baseWeight}${inlineClasses} select-none`;
    }
    if (isGlossary) {
      return `text-tj-primary dark:text-tj-primary-hover border-b border-tj-primary-border/60 dark:border-tj-primary-border/30 hover:border-tj-primary dark:hover:border-tj-primary-hover ${paddingClass} cursor-pointer transition ${baseWeight}${inlineClasses} select-none`;
    }

    if (isSpaceLess) {
      return `hover:text-tj-primary px-0 cursor-pointer transition underline decoration-transparent hover:decoration-tj-primary-border${inlineClasses} select-none`;
    }
    return `hover:text-tj-primary px-1 -mx-1 cursor-pointer transition ${baseWeight}${inlineClasses} underline decoration-transparent hover:decoration-tj-primary-border select-none`;
  };

  let startSegIdx = -1;
  let endSegIdx = -1;

  if (activeWordRangeInPara !== null) {
    let wordIdx = 0;
    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      if (segments[sIdx].isWordLike) {
        if (wordIdx === activeWordRangeInPara[0]) {
          startSegIdx = sIdx;
        }
        if (wordIdx === activeWordRangeInPara[1]) {
          endSegIdx = sIdx;
        }
        wordIdx++;
      }
    }
  }

  const getAlignmentClass = () => {
    switch (alignment) {
      case 'left':
        return 'text-left';
      case 'center':
        return 'text-center';
      case 'right':
        return 'text-right';
      default:
        return 'text-justify';
    }
  };

  const isListItem =
    blockType === 'unordered_list_item' || blockType === 'ordered_list_item';

  const getHeadingClass = () => {
    if (!headingLevel || headingLevel <= 2) {
      return 'font-bold text-xl text-slate-800 dark:text-slate-100 mt-6 mb-3';
    }
    if (headingLevel === 3) {
      return 'font-bold text-lg text-slate-800 dark:text-slate-100 mt-5 mb-2.5';
    }
    return 'font-semibold text-base text-slate-800 dark:text-slate-100 mt-4 mb-2';
  };

  const blockClass = isBlockquote
    ? 'border-l-4 border-tj-primary pl-4 italic text-slate-700 dark:text-slate-300 font-serif my-3'
    : blockType === 'heading'
      ? getHeadingClass()
      : isListItem
        ? `${getAlignmentClass()} leading-relaxed flex-1 min-w-0`
        : `${isBilingual ? '' : 'indent-4 md:indent-6'} ${getAlignmentClass()} leading-relaxed mb-4`;

  // Partition segments into before, active sentence, and after so the active sentence
  // can be wrapped in a single continuous mark tag without awkward gaps in whitespace.
  const { beforeSegments, sentenceSegments, afterSegments } = useMemo(() => {
    if (!activeSentenceRange) {
      return {
        beforeSegments: segmentsWithPositions,
        sentenceSegments: [],
        afterSegments: [],
      };
    }

    const before: typeof segmentsWithPositions = [];
    const active: typeof segmentsWithPositions = [];
    const after: typeof segmentsWithPositions = [];

    for (const seg of segmentsWithPositions) {
      if (seg.endPos <= activeSentenceRange.startChar) {
        before.push(seg);
      } else if (seg.startPos >= activeSentenceRange.endChar) {
        after.push(seg);
      } else {
        active.push(seg);
      }
    }

    return {
      beforeSegments: before,
      sentenceSegments: active,
      afterSegments: after,
    };
  }, [segmentsWithPositions, activeSentenceRange]);

  const renderSegment = (seg: (typeof segmentsWithPositions)[0]) => {
    const isActive =
      startSegIdx !== -1 &&
      endSegIdx !== -1 &&
      seg.index >= startSegIdx &&
      seg.index <= endSegIdx;

    const handleClick = (e: React.MouseEvent) => {
      if (seg.highlight && onHighlightClick) {
        e.stopPropagation();
        onHighlightClick(seg.highlight, {
          x: e.clientX,
          y: e.clientY,
        });
        return;
      }
      if (seg.isWordLike) {
        e.stopPropagation();
        handleWordClick(seg.segment, paragraphText, pIdx, seg.wordIndexInPara);
      }
    };

    if (seg.isWordLike) {
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions: inline text span with dictionary lookup and highlight listener
        // biome-ignore lint/a11y/useKeyWithClickEvents: inline text span with dictionary lookup and highlight listener
        <span
          key={seg.key}
          data-active-word={isActive ? 'true' : undefined}
          data-paragraph-index={pIdx}
          data-word-index={seg.wordIndexInPara}
          data-highlight-id={seg.highlight?.id}
          onClick={(e) => {
            if (seg.highlight && onHighlightClick) {
              e.stopPropagation();
              onHighlightClick(seg.highlight, {
                x: e.clientX,
                y: e.clientY,
              });
              return;
            }
            e.stopPropagation();
            handleWordClick(
              seg.segment,
              paragraphText,
              pIdx,
              seg.wordIndexInPara,
            );
          }}
          className={getWordStyle(
            seg.segment,
            isActive,
            seg.isBold,
            seg.isItalic,
            seg.highlight,
            seg.isHighlightStart,
            seg.isHighlightEnd,
            seg.isStrikethrough,
            seg.isCode,
            seg.index === startSegIdx,
            seg.index === endSegIdx,
          )}
        >
          {seg.segment}
        </span>
      );
    }

    if (isActive && seg.highlight) {
      const highlightClasses = getHighlightClassNames(
        seg.highlight,
        seg.isHighlightStart,
        seg.isHighlightEnd,
        seg.isBold,
        seg.isItalic,
        seg.isStrikethrough,
        seg.isCode,
      );
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions: highlight segment click listener
        // biome-ignore lint/a11y/useKeyWithClickEvents: highlight segment click listener
        <span
          key={seg.key}
          data-paragraph-index={pIdx}
          data-highlight-id={seg.highlight.id}
          onClick={handleClick}
          className={`${highlightClasses} underline decoration-2 decoration-tj-primary underline-offset-4`}
        >
          {seg.segment}
        </span>
      );
    }

    if (isActive) {
      return (
        <span
          key={seg.key}
          className={`text-tj-primary dark:text-tj-primary-hover bg-tj-primary/10 dark:bg-tj-primary/20 rounded-none px-0 mx-0 underline decoration-2 decoration-tj-primary underline-offset-4 cursor-pointer ${seg.isBold ? '' : isSpaceLess ? '' : 'font-medium'}${getInlineStyleClasses(seg.isBold, seg.isItalic, seg.isStrikethrough, seg.isCode)} select-none`}
        >
          {seg.segment}
        </span>
      );
    }

    if (seg.highlight) {
      const highlightClasses = getHighlightClassNames(
        seg.highlight,
        seg.isHighlightStart,
        seg.isHighlightEnd,
        seg.isBold,
        seg.isItalic,
        seg.isStrikethrough,
        seg.isCode,
      );
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions: highlight segment click listener
        // biome-ignore lint/a11y/useKeyWithClickEvents: highlight segment click listener
        <span
          key={seg.key}
          data-paragraph-index={pIdx}
          data-highlight-id={seg.highlight.id}
          onClick={handleClick}
          className={highlightClasses}
        >
          {seg.segment}
        </span>
      );
    }

    if (/^\s+$/.test(seg.segment)) {
      return <Fragment key={seg.key}>{seg.segment}</Fragment>;
    }

    return (
      <span
        key={seg.key}
        className={`select-none${getInlineStyleClasses(seg.isBold, seg.isItalic, seg.isStrikethrough, seg.isCode)}`}
      >
        {seg.segment}
      </span>
    );
  };

  if (isHorizontalRule) {
    return (
      <div
        id={`${idPrefix}chapter-para-${pIdx}`}
        data-paragraph-index={pIdx}
        aria-hidden="true"
        className="my-6 flex items-center justify-center gap-3 text-tj-text-muted/50 select-none"
      >
        <span className="h-px w-10 bg-tj-border-main" />
        <span className="text-xs tracking-[0.35em]">• • •</span>
        <span className="h-px w-10 bg-tj-border-main" />
      </div>
    );
  }

  if (!cleanText.trim()) {
    return null;
  }

  const paragraphEl = (
    <p
      key={pIdx}
      id={`${idPrefix}chapter-para-${pIdx}`}
      data-paragraph-index={pIdx}
      data-active-paragraph={
        activeWordRangeInPara !== null ? 'true' : undefined
      }
      lang={langCode}
      className={`${blockClass} transition-colors duration-500`}
    >
      {beforeSegments.map(renderSegment)}
      {sentenceSegments.length > 0 && (
        <mark
          id={`${idPrefix}active-reading-sentence`}
          className="bg-[#e2ece3] dark:bg-[#28362b] text-inherit rounded-md px-1 py-0.5 transition-colors duration-300 inline"
          style={{
            boxDecorationBreak: 'clone',
            WebkitBoxDecorationBreak: 'clone',
          }}
        >
          {sentenceSegments.map(renderSegment)}
        </mark>
      )}
      {afterSegments.map(renderSegment)}
    </p>
  );

  if (isListItem) {
    return (
      <div className="flex items-baseline gap-2.5 pl-3 mb-2">
        <span
          aria-hidden="true"
          className="text-tj-text-muted select-none shrink-0 font-mono text-[0.85em]"
        >
          {blockType === 'ordered_list_item' && listMarker ? listMarker : '•'}
        </span>
        {paragraphEl}
      </div>
    );
  }

  return paragraphEl;
}

function areInteractiveParagraphPropsEqual(
  prev: InteractiveParagraphProps,
  next: InteractiveParagraphProps,
): boolean {
  if (
    prev.paragraphText !== next.paragraphText ||
    prev.pIdx !== next.pIdx ||
    prev.language !== next.language ||
    prev.handleWordClick !== next.handleWordClick ||
    prev.isBilingual !== next.isBilingual ||
    prev.glossaryWordsSet !== next.glossaryWordsSet ||
    prev.savedWordsSet !== next.savedWordsSet ||
    prev.alignment !== next.alignment ||
    prev.highlights !== next.highlights ||
    prev.onHighlightClick !== next.onHighlightClick ||
    prev.idPrefix !== next.idPrefix
  ) {
    return false;
  }

  const prevWordRange = prev.activeWordRangeInPara;
  const nextWordRange = next.activeWordRangeInPara;
  if (prevWordRange !== nextWordRange) {
    if (
      !prevWordRange ||
      !nextWordRange ||
      prevWordRange[0] !== nextWordRange[0] ||
      prevWordRange[1] !== nextWordRange[1]
    ) {
      return false;
    }
  }

  const prevSentence = prev.activeSentenceRange;
  const nextSentence = next.activeSentenceRange;
  if (prevSentence !== nextSentence) {
    if (
      !prevSentence ||
      !nextSentence ||
      prevSentence.startChar !== nextSentence.startChar ||
      prevSentence.endChar !== nextSentence.endChar
    ) {
      return false;
    }
  }

  return true;
}

export default memo(InteractiveParagraph, areInteractiveParagraphPropsEqual);
