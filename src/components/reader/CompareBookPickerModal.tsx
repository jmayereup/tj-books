import {
  BookOpen,
  Columns2,
  Languages,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IUser } from '../../services/types';
import { CEFR_LEVELS, type Story } from '../../types';
import {
  formatEditionBadge,
  getSiblingEditions,
  isComparableStory,
} from '../../utils/editionUtils';
import StoryBookCover from '../library/StoryBookCover';

interface CompareBookPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPrimaryStory: Story;
  excludeStoryId?: string | null;
  targetSide?: 'left' | 'right';
  allStories: Story[];
  cachedStoryIds: string[];
  isOnline: boolean;
  currentUser: IUser | null;
  onSelectBook: (story: Story) => void;
  onOpenConvertModal?: (story: Story) => void;
}

export default function CompareBookPickerModal({
  isOpen,
  onClose,
  currentPrimaryStory,
  excludeStoryId,
  targetSide = 'right',
  allStories,
  cachedStoryIds,
  isOnline,
  currentUser,
  onSelectBook,
  onOpenConvertModal,
}: CompareBookPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [cefrFilter, setCefrFilter] = useState<string>('all');

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setLangFilter('all');
      setCefrFilter('all');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const cachedSet = useMemo(() => new Set(cachedStoryIds), [cachedStoryIds]);

  const siblingEditions = useMemo(() => {
    return getSiblingEditions(
      currentPrimaryStory,
      allStories,
      currentUser,
    ).filter((s) => s.id !== excludeStoryId);
  }, [allStories, currentPrimaryStory, currentUser, excludeStoryId]);

  const siblingIds = useMemo(
    () => new Set(siblingEditions.map((s) => s.id)),
    [siblingEditions],
  );

  const comparableLibraryBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allStories.filter((s) => {
      if (!isComparableStory(s)) return false;
      if (s.id === excludeStoryId) return false;
      if (siblingIds.has(s.id)) return false;

      const isOwnerOrAdmin = Boolean(
        currentUser &&
          (s.creatorId === currentUser.uid || currentUser.isAdmin === true),
      );
      const isReadable =
        (s.isPublic !== false && s.copyrightFlag !== true) ||
        isOwnerOrAdmin ||
        !isOnline;
      if (!isReadable) return false;

      if (langFilter !== 'all' && s.language !== langFilter) return false;
      if (cefrFilter !== 'all' && s.cefrLevel !== cefrFilter) return false;

      if (q) {
        const haystack =
          `${s.title} ${s.language} ${s.cefrLevel} ${s.genre}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    allStories,
    cefrFilter,
    currentUser,
    excludeStoryId,
    isOnline,
    langFilter,
    searchQuery,
    siblingIds,
  ]);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const s of allStories) {
      if (isComparableStory(s) && s.language) {
        langs.add(s.language);
      }
    }
    return Array.from(langs).sort((a, b) => a.localeCompare(b));
  }, [allStories]);

  const isPrimaryPublicConvertible =
    currentPrimaryStory.isPublic !== false &&
    currentPrimaryStory.copyrightFlag !== true;
  const isPrimaryOwnerOrAdmin = Boolean(
    currentUser &&
      (currentPrimaryStory.creatorId === currentUser.uid ||
        currentUser.isAdmin === true),
  );
  const canConvertPrimary = Boolean(
    onOpenConvertModal &&
      isComparableStory(currentPrimaryStory) &&
      (currentPrimaryStory.chapters?.length ?? 0) > 0 &&
      (isPrimaryPublicConvertible || isPrimaryOwnerOrAdmin),
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const renderStoryRow = (story: Story, isSibling = false) => {
    const isCached = cachedSet.has(story.id);
    const isDisabledOffline = !isOnline && !isCached;
    const chaptersLoaded = story.chaptersCount ?? story.chapters?.length ?? 0;

    return (
      <button
        key={story.id}
        type="button"
        disabled={isDisabledOffline}
        onClick={() => {
          onSelectBook(story);
          onClose();
        }}
        className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl border transition-all ${
          isDisabledOffline
            ? 'opacity-50 cursor-not-allowed border-tj-border-main bg-tj-bg-recessed/50'
            : isSibling
              ? 'cursor-pointer border-tj-primary/30 bg-tj-primary-light/40 hover:bg-tj-primary-light hover:border-tj-primary'
              : 'cursor-pointer border-tj-border-main bg-tj-bg-card hover:bg-tj-bg-recessed hover:border-tj-text-muted/40'
        }`}
      >
        <div className="w-10 h-14 rounded-md overflow-hidden shrink-0 border border-tj-border-main bg-tj-bg-recessed">
          <StoryBookCover story={story} size="compact" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <p className="text-sm font-serif font-bold text-tj-text-main truncate">
              {story.title}
            </p>
            {isSibling && (
              <span className="shrink-0 text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-tj-success-light text-tj-success">
                Version
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-tj-text-muted">
            <span className="px-1.5 py-0.5 rounded bg-tj-bg-recessed border border-tj-border-main text-tj-text-main font-semibold">
              {formatEditionBadge(story)}
            </span>
            <span>
              {chaptersLoaded}/{story.totalChapters} ch
            </span>
            {isDisabledOffline && (
              <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            )}
          </div>
        </div>
        <div className="shrink-0 text-tj-text-muted">
          <BookOpen className="w-4 h-4" />
        </div>
      </button>
    );
  };

  return createPortal(
    <AnimatePresence>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop click closes modal */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Backdrop click closes modal */}
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          className="bg-tj-bg-card border border-tj-border-main rounded-2xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden text-tj-text-main"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-tj-border-main">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-tj-bg-recessed border border-tj-border-main text-tj-primary shrink-0">
                <Columns2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Choose Book for {targetSide === 'left' ? 'Left' : 'Right'}{' '}
                  Pane
                </h2>
                <p className="text-xs text-tj-text-muted mt-0.5">
                  Pick another version of this book or any book from the
                  library.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed transition-colors cursor-pointer"
              aria-label="Close book picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* Section 1: Other Versions of This Book */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-mono uppercase tracking-wider font-bold text-tj-text-muted">
                  Other Versions of This Book ({siblingEditions.length})
                </h3>
                {canConvertPrimary && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenConvertModal?.(currentPrimaryStory);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-tj-success hover:underline cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>
                      {isPrimaryPublicConvertible
                        ? 'Convert or import a version…'
                        : 'Import a linked version…'}
                    </span>
                  </button>
                )}
              </div>

              {siblingEditions.length > 0 ? (
                <div className="space-y-2">
                  {siblingEditions.map((ed) => renderStoryRow(ed, true))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-tj-bg-recessed border border-tj-border-main text-xs text-tj-text-muted flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>No other versions of this book exist yet.</span>
                  {canConvertPrimary && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenConvertModal?.(currentPrimaryStory);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span>
                        {isPrimaryPublicConvertible
                          ? 'Convert / Import'
                          : 'Import Version'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Section 2: All Library Books */}
            <section className="space-y-3 border-t border-tj-border-main pt-4">
              <h3 className="text-[11px] font-mono uppercase tracking-wider font-bold text-tj-text-muted">
                All Library Books ({comparableLibraryBooks.length})
              </h3>

              {/* Search + Language Filter */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-tj-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, language, or genre…"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-tj-border-main bg-tj-bg-recessed/50 text-sm text-tj-text-main placeholder:text-tj-text-muted focus:outline-none focus:border-tj-primary"
                  />
                </div>
                <select
                  value={langFilter}
                  onChange={(e) => setLangFilter(e.target.value)}
                  aria-label="Filter by language"
                  className="px-3 py-2 rounded-xl border border-tj-border-main bg-tj-bg-recessed/50 text-xs font-semibold text-tj-text-main focus:outline-none focus:border-tj-primary cursor-pointer"
                >
                  <option value="all">All languages</option>
                  {availableLanguages.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              {/* CEFR Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCefrFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                    cefrFilter === 'all'
                      ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                      : 'bg-tj-bg-recessed text-tj-text-muted border-tj-border-main hover:text-tj-text-main'
                  }`}
                >
                  All
                </button>
                {CEFR_LEVELS.map((lvl) => (
                  <button
                    key={lvl.code}
                    type="button"
                    onClick={() =>
                      setCefrFilter(cefrFilter === lvl.code ? 'all' : lvl.code)
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                      cefrFilter === lvl.code
                        ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                        : 'bg-tj-bg-recessed text-tj-text-muted border-tj-border-main hover:text-tj-text-main'
                    }`}
                  >
                    {lvl.code}
                  </button>
                ))}
              </div>

              {/* Results */}
              {comparableLibraryBooks.length > 0 ? (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {comparableLibraryBooks.map((s) => renderStoryRow(s, false))}
                </div>
              ) : (
                <p className="text-xs text-tj-text-muted py-6 text-center">
                  No books match your search.
                </p>
              )}
            </section>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body,
  );
}
