import {
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Languages,
  MessageSquare,
  Play,
  SearchCheck,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type React from 'react';
import { useEffect, useState } from 'react';
import type { IUser } from '../../../services/types';
import type { HighlightColor, StoryHighlight } from '../../../types';
import { READER_HIGHLIGHT_COLORS } from '../HighlightToolbar';
import { buildFactCheckSearchUrl, type SelectedWordData } from './types';

interface ToastCollapsedBarProps {
  selectedWord: SelectedWordData;
  wordCount: number;
  languageCode: string;
  selectionSource?: 'tap' | 'native' | null;
  canHighlight?: boolean;
  activeHighlight?: StoryHighlight | null;
  currentUser: IUser | null;
  isOnline?: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  onNavigatePrev?: () => void;
  onNavigateNext?: () => void;
  onSelectHighlightColor?: (color: HighlightColor) => void;
  onSaveHighlightNote?: (note: string) => void;
  onDeleteHighlight?: () => void;
  onPlayWord: (word: string) => void;
  onResumeChapterFromWord?: () => void;
  onTranslate: () => void;
  onExpand: () => void;
  onDismiss: () => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  onPreserveSelectionForEdit?: () => void;
}

export default function ToastCollapsedBar({
  selectedWord,
  wordCount,
  languageCode,
  selectionSource = null,
  canHighlight = true,
  activeHighlight,
  currentUser,
  isOnline = true,
  hasPrev,
  hasNext,
  onNavigatePrev,
  onNavigateNext,
  onSelectHighlightColor,
  onSaveHighlightNote,
  onDeleteHighlight,
  onPlayWord,
  onResumeChapterFromWord,
  onTranslate,
  onExpand,
  onDismiss,
  onOpenAuth,
  onPreserveSelectionForEdit,
}: ToastCollapsedBarProps) {
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [copied, setCopied] = useState(false);

  const activeHighlightId = activeHighlight?.id;
  const activeHighlightNote = activeHighlight?.note ?? '';

  useEffect(() => {
    setIsEditingNote(false);
    setNoteText(activeHighlightNote);
  }, [activeHighlightId, activeHighlightNote, selectedWord.word]);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(selectedWord.word);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentUser) {
      onOpenAuth?.('signin');
      return;
    }
    onSaveHighlightNote?.(noteText.trim());
    setIsEditingNote(false);
  };

  const hasNote = Boolean(activeHighlight?.note?.trim());

  const handleContainerPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    if (target && target.tagName !== 'TEXTAREA' && target.tagName !== 'INPUT') {
      e.preventDefault();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: container stops click propagation and preserves native text selection
    // biome-ignore lint/a11y/useKeyWithClickEvents: container stops click propagation; child controls handle keyboard events
    <div
      onClick={(e) => e.stopPropagation()}
      onPointerDown={handleContainerPointerDown}
      className="flex flex-col gap-1.5 select-none"
    >
      {/* Top Info Bar: word/phrase + inline preview + nav/expand/close */}
      <div className="flex items-center justify-between gap-2 min-w-0 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span
            lang={languageCode}
            translate="no"
            className="font-serif font-bold text-sm text-tj-primary truncate max-w-[200px]"
            title={selectedWord.word}
          >
            {selectedWord.word}
          </span>
          {wordCount > 1 && (
            <span className="shrink-0 text-[10px] font-mono font-semibold text-tj-text-muted bg-tj-bg-recessed border border-tj-border-main/60 px-1.5 py-0.5 rounded-md">
              {wordCount} words
            </span>
          )}
          {selectedWord.translation && (
            <span className="text-xs text-tj-text-muted truncate border-l border-tj-border-main/70 pl-1.5 max-w-[170px]">
              {selectedWord.translation}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {selectionSource === 'tap' && (onNavigatePrev || onNavigateNext) && (
            <>
              {onNavigatePrev && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigatePrev();
                  }}
                  disabled={!hasPrev}
                  className="p-1 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title="Previous word (Left Arrow)"
                  aria-label="Previous word"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}
              {onNavigateNext && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigateNext();
                  }}
                  disabled={!hasNext}
                  className="p-1 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  title="Next word (Right Arrow)"
                  aria-label="Next word"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExpand();
            }}
            className="p-1 rounded-lg text-tj-text-muted hover:text-tj-primary hover:bg-tj-bg-recessed cursor-pointer transition-colors"
            title="Expand details"
            aria-label="Expand details"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            className="p-1 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed cursor-pointer shrink-0 transition-colors"
            title="Close"
            aria-label="Close selection menu"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Note preview line when highlight has a saved note and editor is closed */}
      {hasNote && !isEditingNote && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreserveSelectionForEdit?.();
            setIsEditingNote(true);
          }}
          className="text-left px-1.5 py-1 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200 truncate cursor-pointer hover:bg-amber-100/80 dark:hover:bg-amber-900/40 transition-colors"
          title="Click to edit note"
        >
          {activeHighlight?.note}
        </button>
      )}

      {/* Main Action Row */}
      <div className="flex items-center flex-wrap gap-1">
        {canHighlight && onSelectHighlightColor && (
          <>
            <div className="flex items-center gap-1 bg-tj-bg-recessed p-1 rounded-xl border border-tj-border-main/50">
              {READER_HIGHLIGHT_COLORS.map((c) => {
                const isSelected = activeHighlight?.color === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectHighlightColor(c.id);
                    }}
                    className={`w-5 h-5 rounded-full border ${c.dotClass} flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer shadow-2xs ${
                      isSelected
                        ? 'ring-2 ring-tj-primary ring-offset-1 dark:ring-offset-tj-bg-card scale-105'
                        : ''
                    }`}
                    title={`Highlight in ${c.label}`}
                    aria-label={`Highlight in ${c.label}`}
                  >
                    {isSelected && (
                      <Check className="w-2.5 h-2.5 text-slate-900 stroke-[3]" />
                    )}
                  </button>
                );
              })}
              {activeHighlight && onDeleteHighlight && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteHighlight();
                  }}
                  className="w-5 h-5 rounded-full flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                  title="Remove highlight"
                  aria-label="Remove highlight"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="w-px h-4 bg-tj-border-main mx-0.5 shrink-0" />
          </>
        )}

        {/* Listen */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlayWord(selectedWord.word);
          }}
          className="h-7 w-7 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer transition-colors"
          title="Pronounce"
          aria-label="Pronounce"
        >
          <Volume2 className="w-3.5 h-3.5" />
        </button>

        {/* Play chapter from here */}
        {onResumeChapterFromWord && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onResumeChapterFromWord();
              onDismiss();
            }}
            className="h-7 w-7 rounded-lg text-tj-text-muted hover:text-tj-primary hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer transition-colors"
            title="Play chapter from here"
            aria-label="Play chapter from here"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
          </button>
        )}

        {/* Translate (opens full drawer + auto-fetches) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTranslate();
          }}
          className="h-7 w-11 rounded-lg bg-tj-bg-recessed text-tj-primary hover:bg-tj-primary/10 border border-tj-border-main/80 flex items-center justify-center cursor-pointer transition-colors"
          title={
            isOnline
              ? 'Translate and open vocabulary details'
              : 'Open vocabulary details (offline)'
          }
          aria-label="Translate"
        >
          <Languages className="w-4 h-4" />
        </button>

        {/* Note toggle */}
        {canHighlight && onSaveHighlightNote && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (!isEditingNote) {
                onPreserveSelectionForEdit?.();
              }
              setIsEditingNote((prev) => !prev);
            }}
            className={`h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              isEditingNote || hasNote
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                : 'text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed'
            }`}
            title={hasNote ? 'Edit note' : 'Add note'}
            aria-label={hasNote ? 'Edit note' : 'Add note'}
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Copy */}
        <button
          type="button"
          onClick={handleCopy}
          className="h-7 w-7 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer transition-colors"
          title={copied ? 'Copied!' : 'Copy text'}
          aria-label={copied ? 'Copied' : 'Copy text'}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Fact Check on Google */}
        <a
          href={buildFactCheckSearchUrl(selectedWord.word)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="h-7 w-7 rounded-lg text-tj-text-muted hover:text-tj-primary hover:bg-tj-bg-recessed flex items-center justify-center cursor-pointer transition-colors"
          title="Fact check on Google"
          aria-label="Fact check on Google"
        >
          <SearchCheck className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Inline Note Editor */}
      <AnimatePresence>
        {isEditingNote && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={handleSaveNote}
            className="border-t border-tj-border-main/70 pt-2 flex flex-col gap-1.5 overflow-hidden"
          >
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Add a study note or thoughts..."
              rows={2}
              // biome-ignore lint/a11y/noAutofocus: inline note editor opened by user click
              autoFocus
              className="w-full text-xs p-2 rounded-xl bg-tj-bg-recessed border border-tj-border-main text-tj-text-main placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-tj-primary resize-none font-sans select-text"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditingNote(false);
                }}
                className="px-2.5 py-1 text-xs text-tj-text-muted hover:text-tj-text-main cursor-pointer font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3 py-1 bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
              >
                {currentUser ? 'Save Note' : 'Sign in to save'}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
