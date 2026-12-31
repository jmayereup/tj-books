import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Link2,
  Rows2,
  ScrollText,
  Settings2,
  SquareStack,
  Unlink2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IUser } from '../../services/types';
import { useUIStore } from '../../store/uiStore';
import type { ReaderLineSpacing, Story, VocabularyTerm } from '../../types';
import { formatEditionBadge } from '../../utils/editionUtils';
import CompareBookPickerModal from './CompareBookPickerModal';
import FloatingMediaControls from './FloatingMediaControls';
import PreferredLanguageModal from './PreferredLanguageModal';
import ReaderPane, {
  type PaneAudioState,
  type PaneLookupController,
} from './ReaderPane';
import TranslationToast from './TranslationToast';

interface SideBySideReaderProps {
  primaryStory: Story;
  primaryChapterIdx: number;
  onSelectPrimaryChapter: (idx: number) => void;
  compareStory: Story | null;
  loadingCompareStoryId: string | null;
  compareChapterIdx: number;
  onSelectCompareChapter: (idx: number) => void;
  syncChapters: boolean;
  onSetSyncChapters: (sync: boolean) => void;
  onSwapStories: () => void;
  onOpenCompareStory: (
    story: Story,
    opts?: { preserveSyncChapters?: boolean },
  ) => void;
  onCloseCompareStory: () => void;
  onClosePrimaryKeepCompare: () => void;
  onExitReader: () => void;
  allStories: Story[];
  cachedStoryIds: string[];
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
  onOpenConvertModal?: (story: Story) => void;
  isZenMode: boolean;
  setIsZenMode: (zen: boolean) => void;
}

