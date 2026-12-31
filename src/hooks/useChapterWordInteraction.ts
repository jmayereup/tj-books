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
import { PARAGRAPH_SPLIT_REGEX } from '../utils/markdown';
import { buildApiHeaders } from '../utils/modelUtils';
import { limitContextToTenWords, segmentText } from '../utils/segmenter';
import {
  buildChapterSentences,
  type ChapterSentence,
  getParagraphCleanText,
} from '../utils/sentenceChunker';
import type { NativeSelectionPayload } from './useNativeTextSelection';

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
  isOnline?: boolean;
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
  isOnline = true,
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
      .split(PARAGRAPH_SPLIT_REGEX)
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
            paragraphText: cleanPara,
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

  const [selectedWord, setSelectedWordState] =
    useState<SelectedWordData | null>(null);
  const [selectedWordRange, setSelectedWordRange] = useState<
    [number, number] | null
  >(null);
  const [selectionSource, setSelectionSource] = useState<
    'tap' | 'native' | null
  >(null);
  const [nativeSelectionOffsets, setNativeSelectionOffsets] = useState<{
    pIdx: number;
    startOffset: number;
    endOffset: number;
    text: string;
  } | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);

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
    if (saveDismissTimerRef.current) {
      clearTimeout(saveDismissTimerRef.current);
      saveDismissTimerRef.current = null;
    }
    setSelectedWordState(null);
    setSelectedWordRange(null);
    setSelectionSource(null);
    setNativeSelectionOffsets(null);
    setIsDrawerOpen(false);
  }, []);

  const closeSelection = useCallback(() => {
    if (selectionSource === 'native' && typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
    clearSelection();
  }, [clearSelection, selectionSource]);

  const preserveSelectionForEdit = useCallback(() => {
    setSelectionSource((prev) => (prev === 'native' ? 'tap' : prev));
  }, []);

  const setSelectedWord = useCallback(
    (word: SelectedWordData | null) => {
      if (word === null) {
        clearSelection();
      } else {
        setSelectedWordState(word);
      }
    },
    [clearSelection],
  );

  // Defensive sync: selection range can never remain highlighted without selectedWord
  useEffect(() => {
    if (selectedWord === null && selectedWordRange !== null) {
      clearSelection();
    }
  }, [selectedWord, selectedWordRange, clearSelection]);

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
      const cleanPara = getParagraphCleanText(dp.original);
      const segments = segmentText(
        cleanPara,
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

  const findFlatIndex = useCallback(
    (pIdx: number, wordIdxInPara: number): number => {
      return chapterWords.findIndex(
        (w) => w.pIdx === pIdx && w.indexInPara === wordIdxInPara,
      );
    },
    [chapterWords],
  );

  const lookupWordMetadata = useCallback(
    (phrase: string, isPhrase: boolean) => {
      const lookupWord = phrase.replace(/\s+/g, ' ').trim().toLowerCase();
      const savedMatch = (savedVocab || []).find(
        (v) => v.word.replace(/\s+/g, ' ').trim().toLowerCase() === lookupWord,
      );
      const glossaryMatch = (activeChapter?.vocabulary || []).find(
        (v) => v.word.replace(/\s+/g, ' ').trim().toLowerCase() === lookupWord,
      );

      let translation = '';
      let partOfSpeech = isPhrase ? 'Phrase' : 'Noun';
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

      return { translation, partOfSpeech, definition };
    },
    [activeChapter?.vocabulary, savedVocab],
  );

  const buildSelectedWordData = useCallback(
    (startFlatIdx: number, endFlatIdx: number): SelectedWordData | null => {
      const phrase = getPhraseFromRange(startFlatIdx, endFlatIdx);
      if (!phrase) return null;

      const { translation, partOfSpeech, definition } = lookupWordMetadata(
        phrase,
        startFlatIdx !== endFlatIdx,
      );

      const startWord = chapterWords[startFlatIdx];
      return {
        word: phrase,
        context: startWord ? startWord.paragraphText : '',
        translation,
        partOfSpeech,
        definition,
        isFetching: false,
        saveSuccess: false,
      };
    },
    [chapterWords, getPhraseFromRange, lookupWordMetadata],
  );

  const updateSelectedWordForRange = useCallback(
    (startFlatIdx: number, endFlatIdx: number, opts?: { play?: boolean }) => {
      const data = buildSelectedWordData(startFlatIdx, endFlatIdx);
      if (!data) return;

      if (opts?.play !== false && autoPlayWord) {
        onPlayWord(data.word);
      }

      setSelectedWordState(data);
    },
    [autoPlayWord, buildSelectedWordData, onPlayWord],
  );

  const findOverlappingWordRange = useCallback(
    (
      pIdx: number,
      startOffset: number,
      endOffset: number,
    ): [number, number] | null => {
      const dp = effectiveDisplayParagraphs[pIdx];
      if (!dp) return null;

      const targetLangCode = getLanguageCodeFromName(effectivePrimaryLanguage);
      const cleanPara = getParagraphCleanText(dp.original);
      const segments = segmentText(
        cleanPara,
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
        (ws) => ws.startPos < endOffset && ws.endPos > startOffset,
      );
      if (overlapping.length === 0) return null;
      return [
        overlapping[0].flatIdx,
        overlapping[overlapping.length - 1].flatIdx,
      ];
    },
    [
      chapterWords,
      effectiveDisplayParagraphs,
      effectivePrimaryLanguage,
      segmentMatchingSet,
    ],
  );

  const handleWordClick = useCallback(
    (
      _wordClean: string,
      _fullParagraph: string,
      pIdx: number,
      indexInPara: number,
    ) => {
      const sel = typeof window !== 'undefined' ? window.getSelection() : null;
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

      if (isSpeaking) {
        onStopSpeech();
      }

      const clickedFlatIdx = findFlatIndex(pIdx, indexInPara);
      if (clickedFlatIdx === -1) return;

      if (
        selectionSource === 'tap' &&
        selectedWordRange !== null &&
        selectedWordRange[0] === clickedFlatIdx &&
        selectedWordRange[1] === clickedFlatIdx
      ) {
        const activeWord = chapterWords[clickedFlatIdx];
        if (activeWord) onPlayWord(activeWord.word);
        return;
      }

      setSelectionSource('tap');
      setNativeSelectionOffsets(null);
      setIsDrawerOpen(false);
      setSelectedWordRange([clickedFlatIdx, clickedFlatIdx]);
      updateSelectedWordForRange(clickedFlatIdx, clickedFlatIdx);
    },
    [
      chapterWords,
      findFlatIndex,
      isSpeaking,
      onPlayWord,
      onStopSpeech,
      selectedWordRange,
      selectionSource,
      updateSelectedWordForRange,
    ],
  );

  const handleNativeSelection = useCallback(
    (payload: NativeSelectionPayload) => {
      setSelectionSource('native');
      setIsDrawerOpen(false);

      let isPhrase = /\s/.test(payload.text.trim());
      if (
        payload.pIdx !== null &&
        payload.startOffset !== null &&
        payload.endOffset !== null
      ) {
        setNativeSelectionOffsets({
          pIdx: payload.pIdx,
          startOffset: payload.startOffset,
          endOffset: payload.endOffset,
          text: payload.text,
        });
        const range = findOverlappingWordRange(
          payload.pIdx,
          payload.startOffset,
          payload.endOffset,
        );
        setSelectedWordRange(range);
        if (range) {
          isPhrase = range[0] !== range[1];
        }
      } else {
        setNativeSelectionOffsets(null);
        setSelectedWordRange(null);
      }

      const { translation, partOfSpeech, definition } = lookupWordMetadata(
        payload.text,
        isPhrase,
      );
      setSelectedWordState({
        word: payload.text,
        context: payload.paragraphText,
        translation,
        partOfSpeech,
        definition,
        isFetching: false,
        saveSuccess: false,
      });
    },
    [findOverlappingWordRange, lookupWordMetadata],
  );

  const handleNavigateNext = useCallback(() => {
    if (
      selectedWordRange !== null &&
      selectedWordRange[1] < chapterWords.length - 1
    ) {
      const nextIdx = selectedWordRange[1] + 1;
      setSelectedWordRange([nextIdx, nextIdx]);
      updateSelectedWordForRange(nextIdx, nextIdx);
    }
  }, [chapterWords.length, selectedWordRange, updateSelectedWordForRange]);

  const handleNavigatePrev = useCallback(() => {
    if (selectedWordRange !== null && selectedWordRange[0] > 0) {
      const prevIdx = selectedWordRange[0] - 1;
      setSelectedWordRange([prevIdx, prevIdx]);
      updateSelectedWordForRange(prevIdx, prevIdx);
    }
  }, [selectedWordRange, updateSelectedWordForRange]);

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

  const activeHighlightOffsets = useMemo<{
    pIdx: number;
    startOffset: number;
    endOffset: number;
  } | null>(() => {
    if (nativeSelectionOffsets) {
      return {
        pIdx: nativeSelectionOffsets.pIdx,
        startOffset: nativeSelectionOffsets.startOffset,
        endOffset: nativeSelectionOffsets.endOffset,
      };
    }
    if (!selectedWordRange) return null;
    const offsets = getOffsetsForWordRange(
      selectedWordRange[0],
      selectedWordRange[1],
    );
    if (!offsets) return null;
    const pIdx = chapterWords[selectedWordRange[0]]?.pIdx;
    if (pIdx === undefined) return null;
    return {
      pIdx,
      startOffset: offsets.startOffset,
      endOffset: offsets.endOffset,
    };
  }, [
    chapterWords,
    getOffsetsForWordRange,
    nativeSelectionOffsets,
    selectedWordRange,
  ]);

  const canHighlight = Boolean(activeHighlightOffsets);

  const activeHighlightForToast = useMemo<StoryHighlight | null>(() => {
    if (!activeHighlightOffsets) return null;

    const paraHighlights = getHighlightsForParagraph(
      activeChapterIndex,
      activeHighlightOffsets.pIdx,
    );
    return (
      paraHighlights.find(
        (h) =>
          (activeHighlightOffsets.startOffset >= h.startOffset &&
            activeHighlightOffsets.endOffset <= h.endOffset) ||
          (h.startOffset >= activeHighlightOffsets.startOffset &&
            h.endOffset <= activeHighlightOffsets.endOffset) ||
          (activeHighlightOffsets.startOffset < h.endOffset &&
            activeHighlightOffsets.endOffset > h.startOffset),
      ) || null
    );
  }, [activeChapterIndex, activeHighlightOffsets, getHighlightsForParagraph]);

  const handleToastHighlightColor = useCallback(
    (color: HighlightColor) => {
      if (!activeHighlightOffsets || !selectedWord) return;

      if (activeHighlightForToast?.id) {
        void updateHighlight(activeHighlightForToast.id, {
          color,
          startOffset: activeHighlightOffsets.startOffset,
          endOffset: activeHighlightOffsets.endOffset,
          text: selectedWord.word,
        });
      } else {
        void addHighlight({
          text: selectedWord.word,
          chapterIndex: activeChapterIndex,
          paragraphIndex: activeHighlightOffsets.pIdx,
          startOffset: activeHighlightOffsets.startOffset,
          endOffset: activeHighlightOffsets.endOffset,
          color,
        });
      }

      if (selectionSource === 'native') {
        setSelectionSource('tap');
        if (typeof window !== 'undefined') {
          window.getSelection()?.removeAllRanges();
        }
      }
    },
    [
      activeChapterIndex,
      activeHighlightForToast,
      activeHighlightOffsets,
      addHighlight,
      selectedWord,
      selectionSource,
      updateHighlight,
    ],
  );

  const handleToastHighlightNote = useCallback(
    (note: string) => {
      if (!activeHighlightOffsets || !selectedWord) return;

      if (activeHighlightForToast?.id) {
        void updateHighlight(activeHighlightForToast.id, { note });
      } else {
        void addHighlight({
          text: selectedWord.word,
          chapterIndex: activeChapterIndex,
          paragraphIndex: activeHighlightOffsets.pIdx,
          startOffset: activeHighlightOffsets.startOffset,
          endOffset: activeHighlightOffsets.endOffset,
          color: 'yellow',
          note,
        });
      }

      if (selectionSource === 'native') {
        setSelectionSource('tap');
        if (typeof window !== 'undefined') {
          window.getSelection()?.removeAllRanges();
        }
      }
    },
    [
      activeChapterIndex,
      activeHighlightForToast,
      activeHighlightOffsets,
      addHighlight,
      selectedWord,
      selectionSource,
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
      const sel = typeof window !== 'undefined' ? window.getSelection() : null;
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) return;

      const pIdx = highlight.paragraphIndex;
      const dp = effectiveDisplayParagraphs[pIdx];
      if (!dp) return;

      const cleanPara = getParagraphCleanText(dp.original);
      const overlappingRange = findOverlappingWordRange(
        pIdx,
        highlight.startOffset,
        highlight.endOffset,
      );

      setSelectionSource('tap');
      setNativeSelectionOffsets({
        pIdx: highlight.paragraphIndex,
        startOffset: highlight.startOffset,
        endOffset: highlight.endOffset,
        text: highlight.text,
      });
      setIsDrawerOpen(false);
      setSelectedWordRange(overlappingRange);

      if (overlappingRange) {
        const snappedData = buildSelectedWordData(
          overlappingRange[0],
          overlappingRange[1],
        );
        if (snappedData && snappedData.word === highlight.text) {
          setSelectedWordState(snappedData);
          return;
        }
      }

      const { translation, partOfSpeech, definition } = lookupWordMetadata(
        highlight.text,
        /\s/.test(highlight.text.trim()) ||
          Boolean(
            overlappingRange && overlappingRange[0] !== overlappingRange[1],
          ),
      );
      setSelectedWordState({
        word: highlight.text,
        context: cleanPara,
        translation,
        partOfSpeech,
        definition,
        isFetching: false,
        saveSuccess: false,
      });
    },
    [
      buildSelectedWordData,
      effectiveDisplayParagraphs,
      findOverlappingWordRange,
      lookupWordMetadata,
    ],
  );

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

      const targetWord = selectedWord.word;

      setSelectedWordState((prev) =>
        prev ? { ...prev, isFetching: true } : null,
      );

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
            word: targetWord,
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
        setSelectedWordState((prev) =>
          prev && prev.word === targetWord
            ? {
                ...prev,
                translation: data.translation || '',
                partOfSpeech: data.partOfSpeech || 'Noun',
                definition: data.definition || '',
                isFetching: false,
              }
            : prev,
        );
      } catch (err) {
        console.error(err);
        setSelectedWordState((prev) =>
          prev && prev.word === targetWord
            ? { ...prev, isFetching: false, translation: 'Manual Translate' }
            : prev,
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

  const openTranslationDrawer = useCallback(
    (opts?: { autoFetch?: boolean }) => {
      if (selectionSource === 'native') {
        setSelectionSource('tap');
        if (typeof window !== 'undefined') {
          window.getSelection()?.removeAllRanges();
        }
      }
      setIsDrawerOpen(true);
      if (
        opts?.autoFetch !== false &&
        selectedWord &&
        !selectedWord.translation.trim() &&
        currentUser &&
        isOnline
      ) {
        if (useUIStore.getState().translationTargetLanguage === null) {
          onNeedPreferredLanguage?.();
        } else {
          void handleFetchTranslation();
        }
      }
    },
    [
      currentUser,
      handleFetchTranslation,
      isOnline,
      onNeedPreferredLanguage,
      selectedWord,
      selectionSource,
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

    const normalizedWord = selectedWord.word.replace(/\s+/g, ' ').trim();
    if (!normalizedWord) return;

    const langCode = getLanguageCodeFromName(effectivePrimaryLanguage);
    const smartContext = limitContextToTenWords(
      selectedWord.context,
      normalizedWord,
      langCode,
    );

    const newVocab: VocabularyTerm = {
      word: normalizedWord,
      partOfSpeech: selectedWord.partOfSpeech,
      definition: `${selectedWord.translation} ${selectedWord.definition ? `- ${selectedWord.definition}` : ''}`,
      contextSentence: smartContext,
      language: effectivePrimaryLanguage,
    };

    onSaveWord(newVocab);
    setSelectedWordState((prev) =>
      prev ? { ...prev, saveSuccess: true } : null,
    );

    if (saveDismissTimerRef.current) {
      clearTimeout(saveDismissTimerRef.current);
    }
    saveDismissTimerRef.current = setTimeout(() => {
      clearSelection();
      saveDismissTimerRef.current = null;
    }, 1500);
  }, [
    clearSelection,
    effectivePrimaryLanguage,
    onSaveWord,
    onShowAlert,
    selectedWord,
  ]);

  const isSelectedWordSaved = useMemo(() => {
    if (!selectedWord) return false;
    return savedWordsSet.has(
      selectedWord.word.replace(/\s+/g, ' ').trim().toLowerCase(),
    );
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
    selectionSource,
    canHighlight,
    isDrawerOpen,
    setIsDrawerOpen,
    openTranslationDrawer,
    getPhraseFromRange,
    handleWordClick,
    handleNativeSelection,
    handleHighlightClick,
    handleNavigatePrev,
    handleNavigateNext,
    activeHighlightForToast,
    handleToastHighlightColor,
    handleToastHighlightNote,
    handleToastDeleteHighlight,
    handleFetchTranslation,
    handleSaveWordRecord,
    handleRemoveWordRecord,
    isSelectedWordSaved,
    clearSelection,
    closeSelection,
    preserveSelectionForEdit,
  };
}
