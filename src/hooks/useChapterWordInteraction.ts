import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SelectedWordData } from '../components/reader/toast/types';
import type { IUser } from '../services/types';
import { useUIStore } from '../store/uiStore';
import {
  type Chapter,
  getLanguageCodeFromName,
  type HighlightColor,
  type Story,
  type StoryHighlight,
  type VocabularyTerm,
} from '../types';
import { buildApiHeaders } from '../utils/modelUtils';
import { limitContextToTenWords, segmentText } from '../utils/segmenter';
import {
  buildChapterSentences,
  type ChapterSentence,
  getParagraphCleanText,
} from '../utils/sentenceChunker';

export interface DisplayParagraph {
  original: string;
  translation?: string;
}

export interface ChapterWordItem {
  word: string;
  paragraphText: string;
  pIdx: number;
  indexInPara: number;
}

interface UseChapterWordInteractionOptions {
  story: Story;
  activeChapter: Chapter | undefined;
  activeChapterIndex: number;
  isSwapped: boolean;
  savedVocab: VocabularyTerm[];
  currentUser: IUser | null;
  customOpenRouterKey: string;
  defaultTranslationModel: string;
  addHighlight: (params: {
    chapterIndex: number;
    paragraphIndex: number;
    startOffset: number;
    endOffset: number;
    text: string;
    color: HighlightColor;
    note?: string;
  }) => Promise<StoryHighlight | null>;
  updateHighlight: (
    highlightId: string,
    updates: {
      color?: HighlightColor;
      note?: string;
      text?: string;
      startOffset?: number;
      endOffset?: number;
    },
  ) => Promise<void>;
  removeHighlight: (highlightId: string) => Promise<void>;
  getHighlightsForParagraph: (
    chapterIdx: number,
    pIdx: number,
  ) => StoryHighlight[];
  autoPlayWord: boolean;
  onPlayWord: (word: string) => void;
  onStopSpeech: () => void;
  isSpeaking: boolean;
  onShowAlert?: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  onSaveWord?: (word: VocabularyTerm) => void;
  onRemoveWord?: (wordText: string) => void;
  onNeedPreferredLanguage?: () => void;
}

