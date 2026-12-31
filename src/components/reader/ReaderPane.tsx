import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Languages,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Sparkles,
  Square,
  Unlink2,
  Volume2,
  X,
} from 'lucide-react';
import {
  memo,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useChapterWordInteraction } from '../../hooks/useChapterWordInteraction';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';
import { useStoryHighlights } from '../../hooks/useStoryHighlights';
import type { IUser } from '../../services/types';
import { useUIStore } from '../../store/uiStore';
import {
  type Chapter,
  getLanguageCodeFromName,
  getLineHeightMultiplier,
  type HighlightColor,
  hasChapterQuestions,
  type Story,
  type VocabularyTerm,
} from '../../types';
import { formatEditionBadge } from '../../utils/editionUtils';
import { findSentenceIndexForSelection } from '../../utils/sentenceChunker';
import { countWords } from '../../utils/wordCounter';
import ChapterQuestions from './ChapterQuestions';
import InteractiveParagraph from './InteractiveParagraph';
import TextSelectionOverlay, {
  type ActiveSelectionCoords,
  useDesktopWordDragSelect,
} from './TextSelectionOverlay';
import type { SelectedWordData } from './toast/types';
import VocabGlossary from './VocabGlossary';

export interface PaneLookupController {
  paneId: 'left' | 'right';
  story: Story;
  selectedWord: SelectedWordData | null;
  setSelectedWord: (word: SelectedWordData | null) => void;
  clearSelection: () => void;
  openTranslationDrawer: (opts?: { autoFetch?: boolean }) => void;
  handleFetchTranslation: (targetLangOverride?: string) => Promise<void>;
  handleSaveWordRecord: () => void;
  handlePlayWord: (word: string) => void;
  onResumeChapterFromWord?: () => void;
  isSaved: boolean;
  handleRemoveWordRecord: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  onNavigatePrev: () => void;
  onNavigateNext: () => void;
  selectedWordRange: [number, number] | null;
  activeHighlight: ReturnType<
    typeof useChapterWordInteraction
  >['activeHighlightForToast'];
  onSelectHighlightColor: (color: HighlightColor) => void;
  onSaveHighlightNote: (note: string) => void;
  onDeleteHighlight: () => void;
  autoPlayWord: boolean;
  setAutoPlayWord: (enabled: boolean) => void;
  isDrawerOpen: boolean;
}

export interface PaneAudioState {
  paneId: 'left' | 'right';
  storyTitle: string;
  language: string;
  isSpeaking: boolean;
  isPaused: boolean;
  speechRate: number;
  onPlayPause: () => void;
  onStop: () => void;
  setSpeechRate: (rate: number) => void;
}

interface ReaderPaneProps {
  paneId: 'left' | 'right';
  story: Story | null;
  isLoading?: boolean;
  chapterIdx: number;
  onSelectChapter: (idx: number) => void;
  syncChapters: boolean;
  syncedTotalChapters?: number;
  onSelectSyncedChapter?: (idx: number) => void;
  onUnlockChapterSync?: () => void;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  onRequestAudioFocus: () => void;
  stopSpeechSignal: number;
  onAudioStateChange: (state: PaneAudioState) => void;
  isActiveLookupPane: boolean;
  onActivateLookup: (paneId: 'left' | 'right') => void;
  onLookupStateChange: (controller: PaneLookupController) => void;
  clearSelectionSignal: number;
  onNeedPreferredLanguage: () => void;
  currentUser: IUser | null;
  isOnline: boolean;
  savedVocab: VocabularyTerm[];
  onSaveWord?: (word: VocabularyTerm) => void;
  onRemoveWord?: (wordText: string) => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  onShowAlert?: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  onContinueConversion?: (story: Story) => Promise<void>;
  onOpenBookPicker: () => void;
  onPromoteToFullView: () => void;
  onClosePane: () => void;
  useNaturalScrollOnMobile?: boolean;
  className?: string;
}