export default function SideBySideReader({
  primaryStory,
  primaryChapterIdx,
  onSelectPrimaryChapter,
  compareStory,
  loadingCompareStoryId,
  compareChapterIdx,
  onSelectCompareChapter,
  syncChapters,
  onSetSyncChapters,
  onSwapStories,
  onOpenCompareStory,
  onCloseCompareStory,
  onClosePrimaryKeepCompare,
  onExitReader,
  allStories,
  cachedStoryIds,
  currentUser,
  isOnline,
  savedVocab,
  onSaveWord,
  onRemoveWord,
  onOpenAuth,
  onShowAlert,
  onContinueConversion,
  onOpenConvertModal,
  isZenMode,
  setIsZenMode,
}: SideBySideReaderProps) {
  const fontSize = useUIStore((state) => state.readerFontSize);
  const setFontSize = useUIStore((state) => state.setReaderFontSize);
  const useSerif = useUIStore((state) => state.readerUseSerif);
  const setUseSerif = useUIStore((state) => state.setReaderUseSerif);
  const alignment = useUIStore((state) => state.readerTextAlignment);
  const setAlignment = useUIStore((state) => state.setReaderTextAlignment);
  const lineSpacing = useUIStore((state) => state.readerLineSpacing);
  const setLineSpacing = useUIStore((state) => state.setReaderLineSpacing);
  const compareSyncScroll = useUIStore((state) => state.compareSyncScroll);
  const setCompareSyncScroll = useUIStore(
    (state) => state.setCompareSyncScroll,
  );
  const compareMobileLayout = useUIStore((state) => state.compareMobileLayout);
  const setCompareMobileLayout = useUIStore(
    (state) => state.setCompareMobileLayout,
  );
  const desktopHeaderCollapsed = useUIStore(
    (state) => state.desktopHeaderCollapsed,
  );
  const setDesktopHeaderCollapsed = useUIStore(
    (state) => state.setDesktopHeaderCollapsed,
  );
  const setTranslationTargetLanguage = useUIStore(
    (state) => state.setTranslationTargetLanguage,
  );

  const leftScrollRef = useRef<HTMLDivElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const isProgrammaticScrollRef = useRef<'left' | 'right' | null>(null);
  const scrollSyncRafRef = useRef<number | null>(null);
  const lastScrollTopRef = useRef<{ left: number; right: number }>({
    left: 0,
    right: 0,
  });
  const barToggleCooldownUntilRef = useRef<number>(0);

  const [isCompareBarHidden, setIsCompareBarHidden] = useState(false);

  useEffect(() => {
    setIsCompareBarHidden(false);
    lastScrollTopRef.current = { left: 0, right: 0 };
  }, [primaryStory.id, compareStory?.id, primaryChapterIdx, compareChapterIdx]);

  useEffect(() => {
    return () => {
      if (scrollSyncRafRef.current !== null) {
        cancelAnimationFrame(scrollSyncRafRef.current);
      }
    };
  }, []);

  const [mobileActiveTab, setMobileActiveTab] = useState<'left' | 'right'>(
    'left',
  );
  const [pickerTargetSide, setPickerTargetSide] = useState<
    'left' | 'right' | null
  >(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);

  // Audio arbitration across both panes
  const [activeAudioPane, setActiveAudioPane] = useState<
    'left' | 'right' | null
  >(null);
  const [leftStopSignal, setLeftStopSignal] = useState(0);
  const [rightStopSignal, setRightStopSignal] = useState(0);
  const [audioStates, setAudioStates] = useState<
    Partial<Record<'left' | 'right', PaneAudioState>>
  >({});

  // Word-lookup arbitration across both panes
  const [activeLookupPane, setActiveLookupPane] = useState<
    'left' | 'right' | null
  >(null);
  const [leftClearSignal, setLeftClearSignal] = useState(0);
  const [rightClearSignal, setRightClearSignal] = useState(0);
  const [lookupControllers, setLookupControllers] = useState<
    Partial<Record<'left' | 'right', PaneLookupController>>
  >({});

  const handleRequestAudioFocus = useCallback((paneId: 'left' | 'right') => {
    setActiveAudioPane(paneId);
    if (paneId === 'left') {
      setRightStopSignal((n) => n + 1);
    } else {
      setLeftStopSignal((n) => n + 1);
    }
  }, []);

  const handleAudioStateChange = useCallback((state: PaneAudioState) => {
    setAudioStates((prev) => {
      const existing = prev[state.paneId];
      if (
        existing &&
        existing.storyTitle === state.storyTitle &&
        existing.language === state.language &&
        existing.isSpeaking === state.isSpeaking &&
        existing.isPaused === state.isPaused &&
        existing.speechRate === state.speechRate &&
        existing.onPlayPause === state.onPlayPause &&
        existing.onStop === state.onStop &&
        existing.setSpeechRate === state.setSpeechRate
      ) {
        return prev;
      }
      return {
        ...prev,
        [state.paneId]: state,
      };
    });
  }, []);

  const handleActivateLookup = useCallback((paneId: 'left' | 'right') => {
    setActiveLookupPane(paneId);
    if (paneId === 'left') {
      setRightClearSignal((n) => n + 1);
    } else {
      setLeftClearSignal((n) => n + 1);
    }
  }, []);

  const handleLookupStateChange = useCallback(
    (controller: PaneLookupController) => {
      setLookupControllers((prev) => {
        const existing = prev[controller.paneId];
        if (
          existing &&
          existing.story === controller.story &&
          existing.selectedWord === controller.selectedWord &&
          existing.isSaved === controller.isSaved &&
          existing.hasPrev === controller.hasPrev &&
          existing.hasNext === controller.hasNext &&
          existing.selectedWordRange === controller.selectedWordRange &&
          existing.activeHighlight === controller.activeHighlight &&
          existing.autoPlayWord === controller.autoPlayWord &&
          existing.isDrawerOpen === controller.isDrawerOpen &&
          existing.selectionSource === controller.selectionSource &&
          existing.canHighlight === controller.canHighlight &&
          existing.setSelectedWord === controller.setSelectedWord &&
          existing.clearSelection === controller.clearSelection &&
          existing.openTranslationDrawer === controller.openTranslationDrawer &&
          existing.handleFetchTranslation ===
            controller.handleFetchTranslation &&
          existing.handleSaveWordRecord === controller.handleSaveWordRecord &&
          existing.handlePlayWord === controller.handlePlayWord &&
          existing.onResumeChapterFromWord ===
            controller.onResumeChapterFromWord &&
          existing.handleRemoveWordRecord ===
            controller.handleRemoveWordRecord &&
          existing.onNavigatePrev === controller.onNavigatePrev &&
          existing.onNavigateNext === controller.onNavigateNext &&
          existing.onSelectHighlightColor ===
            controller.onSelectHighlightColor &&
          existing.onSaveHighlightNote === controller.onSaveHighlightNote &&
          existing.onDeleteHighlight === controller.onDeleteHighlight &&
          existing.setAutoPlayWord === controller.setAutoPlayWord
        ) {
          return prev;
        }
        return {
          ...prev,
          [controller.paneId]: controller,
        };
      });
    },
    [],
  );

  // Auto-hide Top Compare Bar on scroll + Proportional Scroll Sync
  const handlePaneScroll = useCallback(
    (source: 'left' | 'right') => {
      if (isProgrammaticScrollRef.current === source) return;

      const sourceEl =
        source === 'left' ? leftScrollRef.current : rightScrollRef.current;
      const targetEl =
        source === 'left' ? rightScrollRef.current : leftScrollRef.current;
      const targetSide = source === 'left' ? 'right' : 'left';

      if (!sourceEl) return;

      // Update Top Compare Bar visibility based on user scroll direction
      const currentTop = sourceEl.scrollTop;
      const prevTop = lastScrollTopRef.current[source];
      const delta = currentTop - prevTop;
      const maxScroll = sourceEl.scrollHeight - sourceEl.clientHeight;
      lastScrollTopRef.current[source] = currentTop;

      if (Date.now() >= barToggleCooldownUntilRef.current) {
        if (currentTop <= 16) {
          setIsCompareBarHidden((hidden) => {
            if (!hidden) return false;
            barToggleCooldownUntilRef.current = Date.now() + 250;
            return false;
          });
        } else if (delta > 10 && currentTop > 48 && maxScroll > 120) {
          setIsCompareBarHidden((hidden) => {
            if (hidden) return true;
            barToggleCooldownUntilRef.current = Date.now() + 250;
            return true;
          });
        } else if (delta < -14) {
          setIsCompareBarHidden((hidden) => {
            if (!hidden) return false;
            barToggleCooldownUntilRef.current = Date.now() + 250;
            return false;
          });
        }
      }

      if (!compareSyncScroll || !targetEl) return;
      const sourceScrollable = Math.max(
        1,
        sourceEl.scrollHeight - sourceEl.clientHeight,
      );
      const targetScrollable = Math.max(
        0,
        targetEl.scrollHeight - targetEl.clientHeight,
      );
      const ratio = sourceEl.scrollTop / sourceScrollable;
      const nextScrollTop = ratio * targetScrollable;

      if (Math.abs(targetEl.scrollTop - nextScrollTop) < 0.5) return;

      isProgrammaticScrollRef.current = targetSide;
      lastScrollTopRef.current[targetSide] = nextScrollTop;
      targetEl.scrollTop = nextScrollTop;

      if (scrollSyncRafRef.current !== null) {
        cancelAnimationFrame(scrollSyncRafRef.current);
      }
      scrollSyncRafRef.current = requestAnimationFrame(() => {
        scrollSyncRafRef.current = null;
        if (isProgrammaticScrollRef.current === targetSide) {
          isProgrammaticScrollRef.current = null;
        }
      });
    },
    [compareSyncScroll],
  );

  const handleLeftScroll = useCallback(
    () => handlePaneScroll('left'),
    [handlePaneScroll],
  );
  const handleRightScroll = useCallback(
    () => handlePaneScroll('right'),
    [handlePaneScroll],
  );
  const handleRequestLeftAudioFocus = useCallback(
    () => handleRequestAudioFocus('left'),
    [handleRequestAudioFocus],
  );
  const handleRequestRightAudioFocus = useCallback(
    () => handleRequestAudioFocus('right'),
    [handleRequestAudioFocus],
  );
  const handleOpenLeftPicker = useCallback(() => {
    setPickerTargetSide('left');
  }, []);
  const handleOpenRightPicker = useCallback(() => {
    setPickerTargetSide('right');
  }, []);
  const handleUnlockChapterSync = useCallback(() => {
    onSetSyncChapters(false);
  }, [onSetSyncChapters]);
  const handleNeedPreferredLanguage = useCallback(() => {
    setShowLanguageModal(true);
  }, []);

  const maxSyncedChapters = useMemo(() => {
    const leftCount = primaryStory.chapters?.length ?? 0;
    const rightCount = compareStory?.chapters?.length ?? 0;
    return Math.max(leftCount, rightCount, 1);
  }, [compareStory?.chapters?.length, primaryStory.chapters?.length]);

  const primaryChaptersCount = primaryStory.chapters?.length ?? 1;
  const handleSyncedChapterChange = useCallback(
    (idx: number) => {
      const clampedPrimary = Math.max(
        0,
        Math.min(idx, Math.max(0, primaryChaptersCount - 1)),
      );
      onSelectPrimaryChapter(clampedPrimary);
      onSelectCompareChapter(idx);
    },
    [onSelectCompareChapter, onSelectPrimaryChapter, primaryChaptersCount],
  );

  const handleToggleSyncChapters = () => {
    const next = !syncChapters;
    onSetSyncChapters(next);
    if (next && compareStory) {
      onSelectCompareChapter(primaryChapterIdx);
    }
  };

  const handlePickerSelectBook = (book: Story) => {
    if (pickerTargetSide === 'left') {
      if (compareStory && book.id === compareStory.id) {
        onSwapStories();
        return;
      }
      // Replace left by closing current comparison onto new book? Easier: open as compare then swap if needed
      onOpenCompareStory(book, { preserveSyncChapters: false });
      return;
    }
    if (book.id === primaryStory.id) return;
    onOpenCompareStory(book);
  };

  const activeLookup = activeLookupPane
    ? lookupControllers[activeLookupPane]
    : undefined;
  const activeAudio = activeAudioPane
    ? audioStates[activeAudioPane]
    : undefined;

  const isAnyAudioActive = Boolean(
    activeAudio && (activeAudio.isSpeaking || activeAudio.isPaused),
  );

  const handleSwitchMobileTab = useCallback(
    (nextTab: 'left' | 'right') => {
      if (nextTab === mobileActiveTab) return;
      if (compareSyncScroll && typeof window !== 'undefined') {
        const scrollable = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight,
        );
        const ratio = window.scrollY / scrollable;
        setMobileActiveTab(nextTab);
        requestAnimationFrame(() => {
          const nextScrollable = Math.max(
            0,
            document.documentElement.scrollHeight - window.innerHeight,
          );
          window.scrollTo({ top: ratio * nextScrollable, behavior: 'auto' });
        });
        return;
      }
      setMobileActiveTab(nextTab);
    },
    [compareSyncScroll, mobileActiveTab],
  );

  const outerContainerClass = isZenMode
    ? 'px-2 sm:px-4 py-2 phone-landscape:py-1 sbs:h-[100dvh] sbs:flex sbs:flex-col'
    : desktopHeaderCollapsed
      ? 'sbs:h-[calc(100dvh-1rem)] phone-landscape:h-[calc(100dvh-0.5rem)] sbs:flex sbs:flex-col'
      : 'sbs:h-[calc(100dvh-4.75rem)] phone-landscape:h-[calc(100dvh-0.5rem)] sbs:flex sbs:flex-col';

  return (
    <div className={outerContainerClass}>
      {/* Top Compare Bar (auto-hides on downward scroll in sbs mode) */}
      <div
        className={`grid shrink-0 transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
          isCompareBarHidden
            ? 'grid-rows-[1fr] mb-3 sbs:grid-rows-[0fr] sbs:opacity-0 sbs:mb-0 sbs:pointer-events-none'
            : 'grid-rows-[1fr] opacity-100 mb-3 phone-landscape:mb-1.5'
        }`}
      >
        <div className="overflow-hidden">
          <div className="bg-tj-bg-card border border-tj-border-main rounded-2xl p-1.5 sm:p-2.5 phone-landscape:p-1 phone-landscape:rounded-xl flex flex-wrap phone-landscape:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 phone-landscape:gap-1 shadow-xs">
            {/* Left Controls */}
            <div className="flex flex-wrap phone-landscape:flex-nowrap items-center gap-1.5 phone-landscape:gap-1">
              {!isZenMode && desktopHeaderCollapsed && (
                <button
                  type="button"
                  onClick={() => setDesktopHeaderCollapsed(false)}
                  className="hidden sbs:inline-flex phone-landscape:hidden items-center gap-1 h-8 px-2 rounded-xl border border-tj-border-main bg-tj-bg-recessed/70 hover:bg-tj-bg-recessed text-xs font-semibold text-tj-text-main cursor-pointer transition-colors"
                  title="Show top navigation bar"
                  aria-label="Show top navigation bar"
                >
                  <img
                    src="/tj-logo.svg"
                    alt=""
                    className="w-4 h-4 rounded-xs"
                  />
                  <ChevronDown className="w-3.5 h-3.5 text-tj-text-muted" />
                </button>
              )}

              <button
                type="button"
                onClick={onExitReader}
                className="h-8 px-2.5 phone-landscape:h-7 phone-landscape:px-2 rounded-xl border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center gap-1 cursor-pointer transition-colors"
                title="Back to library"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline phone-landscape:hidden">
                  Library
                </span>
              </button>

              <button
                type="button"
                onClick={onSwapStories}
                disabled={!compareStory}
                className="h-8 px-2.5 phone-landscape:h-7 phone-landscape:px-2 rounded-xl border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-40 flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Swap left and right books"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="hidden md:inline phone-landscape:hidden">
                  Swap
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCompareSyncScroll(!compareSyncScroll)}
                className={`h-8 px-2.5 phone-landscape:h-7 phone-landscape:px-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  compareSyncScroll
                    ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                    : 'border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed'
                }`}
                title="Toggle proportional scroll sync between panes"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline phone-landscape:hidden">
                  Sync Scroll
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleSyncChapters}
                className={`h-8 px-2.5 phone-landscape:h-7 phone-landscape:px-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                  syncChapters
                    ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                    : 'border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed'
                }`}
                title={
                  syncChapters
                    ? 'Chapters are synced — click to navigate independently'
                    : 'Chapters are independent — click to sync together'
                }
              >
                {syncChapters ? (
                  <Link2 className="w-3.5 h-3.5" />
                ) : (
                  <Unlink2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline phone-landscape:hidden">
                  Sync Ch
                </span>
              </button>
            </div>

            {/* Center Shared Chapter Selector (when Sync Chapters is ON) */}
            {syncChapters && (
              <div className="flex items-center gap-1.5 phone-landscape:gap-1 order-3 sbs:order-2 w-full sbs:w-auto phone-landscape:min-w-0 phone-landscape:flex-1 justify-center">
                <button
                  type="button"
                  disabled={primaryChapterIdx <= 0}
                  onClick={() =>
                    handleSyncedChapterChange(primaryChapterIdx - 1)
                  }
                  className="h-8 w-8 phone-landscape:h-7 phone-landscape:w-7 rounded-xl border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer shrink-0"
                  title="Previous chapter"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={Math.min(primaryChapterIdx, maxSyncedChapters - 1)}
                  onChange={(e) =>
                    handleSyncedChapterChange(parseInt(e.target.value, 10))
                  }
                  aria-label="Synced chapter selector"
                  className="h-8 px-2.5 phone-landscape:h-7 phone-landscape:px-2 phone-landscape:max-w-[170px] phone-landscape:min-w-0 rounded-xl border border-tj-border-main bg-tj-bg-recessed/60 text-xs font-semibold text-tj-text-main max-w-[220px] truncate cursor-pointer"
                >
                  {Array.from({ length: maxSyncedChapters }, (_, idx) => {
                    const leftCh = primaryStory.chapters?.[idx];
                    const label = leftCh
                      ? `Ch ${idx + 1}: ${leftCh.title}`
                      : `Chapter ${idx + 1}`;
                    return (
                      <option
                        key={leftCh?.chapterNumber ?? `ch-${idx + 1}`}
                        value={idx}
                      >
                        {label}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  disabled={primaryChapterIdx >= maxSyncedChapters - 1}
                  onClick={() =>
                    handleSyncedChapterChange(primaryChapterIdx + 1)
                  }
                  className="h-8 w-8 phone-landscape:h-7 phone-landscape:w-7 rounded-xl border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer shrink-0"
                  title="Next chapter"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Right Controls */}
            <div className="flex items-center gap-1.5 phone-landscape:gap-1 order-2 sbs:order-3 shrink-0">
              {/* Mobile Layout Toggle */}
              <button
                type="button"
                onClick={() =>
                  setCompareMobileLayout(
                    compareMobileLayout === 'tabs' ? 'stacked' : 'tabs',
                  )
                }
                className="sbs:hidden h-8 w-8 rounded-xl border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer"
                title={
                  compareMobileLayout === 'tabs'
                    ? 'Switch to stacked split view'
                    : 'Switch to tabbed view'
                }
              >
                {compareMobileLayout === 'tabs' ? (
                  <Rows2 className="w-4 h-4" />
                ) : (
                  <SquareStack className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="h-8 w-8 phone-landscape:h-7 phone-landscape:w-7 rounded-xl border border-tj-border-main text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer"
                title="Shared reader settings"
              >
                <Settings2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setIsZenMode(!isZenMode)}
                className="h-8 px-2.5 phone-landscape:h-7 phone-landscape:w-7 phone-landscape:px-0 rounded-xl border border-tj-border-main text-xs font-semibold text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center gap-1.5 cursor-pointer"
                title={isZenMode ? 'Exit Zen Mode' : 'Enter Zen Mode'}
              >
                {isZenMode ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
                <span className="hidden sm:inline phone-landscape:hidden">
                  {isZenMode ? 'Exit' : 'Zen'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Tabs Switcher (sticky so it stays accessible after header scrolls away) */}
      {compareMobileLayout === 'tabs' && (
        <div className="sbs:hidden sticky top-0 z-30 mb-2 shadow-xs grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-tj-bg-recessed/95 backdrop-blur-sm border border-tj-border-main">
          <button
            type="button"
            onClick={() => handleSwitchMobileTab('left')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold truncate cursor-pointer transition-colors ${
              mobileActiveTab === 'left'
                ? 'bg-tj-bg-card text-tj-text-main shadow-xs'
                : 'text-tj-text-muted'
            }`}
          >
            {formatEditionBadge(primaryStory)}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMobileTab('right')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold truncate cursor-pointer transition-colors ${
              mobileActiveTab === 'right'
                ? 'bg-tj-bg-card text-tj-text-main shadow-xs'
                : 'text-tj-text-muted'
            }`}
          >
            {compareStory ? formatEditionBadge(compareStory) : 'Loading…'}
          </button>
        </div>
      )}

      {/* Two Independent Panes */}
      <div
        className={`grid ${
          compareMobileLayout === 'stacked'
            ? 'grid-cols-1 gap-3 sbs:grid-cols-2 sbs:gap-3 phone-landscape:gap-1.5'
            : 'grid-cols-1 sbs:grid-cols-2 sbs:gap-3 phone-landscape:gap-1.5'
        } sbs:flex-1 sbs:min-h-0`}
      >
        <ReaderPane
          paneId="left"
          story={primaryStory}
          chapterIdx={primaryChapterIdx}
          onSelectChapter={onSelectPrimaryChapter}
          syncChapters={syncChapters}
          syncedTotalChapters={maxSyncedChapters}
          onSelectSyncedChapter={handleSyncedChapterChange}
          onUnlockChapterSync={handleUnlockChapterSync}
          scrollContainerRef={leftScrollRef}
          onScroll={handleLeftScroll}
          onRequestAudioFocus={handleRequestLeftAudioFocus}
          stopSpeechSignal={leftStopSignal}
          onAudioStateChange={handleAudioStateChange}
          isActiveLookupPane={activeLookupPane === 'left'}
          onActivateLookup={handleActivateLookup}
          onLookupStateChange={handleLookupStateChange}
          clearSelectionSignal={leftClearSignal}
          onNeedPreferredLanguage={handleNeedPreferredLanguage}
          currentUser={currentUser}
          isOnline={isOnline}
          savedVocab={savedVocab}
          onSaveWord={onSaveWord}
          onRemoveWord={onRemoveWord}
          onOpenAuth={onOpenAuth}
          onShowAlert={onShowAlert}
          onContinueConversion={onContinueConversion}
          onOpenBookPicker={handleOpenLeftPicker}
          onPromoteToFullView={onCloseCompareStory}
          onClosePane={onClosePrimaryKeepCompare}
          useNaturalScrollOnMobile={compareMobileLayout === 'tabs'}
          className={
            compareMobileLayout === 'tabs'
              ? mobileActiveTab === 'left'
                ? 'flex sbs:h-full'
                : 'hidden sbs:flex sbs:h-full'
              : 'flex h-[47dvh] sbs:h-full'
          }
        />

        <ReaderPane
          paneId="right"
          story={compareStory}
          isLoading={Boolean(loadingCompareStoryId && !compareStory)}
          chapterIdx={compareChapterIdx}
          onSelectChapter={onSelectCompareChapter}
          syncChapters={syncChapters}
          syncedTotalChapters={maxSyncedChapters}
          onSelectSyncedChapter={handleSyncedChapterChange}
          onUnlockChapterSync={handleUnlockChapterSync}
          scrollContainerRef={rightScrollRef}
          onScroll={handleRightScroll}
          onRequestAudioFocus={handleRequestRightAudioFocus}
          stopSpeechSignal={rightStopSignal}
          onAudioStateChange={handleAudioStateChange}
          isActiveLookupPane={activeLookupPane === 'right'}
          onActivateLookup={handleActivateLookup}
          onLookupStateChange={handleLookupStateChange}
          clearSelectionSignal={rightClearSignal}
          onNeedPreferredLanguage={handleNeedPreferredLanguage}
          currentUser={currentUser}
          isOnline={isOnline}
          savedVocab={savedVocab}
          onSaveWord={onSaveWord}
          onRemoveWord={onRemoveWord}
          onOpenAuth={onOpenAuth}
          onShowAlert={onShowAlert}
          onContinueConversion={onContinueConversion}
          onOpenBookPicker={handleOpenRightPicker}
          onPromoteToFullView={onClosePrimaryKeepCompare}
          onClosePane={onCloseCompareStory}
          useNaturalScrollOnMobile={compareMobileLayout === 'tabs'}
          className={
            compareMobileLayout === 'tabs'
              ? mobileActiveTab === 'right'
                ? 'flex sbs:h-full'
                : 'hidden sbs:flex sbs:h-full'
              : 'flex h-[47dvh] sbs:h-full'
          }
        />
      </div>

      {/* Single Shared On-Demand Translation Drawer */}
      {activeLookup && (
        <TranslationToast
          isOnline={isOnline}
          selectedWord={activeLookup.selectedWord}
          setSelectedWord={activeLookup.setSelectedWord}
          isDrawerOpen={activeLookup.isDrawerOpen}
          onOpenDrawer={activeLookup.openTranslationDrawer}
          onCollapseDrawer={activeLookup.collapseDrawer}
          onClose={activeLookup.closeSelection}
          story={activeLookup.story}
          currentUser={currentUser}
          handleFetchTranslation={() => {
            void activeLookup.handleFetchTranslation();
          }}
          handleSaveWordRecord={activeLookup.handleSaveWordRecord}
          handlePlayWord={activeLookup.handlePlayWord}
          onResumeChapterFromWord={activeLookup.onResumeChapterFromWord}
          isSaved={activeLookup.isSaved}
          handleRemoveWordRecord={activeLookup.handleRemoveWordRecord}
          hasPrev={activeLookup.hasPrev}
          hasNext={activeLookup.hasNext}
          onNavigatePrev={activeLookup.onNavigatePrev}
          onNavigateNext={activeLookup.onNavigateNext}
          selectedWordRange={activeLookup.selectedWordRange}
          selectionSource={activeLookup.selectionSource}
          canHighlight={activeLookup.canHighlight}
          onPreserveSelectionForEdit={activeLookup.preserveSelectionForEdit}
          activeHighlight={activeLookup.activeHighlight}
          onSelectHighlightColor={activeLookup.onSelectHighlightColor}
          onSaveHighlightNote={activeLookup.onSaveHighlightNote}
          onDeleteHighlight={activeLookup.onDeleteHighlight}
          autoPlayWord={activeLookup.autoPlayWord}
          setAutoPlayWord={activeLookup.setAutoPlayWord}
          onOpenAuth={onOpenAuth}
        />
      )}

      {/* Single Shared Floating Media Controls */}
      {activeAudio && (
        <FloatingMediaControls
          isSpeaking={activeAudio.isSpeaking}
          isPaused={activeAudio.isPaused}
          onPlayPause={activeAudio.onPlayPause}
          onStop={activeAudio.onStop}
          speechRate={activeAudio.speechRate}
          setSpeechRate={activeAudio.setSpeechRate}
          isVisible={isAnyAudioActive}
          isZenMode={isZenMode}
        />
      )}

      {/* Preferred Translation Language Modal */}
      <PreferredLanguageModal
        isOpen={showLanguageModal}
        onClose={() => setShowLanguageModal(false)}
        onConfirm={(lang) => {
          setTranslationTargetLanguage(lang);
          setShowLanguageModal(false);
          if (activeLookup?.selectedWord) {
            void activeLookup.handleFetchTranslation(lang);
          }
        }}
      />

      {/* Book Picker Modal for Switching Left or Right Pane */}
      <CompareBookPickerModal
        isOpen={pickerTargetSide !== null}
        onClose={() => setPickerTargetSide(null)}
        currentPrimaryStory={primaryStory}
        excludeStoryId={
          pickerTargetSide === 'right' ? primaryStory.id : compareStory?.id
        }
        targetSide={pickerTargetSide ?? 'right'}
        allStories={allStories}
        cachedStoryIds={cachedStoryIds}
        isOnline={isOnline}
        currentUser={currentUser}
        onSelectBook={handlePickerSelectBook}
        onOpenConvertModal={onOpenConvertModal}
      />

      {/* Shared Reader Typography Settings Modal */}
      <AnimatePresence>
        {showSettingsModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md bg-tj-bg-card rounded-2xl border border-tj-border-main p-5 shadow-2xl space-y-4 text-tj-text-main"
            >
              <div className="flex items-center justify-between border-b border-tj-border-main pb-2.5">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-tj-primary" />
                  <h3 className="text-sm font-bold">Shared Reader Settings</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="p-1 rounded-full text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed cursor-pointer"
                  aria-label="Close reader settings"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Font Family */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-tj-text-muted">
                  Reading Font
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setUseSerif(true)}
                    className={`py-2 px-3 text-xs font-serif font-semibold rounded-xl border cursor-pointer ${
                      useSerif
                        ? 'border-tj-primary bg-tj-primary-light text-tj-primary'
                        : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                    }`}
                  >
                    Serif
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseSerif(false)}
                    className={`py-2 px-3 text-xs font-sans font-semibold rounded-xl border cursor-pointer ${
                      !useSerif
                        ? 'border-tj-primary bg-tj-primary-light text-tj-primary'
                        : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                    }`}
                  >
                    Sans-serif
                  </button>
                </div>
              </div>

              {/* Font Size */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-tj-text-muted">
                  Font Size ({fontSize}px)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFontSize(Math.max(14, fontSize - 2))}
                    className="h-9 px-3 rounded-xl border border-tj-border-main hover:bg-tj-bg-recessed cursor-pointer flex items-center justify-center"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <div className="flex-1 text-center text-xs font-mono font-bold">
                    {fontSize}px
                  </div>
                  <button
                    type="button"
                    onClick={() => setFontSize(Math.min(26, fontSize + 2))}
                    className="h-9 px-3 rounded-xl border border-tj-border-main hover:bg-tj-bg-recessed cursor-pointer flex items-center justify-center"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Line Spacing */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-tj-text-muted">
                  Line Spacing
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      'tight',
                      'normal',
                      'relaxed',
                      'loose',
                    ] as ReaderLineSpacing[]
                  ).map((spacing) => (
                    <button
                      key={spacing}
                      type="button"
                      onClick={() => setLineSpacing(spacing)}
                      className={`py-1.5 px-2 rounded-xl border text-xs capitalize font-semibold cursor-pointer ${
                        lineSpacing === spacing
                          ? 'border-tj-primary bg-tj-primary-light text-tj-primary'
                          : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                      }`}
                    >
                      {spacing}
                    </button>
                  ))}
                </div>
              </div>

              {/* Alignment */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-tj-text-muted">
                  Text Alignment
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { value: 'left', icon: AlignLeft, label: 'Left' },
                      { value: 'center', icon: AlignCenter, label: 'Center' },
                      { value: 'right', icon: AlignRight, label: 'Right' },
                      {
                        value: 'justify',
                        icon: AlignJustify,
                        label: 'Justify',
                      },
                    ] as const
                  ).map(({ value, icon: Icon, label }) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setAlignment(value)}
                      className={`py-1.5 px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                        alignment === value
                          ? 'border-tj-primary bg-tj-primary-light text-tj-primary'
                          : 'border-tj-border-main text-tj-text-muted hover:bg-tj-bg-recessed'
                      }`}
                      title={label}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
