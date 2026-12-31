import { AlertCircle, Check, Link2, Loader2, Lock, Pencil, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { StoryMetadataUpdate } from '../../services/db';
import type { IUser } from '../../services/types';
import {
  CEFR_LEVELS,
  GENRES,
  type Story,
  SUPPORTED_LANGUAGES,
  WRITING_TYPE_GENRES,
} from '../../types';
import { formatEditionBadge, isComparableStory } from '../../utils/editionUtils';
import LinkExistingBookModal from '../creator/LinkExistingBookModal';
import StoryBookCover from './StoryBookCover';

interface EditStoryMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  story: Story | null;
  onSave: (story: Story, updates: StoryMetadataUpdate) => Promise<void>;
  allStories?: Story[];
  currentUser?: IUser | null;
  privateStoriesLoading?: boolean;
  onRefreshPrivateStories?: () => void;
}

const GENRE_GROUPS = [
  { key: 'narrative', label: 'Narrative / Fiction' },
  { key: 'expository', label: 'Expository / Non-Fiction' },
  { key: 'analytical', label: 'Analytical' },
  { key: 'descriptive', label: 'Descriptive' },
] as const;

export default function EditStoryMetadataModal({
  isOpen,
  onClose,
  story,
  onSave,
  allStories = [],
  currentUser = null,
  privateStoriesLoading = false,
  onRefreshPrivateStories,
}: EditStoryMetadataModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cefrLevel, setCefrLevel] = useState('A1');
  const [genre, setGenre] = useState('adventure');
  const [language, setLanguage] = useState('English');
  const [translationLanguage, setTranslationLanguage] = useState('');
  const [editionGroupId, setEditionGroupId] = useState('');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen && story) {
      setTitle(story.title || '');
      setDescription(story.description || '');
      setCefrLevel(story.cefrLevel || 'A1');
      setGenre(story.genre || 'adventure');
      setLanguage(story.language || 'English');
      setTranslationLanguage(story.translationLanguage || '');
      setEditionGroupId(story.editionGroupId || '');
      setShowLinkModal(false);
      setError('');
      setIsSaving(false);
    }
  }, [isOpen, story]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !showLinkModal) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, showLinkModal, onClose]);

  const canManageSideBySideLink = Boolean(
    story &&
      !story.sourceStoryId &&
      !story.editionKey &&
      isComparableStory(story),
  );

  const dependentEditions = useMemo(() => {
    if (!story) return [];
    return allStories.filter(
      (s) =>
        s.id !== story.id &&
        (s.editionGroupId === story.id || s.sourceStoryId === story.id),
    );
  }, [allStories, story]);

  const hasDependentEditions = dependentEditions.length > 0;

  const linkedRepresentative = useMemo(() => {
    if (!story || !editionGroupId) return null;
    const byId = allStories.find(
      (s) => s.id === editionGroupId && s.id !== story.id,
    );
    if (byId) return byId;
    return (
      allStories.find(
        (s) =>
          s.id !== story.id &&
          (s.editionGroupId === editionGroupId || s.id === editionGroupId),
      ) || null
    );
  }, [allStories, editionGroupId, story]);

  if (!isOpen || !story) return null;

  const trimmedTitle = title.trim();
  const trimmedDescription = description.trim();
  const showTranslationLanguage =
    cefrLevel === 'Pre-A1' ||
    cefrLevel === 'A1' ||
    Boolean(story.translationLanguage);

  const hasChanges =
    trimmedTitle !== (story.title || '').trim() ||
    trimmedDescription !== (story.description || '').trim() ||
    cefrLevel !== (story.cefrLevel || '') ||
    genre !== (story.genre || '') ||
    language !== (story.language || '') ||
    (showTranslationLanguage &&
      translationLanguage !== (story.translationLanguage || '')) ||
    (canManageSideBySideLink &&
      !hasDependentEditions &&
      editionGroupId !== (story.editionGroupId || ''));

  const isLegacyGenre = Boolean(
    story.genre && !GENRES.some((g) => g.id === story.genre),
  );
  const isLegacyLanguage = Boolean(
    story.language &&
      !SUPPORTED_LANGUAGES.some((l) => l.name === story.language),
  );
  const isLegacyTranslationLanguage = Boolean(
    story.translationLanguage &&
      !SUPPORTED_LANGUAGES.some((l) => l.name === story.translationLanguage),
  );

  const selectedLevelObj = CEFR_LEVELS.find((l) => l.code === cefrLevel);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedTitle) {
      setError('Book title cannot be empty.');
      return;
    }
    if (!hasChanges) {
      onClose();
      return;
    }

    const updates: StoryMetadataUpdate = {};
    if (trimmedTitle !== (story.title || '').trim()) {
      updates.title = trimmedTitle;
    }
    if (trimmedDescription !== (story.description || '').trim()) {
      updates.description = trimmedDescription;
    }
    if (cefrLevel !== (story.cefrLevel || '')) {
      updates.cefrLevel = cefrLevel;
    }
    if (genre !== (story.genre || '')) {
      updates.genre = genre;
    }
    if (language !== (story.language || '')) {
      updates.language = language;
    }
    if (
      showTranslationLanguage &&
      translationLanguage !== (story.translationLanguage || '')
    ) {
      updates.translationLanguage = translationLanguage;
    }
    if (
      canManageSideBySideLink &&
      !hasDependentEditions &&
      editionGroupId !== (story.editionGroupId || '')
    ) {
      updates.editionGroupId = editionGroupId;
    }

    setIsSaving(true);
    setError('');
    try {
      await onSave(story, updates);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to update book metadata. Please try again.';
      setError(message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop click closes modal
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop click closes modal
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Prevent backdrop click propagation */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Prevent backdrop click propagation */}
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-tj-bg-card border border-tj-border-main rounded-2xl shadow-2xl select-text p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-tj-border-main">
          <div className="flex items-center gap-2 text-tj-text-main font-bold text-lg">
            <Pencil className="w-5 h-5 text-tj-primary" />
            <span>Edit Book Metadata</span>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-1 text-tj-text-muted hover:text-tj-text-main rounded-lg hover:bg-tj-bg-recessed transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {/* Book Title */}
          <div>
            <label
              htmlFor="edit-meta-title"
              className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
            >
              Book Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="edit-meta-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              required
              disabled={isSaving}
              placeholder="Enter book title"
              className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm font-serif focus:outline-none focus:ring-2 focus:ring-tj-primary disabled:opacity-60"
            />
          </div>

          {/* CEFR Level */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5">
              CEFR Level
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {CEFR_LEVELS.map((lvl) => {
                const isSelected = cefrLevel === lvl.code;
                return (
                  <button
                    key={lvl.code}
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setCefrLevel(lvl.code);
                      if (error) setError('');
                    }}
                    className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-60 ${
                      isSelected
                        ? 'border-tj-primary bg-tj-primary text-tj-bg-main shadow-sm'
                        : 'border-tj-border-main bg-tj-bg-recessed text-tj-text-main hover:border-tj-primary/50'
                    }`}
                  >
                    {lvl.code}
                  </button>
                );
              })}
            </div>
            {selectedLevelObj && (
              <p className="mt-1.5 text-[11px] text-tj-text-muted leading-snug">
                <span className="font-semibold text-tj-text-main">
                  {selectedLevelObj.name}:
                </span>{' '}
                {selectedLevelObj.description}
              </p>
            )}
          </div>

          {/* Category / Genre */}
          <div>
            <label
              htmlFor="edit-meta-genre"
              className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
            >
              Category / Genre
            </label>
            <select
              id="edit-meta-genre"
              value={genre}
              disabled={isSaving}
              onChange={(e) => {
                setGenre(e.target.value);
                if (error) setError('');
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm focus:outline-none focus:ring-2 focus:ring-tj-primary cursor-pointer disabled:opacity-60"
            >
              {isLegacyGenre && (
                <option value={story.genre}>{story.genre}</option>
              )}
              {GENRE_GROUPS.map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {WRITING_TYPE_GENRES[group.key].map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Language & Optional Translation Language */}
          <div
            className={`grid grid-cols-1 gap-4 ${
              showTranslationLanguage ? 'sm:grid-cols-2' : ''
            }`}
          >
            <div>
              <label
                htmlFor="edit-meta-language"
                className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
              >
                Language
              </label>
              <select
                id="edit-meta-language"
                value={language}
                disabled={isSaving}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  if (error) setError('');
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm focus:outline-none focus:ring-2 focus:ring-tj-primary cursor-pointer disabled:opacity-60"
              >
                {isLegacyLanguage && (
                  <option value={story.language}>{story.language}</option>
                )}
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.name}>
                    {lang.flag} {lang.name}
                  </option>
                ))}
              </select>
            </div>

            {showTranslationLanguage && (
              <div>
                <label
                  htmlFor="edit-meta-translation-language"
                  className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
                >
                  Translation Language
                </label>
                <select
                  id="edit-meta-translation-language"
                  value={translationLanguage}
                  disabled={isSaving}
                  onChange={(e) => {
                    setTranslationLanguage(e.target.value);
                    if (error) setError('');
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm focus:outline-none focus:ring-2 focus:ring-tj-primary cursor-pointer disabled:opacity-60"
                >
                  <option value="">None (Single Language)</option>
                  {isLegacyTranslationLanguage && (
                    <option value={story.translationLanguage}>
                      {story.translationLanguage}
                    </option>
                  )}
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.name}>
                      {lang.flag} {lang.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="edit-meta-description"
              className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted mb-1.5"
            >
              Description
            </label>
            <textarea
              id="edit-meta-description"
              rows={3}
              value={description}
              disabled={isSaving}
              onChange={(e) => {
                setDescription(e.target.value);
                if (error) setError('');
              }}
              placeholder="Add a short description or summary..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-tj-border-main bg-tj-bg-recessed text-tj-text-main text-sm focus:outline-none focus:ring-2 focus:ring-tj-primary resize-y disabled:opacity-60"
            />
          </div>

          {/* Side-by-Side Link */}
          {canManageSideBySideLink && (
            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-tj-text-muted">
                Side-by-Side Link
              </span>

              {hasDependentEditions ? (
                <div className="p-3 rounded-xl border border-tj-border-main bg-tj-bg-recessed/70 space-y-2">
                  <p className="text-[11px] text-tj-text-muted leading-snug">
                    {dependentEditions.length} other book
                    {dependentEditions.length === 1 ? '' : 's'} link to this
                    book for side-by-side reading:
                  </p>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {dependentEditions.map((ed) => (
                      <div
                        key={ed.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-tj-bg-card border border-tj-border-main text-xs"
                      >
                        <span className="font-serif font-semibold text-tj-text-main truncate">
                          {ed.title}
                        </span>
                        <span className="font-mono text-[10px] text-tj-text-muted shrink-0">
                          {formatEditionBadge(ed)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : linkedRepresentative ? (
                <div className="p-3 rounded-xl border border-tj-primary/30 bg-tj-primary-light/25 flex items-center gap-3">
                  <div className="w-9 h-12 rounded overflow-hidden shrink-0 border border-tj-border-main bg-tj-bg-recessed">
                    <StoryBookCover story={linkedRepresentative} size="compact" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-serif font-bold text-tj-text-main truncate max-w-full">
                        {linkedRepresentative.title}
                      </p>
                      {linkedRepresentative.isPublic === false && (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold uppercase px-1 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400">
                          <Lock className="w-2.5 h-2.5" />
                          Private
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-tj-text-muted">
                      {formatEditionBadge(linkedRepresentative)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        if (currentUser) onRefreshPrivateStories?.();
                        setShowLinkModal(true);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-tj-bg-recessed text-[11px] font-semibold text-tj-text-main cursor-pointer disabled:opacity-50"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        setEditionGroupId('');
                        if (error) setError('');
                      }}
                      className="p-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-rose-500/10 hover:text-rose-600 text-tj-text-muted cursor-pointer disabled:opacity-50"
                      title="Unlink book"
                      aria-label="Unlink book"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-tj-border-main bg-tj-bg-recessed/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0 text-xs text-tj-text-muted">
                    <Link2 className="w-4 h-4 text-tj-primary shrink-0" />
                    <span className="truncate">
                      {editionGroupId
                        ? `Linked group: ${editionGroupId}`
                        : 'Not linked to another book'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {editionGroupId && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => {
                          setEditionGroupId('');
                          if (error) setError('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-rose-500/10 hover:text-rose-600 text-[11px] font-semibold text-tj-text-muted cursor-pointer disabled:opacity-50"
                      >
                        Unlink
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        if (currentUser) onRefreshPrivateStories?.();
                        setShowLinkModal(true);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-tj-border-main bg-tj-bg-card hover:bg-tj-primary/10 hover:border-tj-primary/40 text-[11px] font-semibold text-tj-text-main cursor-pointer disabled:opacity-50"
                    >
                      Choose Book…
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-tj-text-muted leading-relaxed">
            Updating metadata changes how this book is categorized and tagged in
            the library without modifying chapter text.
          </p>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-tj-border-main">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-tj-text-muted hover:text-tj-text-main border border-tj-border-main rounded-xl hover:bg-tj-bg-recessed transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!trimmedTitle || !hasChanges || isSaving}
              className="px-5 py-2 text-xs font-bold text-tj-bg-main bg-tj-primary hover:bg-tj-primary-hover rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      <LinkExistingBookModal
        isOpen={showLinkModal}
        onClose={() => setShowLinkModal(false)}
        allStories={allStories}
        currentUser={currentUser}
        selectedStoryId={linkedRepresentative?.id ?? null}
        excludeStoryId={story.id}
        privateStoriesLoading={privateStoriesLoading}
        onRefreshPrivateStories={onRefreshPrivateStories}
        onSelectBook={(picked) => {
          setEditionGroupId(picked.editionGroupId || picked.id);
          if (error) setError('');
        }}
      />
    </div>
  );
}
