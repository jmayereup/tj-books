import { Check, Link2, Lock, RefreshCw, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IUser } from '../../services/types';
import { CEFR_LEVELS, type Story } from '../../types';
import {
  formatEditionBadge,
  isComparableStory,
} from '../../utils/editionUtils';
import StoryBookCover from '../library/StoryBookCover';

type ScopeFilter = 'all' | 'mine' | 'public';

interface LinkExistingBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  allStories: Story[];
  currentUser: IUser | null;
  selectedStoryId?: string | null;
  excludeStoryId?: string | null;
  privateStoriesLoading?: boolean;
  onRefreshPrivateStories?: () => void;
  onSelectBook: (story: Story) => void;
}

export default function LinkExistingBookModal({
  isOpen,
  onClose,
  allStories,
  currentUser,
  selectedStoryId,
  excludeStoryId,
  privateStoriesLoading = false,
  onRefreshPrivateStories,
  onSelectBook,
}: LinkExistingBookModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [langFilter, setLangFilter] = useState<string>('all');
  const [cefrFilter, setCefrFilter] = useState<string>('all');

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setScopeFilter('all');
      setLangFilter('all');
      setCefrFilter('all');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const readableStories = useMemo(() => {
    return allStories.filter((s) => {
      if (!isComparableStory(s)) return false;
      if (excludeStoryId && s.id === excludeStoryId) return false;
      const isPublicReadable = s.isPublic !== false && s.copyrightFlag !== true;
      const isOwnerOrAdmin = Boolean(
        currentUser &&
          (s.creatorId === currentUser.uid || currentUser.isAdmin === true),
      );
      return isPublicReadable || isOwnerOrAdmin;
    });
  }, [allStories, currentUser, excludeStoryId]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return readableStories.filter((s) => {
      if (currentUser) {
        if (scopeFilter === 'mine' && s.creatorId !== currentUser.uid) {
          return false;
        }
        if (
          scopeFilter === 'public' &&
          (s.isPublic === false || s.copyrightFlag === true)
        ) {
          return false;
        }
      }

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
    cefrFilter,
    currentUser,
    langFilter,
    readableStories,
    scopeFilter,
    searchQuery,
  ]);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const s of readableStories) {
      if (s.language) langs.add(s.language);
    }
    return Array.from(langs).sort((a, b) => a.localeCompare(b));
  }, [readableStories]);

  if (!isOpen || typeof document === 'undefined') return null;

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
                <Link2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Link to an Existing Book
                </h2>
                <p className="text-xs text-tj-text-muted mt-0.5">
                  Pair this book with another text for side-by-side reading with
                  synced chapters.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed transition-colors cursor-pointer"
              aria-label="Close link book modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
            {/* Scope Filter Pills & Private Refresh */}
            {currentUser && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All Books' },
                      { id: 'mine', label: 'My Books' },
                      { id: 'public', label: 'Public Library' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setScopeFilter(tab.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        scopeFilter === tab.id
                          ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                          : 'bg-tj-bg-recessed text-tj-text-muted border-tj-border-main hover:text-tj-text-main'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {onRefreshPrivateStories && (
                  <button
                    type="button"
                    disabled={privateStoriesLoading}
                    onClick={onRefreshPrivateStories}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-tj-border-main bg-tj-bg-recessed text-[11px] font-semibold text-tj-text-muted hover:text-tj-text-main cursor-pointer disabled:opacity-50 transition-colors"
                    title="Refresh your private books"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${privateStoriesLoading ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {privateStoriesLoading ? 'Syncing…' : 'Sync Private'}
                    </span>
                  </button>
                )}
              </div>
            )}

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
            <div className="text-[11px] font-mono uppercase tracking-wider font-bold text-tj-text-muted pt-1">
              Matching Books ({filteredBooks.length})
            </div>

            {filteredBooks.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredBooks.map((story) => {
                  const isSelected = story.id === selectedStoryId;
                  const chaptersLoaded =
                    story.chaptersCount ?? story.chapters?.length ?? 0;

                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => {
                        onSelectBook(story);
                        onClose();
                      }}
                      className={`w-full text-left flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-tj-primary bg-tj-primary-light/50 hover:bg-tj-primary-light'
                          : 'border-tj-border-main bg-tj-bg-card hover:bg-tj-bg-recessed hover:border-tj-text-muted/40'
                      }`}
                    >
                      <div className="w-10 h-14 rounded-md overflow-hidden shrink-0 border border-tj-border-main bg-tj-bg-recessed">
                        <StoryBookCover story={story} size="compact" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-serif font-bold text-tj-text-main truncate max-w-full">
                            {story.title}
                          </p>
                          {story.isPublic === false && (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                              <Lock className="w-2.5 h-2.5" />
                              Private
                            </span>
                          )}
                          {isSelected && (
                            <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-tj-success-light text-tj-success">
                              <Check className="w-2.5 h-2.5" />
                              Selected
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
                        </div>
                      </div>
                      <div className="shrink-0 text-tj-text-muted">
                        <Link2 className="w-4 h-4" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-tj-text-muted py-6 text-center">
                No books match your search.
              </p>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body,
  );
}
