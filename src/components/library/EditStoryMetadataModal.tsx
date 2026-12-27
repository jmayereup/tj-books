import { AlertCircle, Check, Loader2, Pencil, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import type { StoryMetadataUpdate } from '../../services/db';
import {
  CEFR_LEVELS,
  GENRES,
  type Story,
  SUPPORTED_LANGUAGES,
  WRITING_TYPE_GENRES,
} from '../../types';

interface EditStoryMetadataModalProps {
  isOpen: boolean;
  onClose: () => void;
  story: Story | null;
  onSave: (story: Story, updates: StoryMetadataUpdate) => Promise<void>;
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
}: EditStoryMetadataModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [cefrLevel, setCefrLevel] = useState('A1');
  const [genre, setGenre] = useState('adventure');
  const [language, setLanguage] = useState('English');
  const [translationLanguage, setTranslationLanguage] = useState('');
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
      setError('');
      setIsSaving(false);
    }
  }, [isOpen, story]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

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
      translationLanguage !== (story.translationLanguage || ''));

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
    </div>
  );
}