function ReaderPane({
  paneId,
  story,
  isLoading = false,
  chapterIdx,
  onSelectChapter,
  syncChapters,
  syncedTotalChapters,
  onSelectSyncedChapter,
  onUnlockChapterSync,
  scrollContainerRef,
  onScroll,
  onRequestAudioFocus,
  stopSpeechSignal,
  onAudioStateChange,
  isActiveLookupPane,
  onActivateLookup,
  onLookupStateChange,
  clearSelectionSignal,
  onNeedPreferredLanguage,
  currentUser,
  isOnline,
  savedVocab,
  onSaveWord,
  onRemoveWord,
  onOpenAuth,
  onShowAlert,
  onContinueConversion,
  onOpenBookPicker,
  onPromoteToFullView,
  onClosePane,
  useNaturalScrollOnMobile = false,
  className = '',
}: ReaderPaneProps) {
  const customOpenRouterKey = useUIStore((state) => state.customOpenRouterKey);
  const defaultTranslationModel = useUIStore(
    (state) => state.defaultTranslationModel,
  );
  const fontSize = useUIStore((state) => state.readerFontSize);
  const useSerif = useUIStore((state) => state.readerUseSerif);
  const alignment = useUIStore((state) => state.readerTextAlignment);
  const lineSpacing = useUIStore((state) => state.readerLineSpacing);

  const [isSwapped, setIsSwapped] = useState(false);
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);
  const voiceMenuRef = useRef<HTMLDivElement>(null);
  const textContainerRef = useRef<HTMLElement>(null);

  const safeChapters = story?.chapters ?? [];
  const activeChapter: Chapter | undefined = safeChapters[chapterIdx];
  const isMissingChapter = Boolean(
    story && !isLoading && chapterIdx >= safeChapters.length,
  );

  const isPreA1OrA1 =
    story?.cefrLevel === 'Pre-A1' || story?.cefrLevel === 'A1';
  const hasBilingualContent = safeChapters.some((ch) =>
    /^\s*Translation:\s*/im.test(ch.content || ''),
  );
  const isBilingualStory =
    isPreA1OrA1 &&
    (story?.sourceType !== 'imported_text' || hasBilingualContent);

  const [showBilingual, setShowBilingual] = useState<boolean>(isBilingualStory);

  useEffect(() => {
    setShowBilingual(isBilingualStory);
    setIsSwapped(false);
  }, [story?.id, isBilingualStory]);

  const effectiveLangForTts = story
    ? isSwapped
      ? story.translationLanguage || story.language
      : story.language
    : 'English';

  const {
    voices,
    selectedVoiceName,
    setSelectedVoiceName,
    speechRate,
    setSpeechRate,
    autoPlayWord,
    setAutoPlayWord,
    isSpeaking,
    isPaused,
    playWord,
    currentSentenceIndex,
    activeParagraphIndex,
    playSentenceQueue,
    playParagraphTranslation,
    pauseSentenceQueue,
    resumeSentenceQueue,
    stopSentenceQueue,
    activeSpeechType,
  } = useSpeechSynthesis(effectiveLangForTts);

  // Stop speech when parent signals the other pane took audio focus
  const prevStopSignalRef = useRef(stopSpeechSignal);
  useEffect(() => {
    if (prevStopSignalRef.current !== stopSpeechSignal) {
      prevStopSignalRef.current = stopSpeechSignal;
      stopSentenceQueue();
    }
  }, [stopSpeechSignal, stopSentenceQueue]);

  // Close voice popover on outside click
  useEffect(() => {
    if (!showVoiceMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        voiceMenuRef.current &&
        !voiceMenuRef.current.contains(e.target as Node)
      ) {
        setShowVoiceMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showVoiceMenu]);

  const {
    addHighlight,
    updateHighlight,
    removeHighlight,
    getHighlightsForParagraph,
  } = useStoryHighlights({
    storyId: story?.id,
    currentUser,
    onUnauthorized: () => {
      if (onOpenAuth) {
        onOpenAuth('signin');
      } else {
        onShowAlert?.(
          'Sign In Required',
          'Please sign in or create an account to save highlights and personal notes.',
          'info',
        );
      }
    },
  });

  const handlePlayWordWithFocus = useCallback(
    (word: string) => {
      onRequestAudioFocus();
      playWord(word);
    },
    [onRequestAudioFocus, playWord],
  );

  // Dummy story placeholder when loading so hooks remain unconditionally called
  const effectiveStory: Story = story || {
    id: '__loading__',
    title: '',
    language: 'English',
    cefrLevel: 'B1',
    genre: '',
    totalChapters: 0,
    chapters: [],
    createdAt: '',
    isCompleted: false,
    creatorId: '',
  };

  const interaction = useChapterWordInteraction({
    story: effectiveStory,
    activeChapter,
    activeChapterIndex: chapterIdx,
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
    onPlayWord: handlePlayWordWithFocus,
    onStopSpeech: stopSentenceQueue,
    isSpeaking,
    onShowAlert,
    onSaveWord,
    onRemoveWord,
    onNeedPreferredLanguage,
    isOnline,
  });

  // Clear selection when the other pane becomes active lookup pane
  const prevClearSignalRef = useRef(clearSelectionSignal);
  useEffect(() => {
    if (prevClearSignalRef.current !== clearSelectionSignal) {
      prevClearSignalRef.current = clearSelectionSignal;
      interaction.clearSelection();
    }
  }, [clearSelectionSignal, interaction.clearSelection]);

  const handleResumeChapterFromWord = useCallback(() => {
    if (!activeChapter || interaction.chapterSentences.length === 0) return;
    if (interaction.selectedWordRange === null && !interaction.selectedWord) {
      return;
    }
    const targetLangCode = getLanguageCodeFromName(
      interaction.effectivePrimaryLanguage,
    );
    const targetIdx = findSentenceIndexForSelection(
      interaction.selectedWordRange,
      interaction.selectedWord,
      interaction.chapterWords,
      interaction.chapterSentences,
      interaction.effectiveDisplayParagraphs,
      targetLangCode,
      interaction.segmentMatchingSet,
    );
    onRequestAudioFocus();
    playSentenceQueue(interaction.chapterSentences, targetIdx);
  }, [
    activeChapter,
    interaction.chapterSentences,
    interaction.chapterWords,
    interaction.effectiveDisplayParagraphs,
    interaction.effectivePrimaryLanguage,
    interaction.segmentMatchingSet,
    interaction.selectedWord,
    interaction.selectedWordRange,
    onRequestAudioFocus,
    playSentenceQueue,
  ]);

  const handleToggleReadChapter = useCallback(() => {
    if (!activeChapter || interaction.chapterSentences.length === 0) return;
    if (isSpeaking) {
      if (isPaused) {
        resumeSentenceQueue();
      } else {
        pauseSentenceQueue();
      }
      return;
    }
    onRequestAudioFocus();
    playSentenceQueue(interaction.chapterSentences, 0);
  }, [
    activeChapter,
    interaction.chapterSentences,
    isPaused,
    isSpeaking,
    onRequestAudioFocus,
    pauseSentenceQueue,
    playSentenceQueue,
    resumeSentenceQueue,
  ]);

  // Ref-backed stable callbacks for the shared lookup controller so SideBySideReader
  // doesn't re-render in a loop when inline/interaction callbacks change identity.
  const lookupActionsRef = useRef({
    setSelectedWord: interaction.setSelectedWord,
    clearSelection: interaction.clearSelection,
    openTranslationDrawer: interaction.openTranslationDrawer,
    handleFetchTranslation: interaction.handleFetchTranslation,
    handleSaveWordRecord: interaction.handleSaveWordRecord,
    handlePlayWord: handlePlayWordWithFocus,
    onResumeChapterFromWord: handleResumeChapterFromWord,
    handleRemoveWordRecord: interaction.handleRemoveWordRecord,
    onNavigatePrev: interaction.handleNavigatePrev,
    onNavigateNext: interaction.handleNavigateNext,
    onSelectHighlightColor: interaction.handleToastHighlightColor,
    onSaveHighlightNote: interaction.handleToastHighlightNote,
    onDeleteHighlight: interaction.handleToastDeleteHighlight,
    setAutoPlayWord,
  });
  lookupActionsRef.current = {
    setSelectedWord: interaction.setSelectedWord,
    clearSelection: interaction.clearSelection,
    openTranslationDrawer: interaction.openTranslationDrawer,
    handleFetchTranslation: interaction.handleFetchTranslation,
    handleSaveWordRecord: interaction.handleSaveWordRecord,
    handlePlayWord: handlePlayWordWithFocus,
    onResumeChapterFromWord: handleResumeChapterFromWord,
    handleRemoveWordRecord: interaction.handleRemoveWordRecord,
    onNavigatePrev: interaction.handleNavigatePrev,
    onNavigateNext: interaction.handleNavigateNext,
    onSelectHighlightColor: interaction.handleToastHighlightColor,
    onSaveHighlightNote: interaction.handleToastHighlightNote,
    onDeleteHighlight: interaction.handleToastDeleteHighlight,
    setAutoPlayWord,
  };

  const stableLookupActions = useMemo(
    () => ({
      setSelectedWord: (word: SelectedWordData | null) =>
        lookupActionsRef.current.setSelectedWord(word),
      clearSelection: () => lookupActionsRef.current.clearSelection(),
      openTranslationDrawer: (opts?: { autoFetch?: boolean }) =>
        lookupActionsRef.current.openTranslationDrawer(opts),
      handleFetchTranslation: (targetLangOverride?: string) =>
        lookupActionsRef.current.handleFetchTranslation(targetLangOverride),
      handleSaveWordRecord: () =>
        lookupActionsRef.current.handleSaveWordRecord(),
      handlePlayWord: (word: string) =>
        lookupActionsRef.current.handlePlayWord(word),
      onResumeChapterFromWord: () =>
        lookupActionsRef.current.onResumeChapterFromWord(),
      handleRemoveWordRecord: () =>
        lookupActionsRef.current.handleRemoveWordRecord(),
      onNavigatePrev: () => lookupActionsRef.current.onNavigatePrev(),
      onNavigateNext: () => lookupActionsRef.current.onNavigateNext(),
      onSelectHighlightColor: (color: HighlightColor) =>
        lookupActionsRef.current.onSelectHighlightColor(color),
      onSaveHighlightNote: (note: string) =>
        lookupActionsRef.current.onSaveHighlightNote(note),
      onDeleteHighlight: () => lookupActionsRef.current.onDeleteHighlight(),
      setAutoPlayWord: (enabled: boolean) =>
        lookupActionsRef.current.setAutoPlayWord(enabled),
    }),
    [],
  );

  // Report lookup controller changes to SideBySideReader
  const latestLookupRef = useRef(onLookupStateChange);
  latestLookupRef.current = onLookupStateChange;
  useEffect(() => {
    if (!story) return;
    if (!isActiveLookupPane && !interaction.selectedWord) return;
    latestLookupRef.current({
      paneId,
      story,
      selectedWord: interaction.selectedWord,
      isSaved: interaction.isSelectedWordSaved,
      hasPrev:
        interaction.selectedWordRange !== null &&
        interaction.selectedWordRange[0] > 0,
      hasNext:
        interaction.selectedWordRange !== null &&
        interaction.selectedWordRange[1] < interaction.chapterWords.length - 1,
      selectedWordRange: interaction.selectedWordRange,
      activeHighlight: interaction.activeHighlightForToast,
      autoPlayWord,
      isDrawerOpen: interaction.isDrawerOpen,
      ...stableLookupActions,
    });
  }, [
    autoPlayWord,
    interaction.activeHighlightForToast,
    interaction.chapterWords.length,
    interaction.isDrawerOpen,
    interaction.isSelectedWordSaved,
    interaction.selectedWord,
    interaction.selectedWordRange,
    isActiveLookupPane,
    paneId,
    stableLookupActions,
    story,
  ]);

  const toggleReadChapterRef = useRef(handleToggleReadChapter);
  toggleReadChapterRef.current = handleToggleReadChapter;
  const stableOnPlayPause = useCallback(
    () => toggleReadChapterRef.current(),
    [],
  );

  // Report audio state to SideBySideReader for the shared FloatingMediaControls
  const latestAudioRef = useRef(onAudioStateChange);
  latestAudioRef.current = onAudioStateChange;
  const hasStory = Boolean(story);
  const storyTitle = story?.title ?? '';
  useEffect(() => {
    if (!hasStory) return;
    latestAudioRef.current({
      paneId,
      storyTitle,
      language: interaction.effectivePrimaryLanguage,
      isSpeaking,
      isPaused,
      speechRate,
      onPlayPause: stableOnPlayPause,
      onStop: stopSentenceQueue,
      setSpeechRate,
    });
  }, [
    hasStory,
    interaction.effectivePrimaryLanguage,
    isPaused,
    isSpeaking,
    paneId,
    setSpeechRate,
    speechRate,
    stableOnPlayPause,
    stopSentenceQueue,
    storyTitle,
  ]);

  // Reset scroll to top of pane (or window on mobile tabs) when chapter or story changes
  const hasMountedScrollRef = useRef(false);
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTop = 0;
    }
    if (!hasMountedScrollRef.current) {
      hasMountedScrollRef.current = true;
      return;
    }
    if (useNaturalScrollOnMobile && typeof window !== 'undefined') {
      const isInternallyScrollable =
        container &&
        container.scrollHeight > container.clientHeight + 2 &&
        window.getComputedStyle(container).overflowY !== 'visible';
      if (!isInternallyScrollable) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  }, [story?.id, chapterIdx, scrollContainerRef, useNaturalScrollOnMobile]);

  // Stop narration when switching chapters
  const prevChapterRef = useRef(chapterIdx);
  useEffect(() => {
    if (prevChapterRef.current !== chapterIdx) {
      prevChapterRef.current = chapterIdx;
      stopSentenceQueue();
    }
  }, [chapterIdx, stopSentenceQueue]);

  // Auto-scroll during TTS narration (pane-scoped when internally scrollable, window-scoped on mobile tabs)
  useEffect(() => {
    if (!isSpeaking || isPaused || activeParagraphIndex === null) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const frameId = requestAnimationFrame(() => {
      const targetEl =
        document.getElementById(`${paneId}-active-reading-sentence`) ||
        document.getElementById(
          `${paneId}-para-container-${activeParagraphIndex}`,
        );
      if (!targetEl) return;

      const isInternallyScrollable =
        container.scrollHeight > container.clientHeight + 2 &&
        window.getComputedStyle(container).overflowY !== 'visible';

      if (!isInternallyScrollable) {
        const targetRect = targetEl.getBoundingClientRect();
        const headerOffset = 56;
        if (
          targetRect.top < headerOffset ||
          targetRect.bottom > window.innerHeight * 0.78
        ) {
          const nextY = window.scrollY + targetRect.top - headerOffset - 16;
          window.scrollTo({
            top: Math.max(0, nextY),
            behavior: 'smooth',
          });
        }
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const relativeTop = targetRect.top - containerRect.top;
      const relativeBottom = targetRect.bottom - containerRect.top;

      if (relativeTop < 24 || relativeBottom > container.clientHeight * 0.78) {
        const nextScrollTop =
          container.scrollTop + relativeTop - container.clientHeight * 0.25;
        container.scrollTo({
          top: Math.max(0, nextScrollTop),
          behavior: 'smooth',
        });
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [activeParagraphIndex, isPaused, isSpeaking, paneId, scrollContainerRef]);

  const isPrimaryThai =
    interaction.effectivePrimaryLanguage.toLowerCase().includes('thai') ||
    getLanguageCodeFromName(interaction.effectivePrimaryLanguage) === 'th';
  const isTranslationThai =
    interaction.effectiveTranslationLanguage.toLowerCase().includes('thai') ||
    getLanguageCodeFromName(interaction.effectiveTranslationLanguage) === 'th';
  const primaryLineHeight = getLineHeightMultiplier(lineSpacing, isPrimaryThai);
  const translationLineHeight = getLineHeightMultiplier(
    lineSpacing,
    isTranslationThai,
  );
  const paragraphSpacingClass =
    lineSpacing === 'tight'
      ? 'space-y-4'
      : lineSpacing === 'relaxed'
        ? 'space-y-7'
        : lineSpacing === 'loose'
          ? 'space-y-8'
          : 'space-y-6';

  const showLineAudio = interaction.isBilingualStory || showBilingual;

  const { onPointerDown: handleTextPointerDown, shouldSuppressClick } =
    useDesktopWordDragSelect({
      containerRef: textContainerRef,
      onActivate: () => onActivateLookup(paneId),
      onDragPreview: interaction.updateRangePreview,
      onDragCommit: interaction.commitRangeSelection,
    });

  const activeSelection = useMemo<ActiveSelectionCoords | null>(() => {
    if (!interaction.selectedWordRange) return null;
    const startWord =
      interaction.chapterWords[interaction.selectedWordRange[0]];
    const endWord = interaction.chapterWords[interaction.selectedWordRange[1]];
    if (!startWord || !endWord || startWord.pIdx !== endWord.pIdx) return null;
    return {
      pIdx: startWord.pIdx,
      startWordIdx: startWord.indexInPara,
      endWordIdx: endWord.indexInPara,
    };
  }, [interaction.chapterWords, interaction.selectedWordRange]);

  const handleWrappedWordClick = useCallback(
    (wordClean: string, fullParagraph: string, pIdx: number, wIdx: number) => {
      if (shouldSuppressClick()) return;
      onActivateLookup(paneId);
      interaction.handleWordClick(wordClean, fullParagraph, pIdx, wIdx);
    },
    [
      interaction.handleWordClick,
      onActivateLookup,
      paneId,
      shouldSuppressClick,
    ],
  );

  const handleWrappedHighlightClick = useCallback<
    typeof interaction.handleHighlightClick
  >(
    (highlight) => {
      if (shouldSuppressClick()) return;
      onActivateLookup(paneId);
      interaction.handleHighlightClick(highlight);
    },
    [
      interaction.handleHighlightClick,
      onActivateLookup,
      paneId,
      shouldSuppressClick,
    ],
  );

  const chapterWordCount = useMemo(
    () => countWords(activeChapter?.content ?? '', story?.language),
    [activeChapter?.content, story?.language],
  );

  const handlePlayParagraph = (pIdx: number, isSpeakingThisPara: boolean) => {
    if (isSpeakingThisPara) {
      if (isPaused) resumeSentenceQueue();
      else pauseSentenceQueue();
      return;
    }
    onRequestAudioFocus();
    const paraSentences = interaction.chapterSentences.filter(
      (s) => s.pIdx === pIdx,
    );
    if (paraSentences.length > 0) {
      const startIdx = paraSentences[0].globalIndex;
      const stopAfterIdx = interaction.isPreA1OrA1
        ? paraSentences[paraSentences.length - 1].globalIndex
        : undefined;
      playSentenceQueue(interaction.chapterSentences, startIdx, stopAfterIdx);
    } else if (interaction.effectiveDisplayParagraphs[pIdx]) {
      playWord(interaction.effectiveDisplayParagraphs[pIdx].original);
    }
  };

  const handlePlayTranslation = (
    pIdx: number,
    text: string,
    isSpeakingThisParaTranslation: boolean,
  ) => {
    if (isSpeakingThisParaTranslation) {
      if (isPaused) resumeSentenceQueue();
      else pauseSentenceQueue();
      return;
    }
    onRequestAudioFocus();
    playParagraphTranslation(
      pIdx,
      text,
      interaction.effectiveTranslationLanguage,
    );
  };

  return (
    <div
      className={`flex flex-col min-w-0 ${
        useNaturalScrollOnMobile
          ? 'sbs:h-full overflow-x-clip sbs:overflow-hidden'
          : 'h-full overflow-hidden'
      } bg-tj-bg-card border border-tj-border-main rounded-xl shadow-xs ${className}`}
    >
      {/* Scrollable Pane Body (includes Pane Header so it scrolls away cleanly) */}
      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className={`compare-pane-scroll flex-1 ${
          useNaturalScrollOnMobile ? 'sbs:overflow-y-auto' : 'overflow-y-auto'
        } relative`}
      >
        {/* Pane Header */}
        <div className="shrink-0 rounded-t-xl bg-tj-bg-card/95 backdrop-blur-sm border-b border-tj-border-main px-3 py-2 phone-landscape:px-2 phone-landscape:py-1 flex flex-col gap-2 phone-landscape:gap-1">
        <div className="flex items-center justify-between gap-2 phone-landscape:gap-1 min-w-0">
          {/* Book Switcher */}
          <button
            type="button"
            onClick={onOpenBookPicker}
            className="min-w-0 flex-1 flex items-center gap-2 text-left rounded-lg px-2 py-1 phone-landscape:px-1.5 phone-landscape:py-0.5 hover:bg-tj-bg-recessed transition-colors cursor-pointer"
            title="Switch book in this pane"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm phone-landscape:text-xs font-serif font-bold text-tj-text-main truncate">
                  {story ? story.title : 'Loading book…'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-tj-text-muted shrink-0" />
              </div>
              {story && (
                <span className="inline-block text-[10px] phone-landscape:text-[9px] leading-tight font-mono text-tj-text-muted font-semibold truncate">
                  {formatEditionBadge(story)}
                </span>
              )}
            </div>
          </button>

          {/* Compact Pane Controls */}
          <div className="flex items-center gap-1 shrink-0">
            {story && !isLoading && activeChapter && (
              <>
                <button
                  type="button"
                  onClick={handleToggleReadChapter}
                  className={`h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                    isSpeaking
                      ? isPaused
                        ? 'bg-amber-100 dark:bg-amber-955/50 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800'
                        : 'bg-tj-primary-light text-tj-primary border-tj-primary-border animate-pulse'
                      : 'border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed'
                  }`}
                  title={
                    isSpeaking && !isPaused
                      ? 'Pause audio'
                      : isSpeaking && isPaused
                        ? 'Resume audio'
                        : `Read ${story.language} chapter aloud`
                  }
                >
                  {isSpeaking && !isPaused ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>

                {isSpeaking && (
                  <button
                    type="button"
                    onClick={stopSentenceQueue}
                    className="h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border border-transparent text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-955/20 flex items-center justify-center cursor-pointer"
                    title="Stop audio"
                  >
                    <Square className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Voice Picker Popover */}
                <div ref={voiceMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowVoiceMenu((v) => !v)}
                    className="h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer"
                    title="Select voice for this pane"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                  {showVoiceMenu && (
                    <div className="absolute right-0 top-full mt-1.5 z-30 w-60 bg-tj-bg-card border border-tj-border-main rounded-xl shadow-xl p-2.5 space-y-2">
                      <span className="block text-[10px] font-mono uppercase tracking-wider font-bold text-tj-text-muted">
                        Voice ({interaction.effectivePrimaryLanguage})
                      </span>
                      <select
                        value={selectedVoiceName}
                        onChange={(e) => {
                          setSelectedVoiceName(e.target.value);
                          if (isSpeaking) stopSentenceQueue();
                          setShowVoiceMenu(false);
                        }}
                        className="w-full px-2 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-recessed text-xs text-tj-text-main cursor-pointer"
                      >
                        {voices.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.name} ({v.lang})
                          </option>
                        ))}
                        {voices.length === 0 && (
                          <option value="">(Loading voices…)</option>
                        )}
                      </select>
                    </div>
                  )}
                </div>

                {interaction.isBilingualStory && (
                  <button
                    type="button"
                    onClick={() => setShowBilingual((b) => !b)}
                    className={`h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                      showBilingual
                        ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                        : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                    }`}
                    title={
                      showBilingual
                        ? 'Hide inline translations'
                        : 'Show inline translations'
                    }
                  >
                    <Languages className="w-3.5 h-3.5" />
                  </button>
                )}

                {interaction.canSwapLanguages && (
                  <button
                    type="button"
                    onClick={() => setIsSwapped((s) => !s)}
                    className={`h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                      isSwapped
                        ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                        : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                    }`}
                    title="Swap primary and translation languages"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={onPromoteToFullView}
              className="h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer"
              title="Open full view of this book"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onClosePane}
              className="h-7 w-7 phone-landscape:h-6 phone-landscape:w-6 rounded-lg border border-tj-border-main text-tj-text-muted hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-955/20 flex items-center justify-center cursor-pointer"
              title="Close this pane"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Per-Pane Chapter Controls (only when Chapter Sync is OFF) */}
        {!syncChapters && story && safeChapters.length > 0 && (
          <div className="flex items-center justify-between gap-2 phone-landscape:gap-1 pt-1 phone-landscape:pt-0.5 border-t border-tj-border-main/60">
            <button
              type="button"
              disabled={chapterIdx <= 0}
              onClick={() => onSelectChapter(chapterIdx - 1)}
              className="h-7 px-2 phone-landscape:h-6 phone-landscape:px-1.5 rounded-lg border border-tj-border-main text-xs text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline phone-landscape:hidden">
                Prev
              </span>
            </button>
            <select
              value={Math.min(chapterIdx, safeChapters.length - 1)}
              onChange={(e) => onSelectChapter(parseInt(e.target.value, 10))}
              aria-label={`Select chapter for ${story.title}`}
              className="flex-1 min-w-0 px-2 py-1 phone-landscape:py-0.5 rounded-lg border border-tj-border-main bg-tj-bg-recessed/60 text-xs font-medium text-tj-text-main truncate cursor-pointer"
            >
              {safeChapters.map((ch, idx) => (
                <option key={ch.chapterNumber} value={idx}>
                  Ch {ch.chapterNumber}: {ch.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={chapterIdx >= safeChapters.length - 1}
              onClick={() => onSelectChapter(chapterIdx + 1)}
              className="h-7 px-2 phone-landscape:h-6 phone-landscape:px-1.5 rounded-lg border border-tj-border-main text-xs text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <span className="hidden sm:inline phone-landscape:hidden">
                Next
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

        {/* Inner padded content wrapper below full-width Pane Header */}
        <div
          className={`px-4 sm:px-6 py-5 phone-landscape:px-3 phone-landscape:py-2.5 ${
            isActiveLookupPane && interaction.isDrawerOpen ? 'pb-56' : 'pb-12'
          }`}
        >
        {isLoading || !story ? (
          <div className="flex flex-col items-center justify-center h-full min-h-[240px] gap-3 text-tj-text-muted">
            <Loader2 className="w-6 h-6 animate-spin text-tj-primary" />
            <p className="text-xs font-medium">Loading book…</p>
          </div>
        ) : isMissingChapter ? (
          <div className="flex flex-col items-center justify-center text-center h-full min-h-[240px] px-4 space-y-4">
            <div className="p-3 rounded-2xl bg-tj-bg-recessed border border-tj-border-main text-tj-text-muted">
              <BookOpen className="w-7 h-7" />
            </div>
            <div className="space-y-1 max-w-sm">
              <h3 className="text-sm font-bold text-tj-text-main">
                Chapter {chapterIdx + 1} isn&apos;t available in this book yet
              </h3>
              <p className="text-xs text-tj-text-muted">
                This edition currently has {safeChapters.length} of{' '}
                {story.totalChapters} chapters.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {story.sourceStoryId &&
                onContinueConversion &&
                safeChapters.length < story.totalChapters && (
                  <button
                    type="button"
                    onClick={() => void onContinueConversion(story)}
                    className="px-4 py-2 rounded-xl bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Continue Converting</span>
                  </button>
                )}
              {syncChapters && onUnlockChapterSync && (
                <button
                  type="button"
                  onClick={onUnlockChapterSync}
                  className="px-4 py-2 rounded-xl border border-tj-border-main bg-tj-bg-recessed hover:bg-tj-bg-card text-xs font-semibold text-tj-text-main flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlink2 className="w-3.5 h-3.5" />
                  <span>Unlock Chapter Sync</span>
                </button>
              )}
            </div>
          </div>
        ) : activeChapter ? (
          <div className="max-w-2xl mx-auto">
            {/* Progress bar */}
            {story.totalChapters > 0 && (
              <div className="h-0.5 w-full bg-tj-bg-recessed rounded-full overflow-hidden mb-4 phone-landscape:mb-2">
                <div
                  className="h-full bg-tj-tertiary transition-all duration-300"
                  style={{
                    width: `${Math.round(((chapterIdx + 1) / story.totalChapters) * 100)}%`,
                  }}
                />
              </div>
            )}

            {/* Chapter Heading */}
            <div className="mb-5 phone-landscape:mb-2.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold mb-1">
                Chapter {activeChapter.chapterNumber} of {story.totalChapters}
              </div>
              <h2
                lang={getLanguageCodeFromName(
                  interaction.effectivePrimaryLanguage,
                )}
                className="text-xl sm:text-2xl phone-landscape:text-base font-medium font-serif text-tj-text-main tracking-tight leading-snug break-words"
              >
                {activeChapter.title}
              </h2>
              <div className="h-0.5 w-10 bg-tj-tertiary mt-2.5 phone-landscape:mt-1.5" />
            </div>

            {/* Paragraphs */}
            <section
              ref={textContainerRef}
              lang={getLanguageCodeFromName(
                interaction.effectivePrimaryLanguage,
              )}
              onPointerDown={handleTextPointerDown}
              className={`${paragraphSpacingClass} relative reader-interactive-text ${useSerif ? 'font-serif' : 'font-sans'}`}
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: primaryLineHeight,
              }}
            >
              {interaction.effectiveDisplayParagraphs.map((dp, idx) => {
                const startWord = interaction.selectedWordRange
                  ? interaction.chapterWords[interaction.selectedWordRange[0]]
                  : undefined;
                const endWord = interaction.selectedWordRange
                  ? interaction.chapterWords[interaction.selectedWordRange[1]]
                  : undefined;
                const isActiveParagraph =
                  startWord !== undefined && startWord.pIdx === idx;
                const activeWordRangeInPara: [number, number] | null =
                  isActiveParagraph && startWord && endWord
                    ? [startWord.indexInPara, endWord.indexInPara]
                    : null;
                const paraHighlights = getHighlightsForParagraph(
                  chapterIdx,
                  idx,
                );

                const isSpeakingThisParaPrimary =
                  (isSpeaking || isPaused) &&
                  activeParagraphIndex === idx &&
                  activeSpeechType !== 'translation';
                const isSpeakingThisParaTranslation =
                  (isSpeaking || isPaused) &&
                  activeParagraphIndex === idx &&
                  activeSpeechType === 'translation';

                const activeSentence =
                  isSpeakingThisParaPrimary && currentSentenceIndex !== null
                    ? interaction.chapterSentences[currentSentenceIndex]
                    : undefined;

                const activeSentenceRange = activeSentence
                  ? {
                      startChar: activeSentence.startChar,
                      endChar: activeSentence.endChar,
                    }
                  : null;

                return (
                  <div
                    key={`${story.id}-ch${chapterIdx}-${dp.original.slice(0, 24)}-${dp.original.length}`}
                    id={`${paneId}-para-container-${idx}`}
                    className="space-y-2 mb-5 relative"
                  >
                    {showLineAudio ? (
                      <div className="flex items-start gap-2.5">
                        <div className="flex-1 min-w-0">
                          <InteractiveParagraph
                            idPrefix={`${paneId}-`}
                            paragraphText={dp.original}
                            pIdx={idx}
                            language={interaction.effectivePrimaryLanguage}
                            handleWordClick={handleWrappedWordClick}
                            isBilingual={showBilingual}
                            glossaryWordsSet={interaction.glossaryWordsSet}
                            savedWordsSet={interaction.savedWordsSet}
                            activeWordRangeInPara={activeWordRangeInPara}
                            activeSentenceRange={activeSentenceRange}
                            alignment={alignment}
                            highlights={paraHighlights}
                            onHighlightClick={handleWrappedHighlightClick}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handlePlayParagraph(idx, isSpeakingThisParaPrimary)
                          }
                          className={`mt-1 p-1.5 rounded-lg cursor-pointer transition-colors shrink-0 ${
                            isSpeakingThisParaPrimary && !isPaused
                              ? 'text-tj-success bg-[#e2ece3] dark:bg-[#28362b]'
                              : 'text-tj-text-muted hover:text-tj-success hover:bg-tj-bg-recessed'
                          }`}
                          title="Play paragraph audio"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <InteractiveParagraph
                        idPrefix={`${paneId}-`}
                        paragraphText={dp.original}
                        pIdx={idx}
                        language={interaction.effectivePrimaryLanguage}
                        handleWordClick={handleWrappedWordClick}
                        isBilingual={showBilingual}
                        glossaryWordsSet={interaction.glossaryWordsSet}
                        savedWordsSet={interaction.savedWordsSet}
                        activeWordRangeInPara={activeWordRangeInPara}
                        activeSentenceRange={activeSentenceRange}
                        alignment={alignment}
                        highlights={paraHighlights}
                        onHighlightClick={handleWrappedHighlightClick}
                      />
                    )}

                    {showBilingual &&
                      dp.translation &&
                      (showLineAudio ? (
                        <div className="flex items-start gap-2.5">
                          <div className="flex-1 min-w-0">
                            <p
                              lang={getLanguageCodeFromName(
                                interaction.effectiveTranslationLanguage,
                              )}
                              translate="yes"
                              style={{
                                fontSize: `${fontSize}px`,
                                lineHeight: translationLineHeight,
                              }}
                              className="text-tj-text-muted pl-3.5 border-l-2 border-tj-border-main select-text"
                            >
                              {dp.translation}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handlePlayTranslation(
                                idx,
                                dp.translation ?? '',
                                isSpeakingThisParaTranslation,
                              )
                            }
                            className={`mt-1 p-1.5 rounded-lg cursor-pointer transition-colors shrink-0 ${
                              isSpeakingThisParaTranslation && !isPaused
                                ? 'text-tj-success bg-[#e2ece3] dark:bg-[#28362b]'
                                : 'text-tj-text-muted hover:text-tj-success hover:bg-tj-bg-recessed'
                            }`}
                            title="Play translation audio"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p
                          lang={getLanguageCodeFromName(
                            interaction.effectiveTranslationLanguage,
                          )}
                          translate="yes"
                          style={{
                            fontSize: `${fontSize}px`,
                            lineHeight: translationLineHeight,
                          }}
                          className="text-tj-text-muted pl-3.5 border-l-2 border-tj-border-main select-text"
                        >
                          {dp.translation}
                        </p>
                      ))}
                  </div>
                );
              })}

              <TextSelectionOverlay
                containerRef={textContainerRef}
                scrollContainerRef={scrollContainerRef}
                activeSelection={activeSelection}
                selectedWord={interaction.selectedWord}
                languageCode={getLanguageCodeFromName(
                  interaction.effectivePrimaryLanguage,
                )}
                activeHighlight={interaction.activeHighlightForToast}
                isDrawerOpen={interaction.isDrawerOpen}
                showPill={isActiveLookupPane && !interaction.isDrawerOpen}
                currentUser={currentUser}
                isOnline={isOnline}
                repositionDeps={[
                  fontSize,
                  lineSpacing,
                  alignment,
                  showBilingual,
                  isSwapped,
                  chapterIdx,
                  story.id,
                ]}
                onDragPreview={interaction.updateRangePreview}
                onDragCommit={interaction.commitRangeSelection}
                onSelectHighlightColor={interaction.handleToastHighlightColor}
                onSaveHighlightNote={interaction.handleToastHighlightNote}
                onDeleteHighlight={interaction.handleToastDeleteHighlight}
                onPlayWord={handlePlayWordWithFocus}
                onResumeChapterFromWord={handleResumeChapterFromWord}
                onTranslate={() => {
                  onActivateLookup(paneId);
                  interaction.openTranslationDrawer({ autoFetch: true });
                }}
                onOpenAuth={onOpenAuth}
                onClearSelection={interaction.clearSelection}
              />
            </section>

            {/* Collapsible Questions */}
            {hasChapterQuestions(activeChapter.questions) && (
              <details className="mt-6 rounded-xl border border-tj-border-main bg-tj-bg-recessed/40">
                <summary className="px-4 py-2.5 text-xs font-bold text-tj-text-main cursor-pointer select-none">
                  Comprehension Questions
                </summary>
                <div className="px-3 pb-3">
                  <ChapterQuestions
                    questions={activeChapter.questions}
                    chapterNumber={activeChapter.chapterNumber}
                    language={story.language}
                    cefrLevel={story.cefrLevel}
                    showBilingual={
                      interaction.isBilingualStory && showBilingual
                    }
                    handlePlayWord={handlePlayWordWithFocus}
                    fontSize={fontSize}
                  />
                </div>
              </details>
            )}

            {/* Collapsible Glossary */}
            {activeChapter.vocabulary &&
              activeChapter.vocabulary.length > 0 && (
                <details className="mt-4 rounded-xl border border-tj-border-main bg-tj-bg-recessed/40">
                  <summary className="px-4 py-2.5 text-xs font-bold text-tj-text-main cursor-pointer select-none">
                    Vocabulary Glossary ({activeChapter.vocabulary.length})
                  </summary>
                  <div className="px-3 pb-3">
                    <VocabGlossary
                      vocabulary={activeChapter.vocabulary}
                      language={story.language}
                      handlePlayWord={handlePlayWordWithFocus}
                      fontSize={fontSize}
                      onSaveWord={onSaveWord}
                      onRemoveWord={onRemoveWord}
                      savedWordsSet={interaction.savedWordsSet}
                    />
                  </div>
                </details>
              )}

            {/* Bottom Chapter Navigation */}
            {(() => {
              const totalNavChapters =
                syncChapters && syncedTotalChapters
                  ? syncedTotalChapters
                  : safeChapters.length;
              if (totalNavChapters <= 1) return null;
              const handleBottomSelectChapter = (idx: number) => {
                if (syncChapters && onSelectSyncedChapter) {
                  onSelectSyncedChapter(idx);
                } else {
                  onSelectChapter(idx);
                }
              };
              return (
                <div className="mt-6 pt-4 border-t border-tj-border-main flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={chapterIdx <= 0}
                    onClick={() => handleBottomSelectChapter(chapterIdx - 1)}
                    className="h-8 px-2.5 rounded-lg border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    title="Previous chapter"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <select
                    value={Math.min(chapterIdx, totalNavChapters - 1)}
                    onChange={(e) =>
                      handleBottomSelectChapter(
                        Number.parseInt(e.target.value, 10),
                      )
                    }
                    aria-label={`Select chapter for ${story.title}`}
                    className="flex-1 min-w-0 max-w-[260px] h-8 px-2.5 rounded-lg border border-tj-border-main bg-tj-bg-recessed/60 text-xs font-semibold text-tj-text-main truncate cursor-pointer"
                  >
                    {Array.from({ length: totalNavChapters }, (_, idx) => {
                      const ch = safeChapters[idx];
                      const label = ch
                        ? `Ch ${ch.chapterNumber}: ${ch.title}`
                        : `Chapter ${idx + 1}`;
                      return (
                        <option
                          key={ch?.chapterNumber ?? `ch-${idx + 1}`}
                          value={idx}
                        >
                          {label}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="button"
                    disabled={chapterIdx >= totalNavChapters - 1}
                    onClick={() => handleBottomSelectChapter(chapterIdx + 1)}
                    className="h-8 px-2.5 rounded-lg border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    title="Next chapter"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })()}

            {/* Footer Word Count */}
            <div className="mt-4 pt-3 border-t border-tj-border-main/60 flex items-center justify-between text-[11px] text-tj-text-muted font-mono">
              <span>Click any word to listen &amp; translate</span>
              <span>{chapterWordCount} words</span>
            </div>
          </div>
        ) : null}
        </div>
      </div>
    </div>
  );
}

export default memo(ReaderPane);