export function useChapterWordInteraction({
  story,
  activeChapter,
  activeChapterIndex,
  isSwapped,
  savedVocab,
  currentUser,
  customOpenRouterKey,
  defaultTranslationModel,
  addHighlight,
  updateHighlight,
  removeHighlight,
  getHighlightsForParagraph,
  autoPlayWord,
  onPlayWord,
  onStopSpeech,
  isSpeaking,
  onShowAlert,
  onSaveWord,
  onRemoveWord,
  onNeedPreferredLanguage,
}: UseChapterWordInteractionOptions) {
  const isPreA1OrA1 = story.cefrLevel === 'Pre-A1' || story.cefrLevel === 'A1';
  const hasBilingualContent = (story.chapters ?? []).some((ch) =>
    /^\s*Translation:\s*/im.test(ch.content || ''),
  );
  const isBilingualStory =
    isPreA1OrA1 &&
    (story.sourceType !== 'imported_text' || hasBilingualContent);

  const canSwapLanguages =
    story.cefrLevel === 'A1' && Boolean(story.translationLanguage);

  const effectivePrimaryLanguage = isSwapped
    ? story.translationLanguage || story.language
    : story.language;

  const effectiveTranslationLanguage = isSwapped
    ? story.language
    : story.translationLanguage ||
      (story.language?.toLowerCase().includes('thai') ? 'English' : 'Thai');

  const displayParagraphs = useMemo<DisplayParagraph[]>(() => {
    if (!activeChapter) return [];
    const paras = activeChapter.content
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const result: DisplayParagraph[] = [];
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (p.startsWith('Translation:')) {
        if (result.length > 0) {
          result[result.length - 1].translation = p.replace(
            /^Translation:\s*/i,
            '',
          );
        } else {
          result.push({ original: p });
        }
      } else {
        result.push({ original: p });
      }
    }
    return result;
  }, [activeChapter]);

  const effectiveDisplayParagraphs = useMemo<DisplayParagraph[]>(() => {
    if (!isSwapped) return displayParagraphs;
    return displayParagraphs.map((dp) => ({
      original: dp.translation ?? dp.original,
      translation: dp.translation ? dp.original : undefined,
    }));
  }, [displayParagraphs, isSwapped]);

  const glossaryWordsSet = useMemo(() => {
    const vocab = activeChapter?.vocabulary || [];
    return new Set(vocab.map((v) => v.word.toLowerCase().trim()));
  }, [activeChapter]);

  const savedWordsSet = useMemo(() => {
    return new Set((savedVocab || []).map((v) => v.word.toLowerCase().trim()));
  }, [savedVocab]);

  const segmentMatchingSet = useMemo(() => {
    const combined = new Set<string>();
    for (const w of glossaryWordsSet) combined.add(w);
    for (const w of savedWordsSet) combined.add(w);
    return combined;
  }, [glossaryWordsSet, savedWordsSet]);

  const chapterWords = useMemo<ChapterWordItem[]>(() => {
    const words: ChapterWordItem[] = [];
    if (!activeChapter) return words;
    const targetLangCode = getLanguageCodeFromName(effectivePrimaryLanguage);

    effectiveDisplayParagraphs.forEach((dp, pIdx) => {
      let indexInPara = 0;
      const cleanPara = getParagraphCleanText(dp.original);
      const segments = segmentText(
        cleanPara,
        targetLangCode,
        segmentMatchingSet,
      );
      for (const seg of segments) {
        if (seg.isWordLike) {
          words.push({
            word: seg.segment,
            paragraphText: dp.original,
            pIdx,
            indexInPara: indexInPara++,
          });
        }
      }
    });

    return words;
  }, [
    effectiveDisplayParagraphs,
    effectivePrimaryLanguage,
    activeChapter,
    segmentMatchingSet,
  ]);

  const chapterSentences = useMemo<ChapterSentence[]>(() => {
    const langCode = getLanguageCodeFromName(effectivePrimaryLanguage);
    return buildChapterSentences(effectiveDisplayParagraphs, langCode);
  }, [effectiveDisplayParagraphs, effectivePrimaryLanguage]);

  const [selectedWord, setSelectedWord] = useState<SelectedWordData | null>(
    null,
  );
  const [selectedWordRange, setSelectedWordRange] = useState<
    [number, number] | null
  >(null);
  const [isToastExpanded, setIsToastExpanded] = useState<boolean>(false);

  const saveDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    return () => {
      if (saveDismissTimerRef.current) {
        clearTimeout(saveDismissTimerRef.current);
      }
    };
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedWord(null);
    setSelectedWordRange(null);
    setIsToastExpanded(false);
  }, []);

  useEffect(() => {
    clearSelection();
  }, [story.id, activeChapterIndex, clearSelection]);

  const getPhraseFromRange = useCallback(
    (startFlatIdx: number, endFlatIdx: number): string => {
      const startWord = chapterWords[startFlatIdx];
      const endWord = chapterWords[endFlatIdx];
      if (!startWord || !endWord || startWord.pIdx !== endWord.pIdx) return '';

      const dp = effectiveDisplayParagraphs[startWord.pIdx];
      if (!dp) return '';

      const targetLangCode = getLanguageCodeFromName(effectivePrimaryLanguage);
      const segments = segmentText(
        dp.original,
        targetLangCode,
        segmentMatchingSet,
      );

      let phrase = '';
      let wordIdx = 0;
      let started = false;
      const minParaIdx = Math.min(startWord.indexInPara, endWord.indexInPara);
      const maxParaIdx = Math.max(startWord.indexInPara, endWord.indexInPara);

      for (const seg of segments) {
        if (seg.isWordLike) {
          if (wordIdx === minParaIdx) started = true;
          if (started) phrase += seg.segment;
          if (wordIdx === maxParaIdx) break;
          wordIdx++;
        } else if (started) {
          phrase += seg.segment;
        }
      }
      return phrase;
    },
    [
      chapterWords,
      effectiveDisplayParagraphs,
      effectivePrimaryLanguage,
      segmentMatchingSet,
    ],
  );

  const updateSelectedWordForRange = useCallback(
    (startFlatIdx: number, endFlatIdx: number) => {
      const phrase = getPhraseFromRange(startFlatIdx, endFlatIdx);
      if (!phrase) return;

      if (autoPlayWord) {
        onPlayWord(phrase);
      }

      const lookupWord = phrase.toLowerCase().trim();
      const savedMatch = (savedVocab || []).find(
        (v) => v.word.toLowerCase().trim() === lookupWord,
      );
      const glossaryMatch = (activeChapter?.vocabulary || []).find(
        (v) => v.word.toLowerCase().trim() === lookupWord,
      );

      let translation = '';
      let partOfSpeech = startFlatIdx !== endFlatIdx ? 'Phrase' : 'Noun';
      let definition = '';

      const match = savedMatch || glossaryMatch;
      if (match) {
        const definitionStr = match.definition || '';
        const dashIdx = definitionStr.indexOf(' - ');
        if (dashIdx !== -1) {
          translation = definitionStr.substring(0, dashIdx).trim();
          definition = definitionStr.substring(dashIdx + 3).trim();
        } else {
          translation = definitionStr.trim();
        }
        partOfSpeech = match.partOfSpeech || partOfSpeech;
      }

      const startWord = chapterWords[startFlatIdx];
      setSelectedWord({
        word: phrase,
        context: startWord ? startWord.paragraphText : '',
        translation,
        partOfSpeech,
        definition,
        isFetching: false,
        saveSuccess: false,
      });

      if (useUIStore.getState().translationTargetLanguage === null) {
        onNeedPreferredLanguage?.();
      }
    },
    [
      activeChapter?.vocabulary,
      autoPlayWord,
      chapterWords,
      getPhraseFromRange,
      onNeedPreferredLanguage,
      onPlayWord,
      savedVocab,
    ],
  );

  const handleWordClick = useCallback(
    (
      _wordClean: string,
      _fullParagraph: string,
      pIdx: number,
      indexInPara: number,
    ) => {
      if (isSpeaking) {
        onStopSpeech();
      }

      setIsToastExpanded(false);

      const clickedFlatIdx = chapterWords.findIndex(
        (w) => w.pIdx === pIdx && w.indexInPara === indexInPara,
      );
      if (clickedFlatIdx === -1) return;

      let newRange: [number, number] | null = [clickedFlatIdx, clickedFlatIdx];

      if (selectedWordRange !== null) {
        const [start, end] = selectedWordRange;
        const startWord = chapterWords[start];
        const clickedWord = chapterWords[clickedFlatIdx];

        if (startWord && clickedWord && startWord.pIdx === clickedWord.pIdx) {
          if (clickedFlatIdx === start && clickedFlatIdx === end) {
            const activeWord = chapterWords[clickedFlatIdx];
            if (activeWord) onPlayWord(activeWord.word);
            return;
          }
          if (clickedFlatIdx === start) {
            const updated: [number, number] = [start + 1, end];
            setSelectedWordRange(updated);
            updateSelectedWordForRange(updated[0], updated[1]);
            return;
          }
          if (clickedFlatIdx === end) {
            const updated: [number, number] = [start, end - 1];
            setSelectedWordRange(updated);
            updateSelectedWordForRange(updated[0], updated[1]);
            return;
          }
          if (clickedFlatIdx > start && clickedFlatIdx < end) {
            const updated: [number, number] = [clickedFlatIdx, clickedFlatIdx];
            setSelectedWordRange(updated);
            updateSelectedWordForRange(updated[0], updated[1]);
            return;
          }

          const proposedStart = Math.min(start, clickedFlatIdx);
          const proposedEnd = Math.max(end, clickedFlatIdx);
          if (proposedEnd - proposedStart + 1 <= 50) {
            newRange = [proposedStart, proposedEnd];
          }
        }
      }

      setSelectedWordRange(newRange);
      if (newRange) {
        updateSelectedWordForRange(newRange[0], newRange[1]);
      }
    },
    [
      chapterWords,
      isSpeaking,
      onPlayWord,
      onStopSpeech,
      selectedWordRange,
      updateSelectedWordForRange,
    ],
  );

  const handleNavigateNext = useCallback(() => {
    if (
      selectedWordRange !== null &&
      selectedWordRange[1] < chapterWords.length - 1
    ) {
      const nextIdx = selectedWordRange[1] + 1;
      const newRange: [number, number] = [nextIdx, nextIdx];
      setSelectedWordRange(newRange);
      updateSelectedWordForRange(newRange[0], newRange[1]);
    }
  }, [chapterWords.length, selectedWordRange, updateSelectedWordForRange]);

  const handleNavigatePrev = useCallback(() => {
    if (selectedWordRange !== null && selectedWordRange[0] > 0) {
      const prevIdx = selectedWordRange[0] - 1;
      const newRange: [number, number] = [prevIdx, prevIdx];
      setSelectedWordRange(newRange);
      updateSelectedWordForRange(newRange[0], newRange[1]);
    }
  }, [selectedWordRange, updateSelectedWordForRange]);

  const canShrinkRight =
    selectedWordRange !== null && selectedWordRange[0] < selectedWordRange[1];

  const canExtendRight =
    selectedWordRange !== null &&
    selectedWordRange[1] >= 0 &&
    selectedWordRange[1] < chapterWords.length - 1 &&
    chapterWords[selectedWordRange[1] + 1]?.pIdx ===
      chapterWords[selectedWordRange[1]]?.pIdx &&
    selectedWordRange[1] + 1 - selectedWordRange[0] + 1 <= 50;

  const handleShrinkRight = useCallback(() => {
    if (canShrinkRight && selectedWordRange) {
      const newRange: [number, number] = [
        selectedWordRange[0],
        selectedWordRange[1] - 1,
      ];
      setSelectedWordRange(newRange);
      updateSelectedWordForRange(newRange[0], newRange[1]);
    }
  }, [canShrinkRight, selectedWordRange, updateSelectedWordForRange]);

  const handleExtendRight = useCallback(() => {
    if (canExtendRight && selectedWordRange) {
      const newRange: [number, number] = [
        selectedWordRange[0],
        selectedWordRange[1] + 1,
      ];
      setSelectedWordRange(newRange);
      updateSelectedWordForRange(newRange[0], newRange[1]);
    }
  }, [canExtendRight, selectedWordRange, updateSelectedWordForRange]);

  const getOffsetsForWordRange = useCallback(
    (
      startFlatIdx: number,
      endFlatIdx: number,
    ): { startOffset: number; endOffset: number } | null => {
      const startWord = chapterWords[startFlatIdx];
      const endWord = chapterWords[endFlatIdx];
      if (!startWord || !endWord || startWord.pIdx !== endWord.pIdx) {
        return null;
      }

      const dp = effectiveDisplayParagraphs[startWord.pIdx];
      if (!dp) return null;

      const targetLangCode = getLanguageCodeFromName(effectivePrimaryLanguage);
      const cleanPara = getParagraphCleanText(dp.original);
      const segments = segmentText(
        cleanPara,
        targetLangCode,
        segmentMatchingSet,
      );

      const minParaIdx = Math.min(startWord.indexInPara, endWord.indexInPara);
      const maxParaIdx = Math.max(startWord.indexInPara, endWord.indexInPara);

      let wordIdx = 0;
      let currPos = 0;
      let startOffset = 0;
      let endOffset = dp.original.length;
      let foundStart = false;

      for (const seg of segments) {
        const segLen = seg.segment.length;
        if (seg.isWordLike) {
          if (wordIdx === minParaIdx && !foundStart) {
            startOffset = currPos;
            foundStart = true;
          }
          if (wordIdx === maxParaIdx) {
            endOffset = currPos + segLen;
            break;
          }
          wordIdx++;
        }
        currPos += segLen;
      }

      return { startOffset, endOffset };
    },
    [
      chapterWords,
      effectiveDisplayParagraphs,
      effectivePrimaryLanguage,
      segmentMatchingSet,
    ],
  );

  const activeHighlightForToast = useMemo<StoryHighlight | null>(() => {
    if (!selectedWordRange) return null;
    const offsets = getOffsetsForWordRange(
      selectedWordRange[0],
      selectedWordRange[1],
    );
    if (!offsets) return null;
    const pIdx = chapterWords[selectedWordRange[0]]?.pIdx;
    if (pIdx === undefined) return null;

    const paraHighlights = getHighlightsForParagraph(activeChapterIndex, pIdx);
    return (
      paraHighlights.find(
        (h) =>
          (offsets.startOffset >= h.startOffset &&
            offsets.endOffset <= h.endOffset) ||
          (h.startOffset >= offsets.startOffset &&
            h.endOffset <= offsets.endOffset) ||
          (offsets.startOffset < h.endOffset &&
            offsets.endOffset > h.startOffset),
      ) || null
    );
  }, [
    activeChapterIndex,
    chapterWords,
    getHighlightsForParagraph,
    getOffsetsForWordRange,
    selectedWordRange,
  ]);

  const handleToastHighlightColor = useCallback(
    (color: HighlightColor) => {
      if (!selectedWordRange || !selectedWord) return;
      const offsets = getOffsetsForWordRange(
        selectedWordRange[0],
        selectedWordRange[1],
      );
      if (!offsets) return;
      const pIdx = chapterWords[selectedWordRange[0]]?.pIdx;
      if (pIdx === undefined) return;

      if (activeHighlightForToast?.id) {
        void updateHighlight(activeHighlightForToast.id, {
          color,
          startOffset: offsets.startOffset,
          endOffset: offsets.endOffset,
          text: selectedWord.word,
        });
      } else {
        void addHighlight({
          text: selectedWord.word,
          chapterIndex: activeChapterIndex,
          paragraphIndex: pIdx,
          startOffset: offsets.startOffset,
          endOffset: offsets.endOffset,
          color,
        });
      }
    },
    [
      activeChapterIndex,
      activeHighlightForToast,
      addHighlight,
      chapterWords,
      getOffsetsForWordRange,
      selectedWord,
      selectedWordRange,
      updateHighlight,
    ],
  );

  const handleToastHighlightNote = useCallback(
    (note: string) => {
      if (!selectedWordRange || !selectedWord) return;
      const offsets = getOffsetsForWordRange(
        selectedWordRange[0],
        selectedWordRange[1],
      );
      if (!offsets) return;
      const pIdx = chapterWords[selectedWordRange[0]]?.pIdx;
      if (pIdx === undefined) return;

      if (activeHighlightForToast?.id) {
        void updateHighlight(activeHighlightForToast.id, { note });
      } else {
        void addHighlight({
          text: selectedWord.word,
          chapterIndex: activeChapterIndex,
          paragraphIndex: pIdx,
          startOffset: offsets.startOffset,
          endOffset: offsets.endOffset,
          color: 'yellow',
          note,
        });
      }
    },
    [
      activeChapterIndex,
      activeHighlightForToast,
      addHighlight,
      chapterWords,
      getOffsetsForWordRange,
      selectedWord,
      selectedWordRange,
      updateHighlight,
    ],
  );

  const handleToastDeleteHighlight = useCallback(() => {
    if (activeHighlightForToast?.id) {
      void removeHighlight(activeHighlightForToast.id);
    }
  }, [activeHighlightForToast, removeHighlight]);

  const handleHighlightClick = useCallback(
    (highlight: StoryHighlight) => {
      const pIdx = highlight.paragraphIndex;
      const dp = effectiveDisplayParagraphs[pIdx];
      if (!dp) return;

      const targetLangCode = getLanguageCodeFromName(effectivePrimaryLanguage);
      const segments = segmentText(
        dp.original,
        targetLangCode,
        segmentMatchingSet,
      );

      const matchingWords = chapterWords
        .map((w, idx) => ({ ...w, flatIdx: idx }))
        .filter((w) => w.pIdx === pIdx);

      let currPos = 0;
      let wordIdx = 0;
      const wordSpans: {
        flatIdx: number;
        startPos: number;
        endPos: number;
      }[] = [];

      for (const seg of segments) {
        const start = currPos;
        const end = currPos + seg.segment.length;
        currPos = end;
        if (seg.isWordLike) {
          const found = matchingWords.find((mw) => mw.indexInPara === wordIdx);
          if (found) {
            wordSpans.push({
              flatIdx: found.flatIdx,
              startPos: start,
              endPos: end,
            });
          }
          wordIdx++;
        }
      }

      const overlapping = wordSpans.filter(
        (ws) =>
          ws.startPos < highlight.endOffset &&
          ws.endPos > highlight.startOffset,
      );

      if (overlapping.length > 0) {
        const firstFlatIdx = overlapping[0].flatIdx;
        const lastFlatIdx = overlapping[overlapping.length - 1].flatIdx;
        setSelectedWordRange([firstFlatIdx, lastFlatIdx]);
        setIsToastExpanded(true);
        updateSelectedWordForRange(firstFlatIdx, lastFlatIdx);
      } else {
        if (autoPlayWord) onPlayWord(highlight.text);
        setIsToastExpanded(true);
        setSelectedWord({
          word: highlight.text,
          context: dp.original,
          translation: '',
          partOfSpeech: 'Phrase',
          definition: '',
          isFetching: false,
          saveSuccess: false,
        });
      }
    },
    [
      autoPlayWord,
      chapterWords,
      effectiveDisplayParagraphs,
      effectivePrimaryLanguage,
      onPlayWord,
      segmentMatchingSet,
      updateSelectedWordForRange,
    ],
  );

  const handleTextSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      return;
    }
    const text = selection.toString().trim();
    if (!text) return;

    const range = selection.getRangeAt(0);
    const startNode = range.startContainer;
    const paraEl =
      startNode instanceof HTMLElement
        ? startNode.closest('p[data-paragraph-index]')
        : startNode?.parentElement?.closest('p[data-paragraph-index]');

    if (!paraEl) return;
    const pIdxStr = paraEl.getAttribute('data-paragraph-index');
    if (pIdxStr === null) return;
    const pIdx = parseInt(pIdxStr, 10);
    const dp = effectiveDisplayParagraphs[pIdx];
    if (!dp) return;

    const matchingWords = chapterWords
      .map((w, idx) => ({ ...w, flatIdx: idx }))
      .filter((w) => w.pIdx === pIdx);

    const paraText = paraEl.textContent || '';
    let startOffset = 0;
    if (paraEl.contains(range.startContainer)) {
      const preRange = document.createRange();
      preRange.selectNodeContents(paraEl);
      preRange.setEnd(range.startContainer, range.startOffset);
      startOffset = preRange.toString().length;
    }
    const endOffset = startOffset + range.toString().length;

    const wordSpans: { flatIdx: number; startPos: number; endPos: number }[] =
      [];
    let searchPos = 0;
    for (const mw of matchingWords) {
      const idx = paraText.indexOf(mw.word, searchPos);
      if (idx !== -1) {
        const start = idx;
        const end = idx + mw.word.length;
        wordSpans.push({ flatIdx: mw.flatIdx, startPos: start, endPos: end });
        searchPos = end;
      }
    }

    const overlapping = wordSpans.filter(
      (ws) => ws.startPos < endOffset && ws.endPos > startOffset,
    );

    if (overlapping.length > 0) {
      const firstFlatIdx = overlapping[0].flatIdx;
      const lastFlatIdx = overlapping[overlapping.length - 1].flatIdx;
      setSelectedWordRange([firstFlatIdx, lastFlatIdx]);
      setIsToastExpanded(true);
      updateSelectedWordForRange(firstFlatIdx, lastFlatIdx);
    } else {
      if (autoPlayWord) onPlayWord(text);
      setIsToastExpanded(true);
      setSelectedWord({
        word: text,
        context: dp.original,
        translation: '',
        partOfSpeech: 'Phrase',
        definition: '',
        isFetching: false,
        saveSuccess: false,
      });
    }
  }, [
    autoPlayWord,
    chapterWords,
    effectiveDisplayParagraphs,
    onPlayWord,
    updateSelectedWordForRange,
  ]);

  const handleFetchTranslation = useCallback(
    async (targetLangOverride?: string) => {
      if (!selectedWord) return;

      if (!currentUser) {
        onShowAlert?.(
          'Sign In Required',
          'Please sign in to translate words on-the-fly and save them to your vocabulary builder list.',
          'warning',
        );
        return;
      }

      setSelectedWord((prev) => (prev ? { ...prev, isFetching: true } : null));

      try {
        const headers = buildApiHeaders(customOpenRouterKey);
        const resolvedTargetLanguage =
          typeof targetLangOverride === 'string' && targetLangOverride.trim()
            ? targetLangOverride
            : useUIStore.getState().translationTargetLanguage || 'English';

        const response = await fetch('/api/translate', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            word: selectedWord.word,
            language: effectivePrimaryLanguage,
            context: selectedWord.context,
            targetLanguage: resolvedTargetLanguage,
            model: defaultTranslationModel || '~z-ai/glm-flash-latest',
            userId: currentUser.uid,
            userEmail: currentUser.email,
          }),
        });

        if (response.status === 429) {
          onShowAlert?.(
            'Rate Limit Exceeded',
            'You are looking up words too quickly. Please slow down and try again in a moment.',
            'warning',
          );
          throw new Error('Rate limit exceeded');
        }

        if (!response.ok) {
          throw new Error('Fallback translating details.');
        }

        const data = await response.json();
        setSelectedWord((prev) =>
          prev
            ? {
                ...prev,
                translation: data.translation || '',
                partOfSpeech: data.partOfSpeech || 'Noun',
                definition: data.definition || '',
                isFetching: false,
              }
            : null,
        );
      } catch (err) {
        console.error(err);
        setSelectedWord((prev) =>
          prev
            ? { ...prev, isFetching: false, translation: 'Manual Translate' }
            : null,
        );
      }
    },
    [
      currentUser,
      customOpenRouterKey,
      defaultTranslationModel,
      effectivePrimaryLanguage,
      onShowAlert,
      selectedWord,
    ],
  );

  const handleSaveWordRecord = useCallback(() => {
    if (!selectedWord || !onSaveWord) return;
    if (!selectedWord.translation.trim()) {
      onShowAlert?.(
        'Translation Required',
        'Please enter or fetch a translation before saving.',
        'warning',
      );
      return;
    }

    const langCode = getLanguageCodeFromName(effectivePrimaryLanguage);
    const smartContext = limitContextToTenWords(
      selectedWord.context,
      selectedWord.word,
      langCode,
    );

    const newVocab: VocabularyTerm = {
      word: selectedWord.word,
      partOfSpeech: selectedWord.partOfSpeech,
      definition: `${selectedWord.translation} ${selectedWord.definition ? `- ${selectedWord.definition}` : ''}`,
      contextSentence: smartContext,
      language: effectivePrimaryLanguage,
    };

    onSaveWord(newVocab);
    setSelectedWord((prev) => (prev ? { ...prev, saveSuccess: true } : null));

    if (saveDismissTimerRef.current) {
      clearTimeout(saveDismissTimerRef.current);
    }
    saveDismissTimerRef.current = setTimeout(() => {
      setSelectedWord(null);
      saveDismissTimerRef.current = null;
    }, 1500);
  }, [effectivePrimaryLanguage, onSaveWord, onShowAlert, selectedWord]);

  const isSelectedWordSaved = useMemo(() => {
    if (!selectedWord) return false;
    return savedWordsSet.has(selectedWord.word.toLowerCase().trim());
  }, [selectedWord, savedWordsSet]);

  const handleRemoveWordRecord = useCallback(() => {
    if (!selectedWord || !onRemoveWord) return;
    onRemoveWord(selectedWord.word);
    clearSelection();
  }, [clearSelection, onRemoveWord, selectedWord]);

  return {
    isPreA1OrA1,
    isBilingualStory,
    canSwapLanguages,
    effectivePrimaryLanguage,
    effectiveTranslationLanguage,
    displayParagraphs,
    effectiveDisplayParagraphs,
    glossaryWordsSet,
    savedWordsSet,
    segmentMatchingSet,
    chapterWords,
    chapterSentences,
    selectedWord,
    setSelectedWord,
    selectedWordRange,
    setSelectedWordRange,
    isToastExpanded,
    setIsToastExpanded,
    handleWordClick,
    handleTextSelection,
    handleHighlightClick,
    handleNavigatePrev,
    handleNavigateNext,
    canShrinkRight,
    canExtendRight,
    handleShrinkRight,
    handleExtendRight,
    activeHighlightForToast,
    handleToastHighlightColor,
    handleToastHighlightNote,
    handleToastDeleteHighlight,
    handleFetchTranslation,
    handleSaveWordRecord,
    handleRemoveWordRecord,
    isSelectedWordSaved,
    clearSelection,
  };
}
