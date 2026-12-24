import {
  Check,
  Copy,
  Languages,
  MessageSquare,
  Play,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { IUser } from '../../services/types';
import type { HighlightColor, StoryHighlight } from '../../types';
import { READER_HIGHLIGHT_COLORS } from './HighlightToolbar';
import type { SelectedWordData } from './toast/types';

export interface SelectionRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface SelectionActionPillProps {
  anchorRect: SelectionRect | null;
  boundsRect?: SelectionRect | null;
  selectedWord: SelectedWordData;
  wordCount: number;
  languageCode: string;
  activeHighlight: StoryHighlight | null;
  currentUser: IUser | null;
  isOnline: boolean;
  onSelectHighlightColor: (color: HighlightColor) => void;
  onSaveHighlightNote: (note: string) => void;
  onDeleteHighlight: () => void;
  onPlayWord: (word: string) => void;
  onResumeChapterFromWord?: () => void;
  onTranslate: () => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  onClose: () => void;
}

export default function SelectionActionPill({
  anchorRect,
  boundsRect,
  selectedWord,
  wordCount,
  languageCode,
  activeHighlight,
  currentUser,
  isOnline,
  onSelectHighlightColor,
  onSaveHighlightNote,
  onDeleteHighlight,
  onPlayWord,
  onResumeChapterFromWord,
  onTranslate,
  onOpenAuth,
  onClose,
}: SelectionActionPillProps) {
  const pillRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [copied, setCopied] = useState(false);

  const activeHighlightId = activeHighlight?.id;
  const activeHighlightNote = activeHighlight?.note ?? '';

  // Sync note editor state when active highlight or selected word changes
  useEffect(() => {
    setIsEditingNote(false);
    setNoteText(activeHighlightNote);
  }, [activeHighlightId, activeHighlightNote, selectedWord.word]);

  // Measure and clamp floating pill position around anchorRect
  useLayoutEffect(() => {
    if (!anchorRect || typeof window === 'undefined') {
      setCoords(null);
      return;
    }

    const pillEl = pillRef.current;
    const pillWidth = pillEl?.offsetWidth ?? 320;
    const pillHeight = pillEl?.offsetHeight ?? 84;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const handleClearance = 22;

    const centerX = (anchorRect.left + anchorRect.right) / 2;
    const left = Math.max(
      margin,
      Math.min(centerX - pillWidth / 2, viewportW - pillWidth - margin),
    );

    const topLimit = boundsRect ? Math.max(56, boundsRect.top + 8) : 64;
    const preferredAboveTop = anchorRect.top - pillHeight - handleClearance;
    const preferredBelowTop = anchorRect.bottom + handleClearance;

    let top = preferredAboveTop;
    if (preferredAboveTop < topLimit) {
      top = Math.min(preferredBelowTop, viewportH - pillHeight - margin);
    }
    top = Math.max(margin, Math.min(top, viewportH - pillHeight - margin));

    setCoords({ left, top });
  }, [
    anchorRect,
    boundsRect,
    isEditingNote,
    selectedWord.word,
    activeHighlightNote,
  ]);

  if (typeof document === 'undefined' || !anchorRect) {
    return null;
  }

  // Hide when scrolled completely outside pane bounds
  if (
    boundsRect &&
    (anchorRect.bottom < boundsRect.top || anchorRect.top > boundsRect.bottom)
  ) {
    return null;
  }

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
    onSaveHighlightNote(noteText.trim());
    setIsEditingNote(false);
  };

  const hasNote = Boolean(activeHighlight?.note?.trim());

  return createPortal(
    <motion.div
      ref={pillRef}
      data-selection-ui="true"
      initial={{ opacity: 0, scale: 0.96, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 4 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        left: coords ? `${coords.left}px` : '-9999px',
        top: coords ? `${coords.top}px` : '-9999px',
        visibility: coords ? 'visible' : 'hidden',
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="z-50 w-max max-w-[min(94vw,440px)] bg-tj-bg-card/95 backdrop-blur-md border border-tj-border-main shadow-[0_12px_32px_rgba(0,0,0,0.2)] rounded-2xl px-2 py-1.5 flex flex-col gap-1.5 select-none"
    >
      {/* Top Info Bar: word/phrase + inline glossary/saved preview */}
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
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="p-1 rounded-lg text-tj-text-muted hover:text-tj-text-main hover:bg-tj-bg-recessed cursor-pointer shrink-0 transition-colors"
          title="Close"
          aria-label="Close selection menu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Note preview line when highlight has a saved note and editor is closed */}
      {hasNote && !isEditingNote && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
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
        {/* 3 Highlight Color Dots */}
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
          {activeHighlight && (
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
              onClose();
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
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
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
    </motion.div>,
    document.body,
  );
}
