import { AnimatePresence } from 'motion/react';
import type React from 'react';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { IUser } from '../../services/types';
import type { HighlightColor, StoryHighlight } from '../../types';
import SelectionActionPill, { type SelectionRect } from './SelectionActionPill';
import type { SelectedWordData } from './toast/types';

export interface ActiveSelectionCoords {
  pIdx: number;
  startWordIdx: number;
  endWordIdx: number;
}

interface HandleGeometry {
  start: { left: number; top: number; height: number };
  end: { left: number; top: number; height: number };
}

function sameRect(a: SelectionRect | null, b: SelectionRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.left === b.left &&
    a.right === b.right
  );
}

function sameHandles(
  a: HandleGeometry | null,
  b: HandleGeometry | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.start.left === b.start.left &&
    a.start.top === b.start.top &&
    a.start.height === b.start.height &&
    a.end.left === b.end.left &&
    a.end.top === b.end.top &&
    a.end.height === b.end.height
  );
}

function getParagraphWordSpans(
  containerEl: HTMLElement,
  pIdx: number,
): HTMLElement[] {
  return Array.from(
    containerEl.querySelectorAll<HTMLElement>(
      `span[data-paragraph-index="${pIdx}"][data-word-index]`,
    ),
  );
}

/**
 * Hit-tests a pointer coordinate against word spans inside a paragraph.
 * Handles direct hits, horizontal line-band clamping, and inter-line gaps.
 */
export function findWordAtPoint(
  wordSpans: HTMLElement[],
  clientX: number,
  clientY: number,
): number | null {
  if (wordSpans.length === 0) return null;

  const entries: { wordIdx: number; rect: DOMRect }[] = [];
  for (const el of wordSpans) {
    const idxAttr = el.getAttribute('data-word-index');
    if (idxAttr === null) continue;
    const wordIdx = parseInt(idxAttr, 10);
    if (Number.isNaN(wordIdx)) continue;
    const rects = el.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (r.width > 0 || r.height > 0) {
        entries.push({ wordIdx, rect: r });
      }
    }
  }
  if (entries.length === 0) return null;

  // Pass 1: Direct hit (with small horizontal padding)
  for (const { wordIdx, rect } of entries) {
    if (
      clientX >= rect.left - 4 &&
      clientX <= rect.right + 4 &&
      clientY >= rect.top - 2 &&
      clientY <= rect.bottom + 2
    ) {
      return wordIdx;
    }
  }

  // Pass 2: Same horizontal line band
  const onLine = entries.filter(
    ({ rect }) => clientY >= rect.top - 4 && clientY <= rect.bottom + 4,
  );
  if (onLine.length > 0) {
    let best = onLine[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const entry of onLine) {
      const dx =
        clientX < entry.rect.left
          ? entry.rect.left - clientX
          : clientX > entry.rect.right
            ? clientX - entry.rect.right
            : 0;
      if (dx < bestDist) {
        bestDist = dx;
        best = entry;
      }
    }
    return best.wordIdx;
  }

  // Pass 3: Above all lines / below all lines / inter-line gap
  let minTop = Number.POSITIVE_INFINITY;
  let maxBottom = Number.NEGATIVE_INFINITY;
  for (const { rect } of entries) {
    if (rect.top < minTop) minTop = rect.top;
    if (rect.bottom > maxBottom) maxBottom = rect.bottom;
  }
  if (clientY < minTop) {
    return entries[0].wordIdx;
  }
  if (clientY > maxBottom) {
    return entries[entries.length - 1].wordIdx;
  }

  let best = entries[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const midY = (entry.rect.top + entry.rect.bottom) / 2;
    const dy = Math.abs(clientY - midY);
    const dx =
      clientX < entry.rect.left
        ? entry.rect.left - clientX
        : clientX > entry.rect.right
          ? clientX - entry.rect.right
          : 0;
    const score = dy * 3 + dx;
    if (score < bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best.wordIdx;
}

interface UseDesktopWordDragSelectOptions {
  containerRef: RefObject<HTMLElement | null>;
  onActivate?: () => void;
  onDragPreview: (
    pIdx: number,
    startWordIdx: number,
    endWordIdx: number,
  ) => void;
  onDragCommit: (
    pIdx: number,
    startWordIdx: number,
    endWordIdx: number,
  ) => void;
}

/**
 * Enables mouse drag-selection across word spans on desktop without interfering
 * with native touch scrolling on mobile devices.
 */
export function useDesktopWordDragSelect({
  containerRef,
  onActivate,
  onDragPreview,
  onDragCommit,
}: UseDesktopWordDragSelectOptions) {
  const suppressClickRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-selection-ui="true"]')) return;

      const wordEl = target.closest<HTMLElement>(
        'span[data-word-index][data-paragraph-index]',
      );
      const containerEl = containerRef.current;
      if (!wordEl || !containerEl || !containerEl.contains(wordEl)) return;

      const pIdxAttr = wordEl.getAttribute('data-paragraph-index');
      const wIdxAttr = wordEl.getAttribute('data-word-index');
      if (pIdxAttr === null || wIdxAttr === null) return;

      const pIdx = parseInt(pIdxAttr, 10);
      const originWordIdx = parseInt(wIdxAttr, 10);
      if (Number.isNaN(pIdx) || Number.isNaN(originWordIdx)) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let didDrag = false;
      let lastHit = originWordIdx;
      let cachedWords: HTMLElement[] | null = null;

      const onMove = (moveEvent: PointerEvent) => {
        if (!didDrag) {
          if (
            Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) <
            6
          ) {
            return;
          }
          didDrag = true;
          suppressClickRef.current = true;
          cachedWords = getParagraphWordSpans(containerEl, pIdx);
          onActivate?.();
        }

        if (!cachedWords) return;
        const hit = findWordAtPoint(
          cachedWords,
          moveEvent.clientX,
          moveEvent.clientY,
        );
        if (hit !== null && hit !== lastHit) {
          lastHit = hit;
          onDragPreview(pIdx, originWordIdx, hit);
        }
      };

      const finish = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        cleanupRef.current = null;

        if (didDrag) {
          onDragCommit(pIdx, originWordIdx, lastHit);
          setTimeout(() => {
            suppressClickRef.current = false;
          }, 0);
        }
      };

      cleanupRef.current?.();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      cleanupRef.current = finish;
    },
    [containerRef, onActivate, onDragCommit, onDragPreview],
  );

  return {
    onPointerDown: handlePointerDown,
    shouldSuppressClick,
  };
}

interface TextSelectionOverlayProps {
  containerRef: RefObject<HTMLElement | null>;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  activeSelection: ActiveSelectionCoords | null;
  selectedWord: SelectedWordData | null;
  languageCode: string;
  activeHighlight: StoryHighlight | null;
  isDrawerOpen: boolean;
  showPill: boolean;
  currentUser: IUser | null;
  isOnline: boolean;
  repositionDeps?: unknown[];
  onDragPreview: (
    pIdx: number,
    startWordIdx: number,
    endWordIdx: number,
  ) => void;
  onDragCommit: (
    pIdx: number,
    startWordIdx: number,
    endWordIdx: number,
  ) => void;
  onSelectHighlightColor: (color: HighlightColor) => void;
  onSaveHighlightNote: (note: string) => void;
  onDeleteHighlight: () => void;
  onPlayWord: (word: string) => void;
  onResumeChapterFromWord?: () => void;
  onTranslate: () => void;
  onOpenAuth?: (mode?: 'signin' | 'signup') => void;
  onClearSelection: () => void;
}

export default function TextSelectionOverlay({
  containerRef,
  scrollContainerRef,
  activeSelection,
  selectedWord,
  languageCode,
  activeHighlight,
  isDrawerOpen,
  showPill,
  currentUser,
  isOnline,
  repositionDeps = [],
  onDragPreview,
  onDragCommit,
  onSelectHighlightColor,
  onSaveHighlightNote,
  onDeleteHighlight,
  onPlayWord,
  onResumeChapterFromWord,
  onTranslate,
  onOpenAuth,
  onClearSelection,
}: TextSelectionOverlayProps) {
  const [handles, setHandles] = useState<HandleGeometry | null>(null);
  const [anchorRect, setAnchorRect] = useState<SelectionRect | null>(null);
  const [boundsRect, setBoundsRect] = useState<SelectionRect | null>(null);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);

  const measureGeometry = useCallback(() => {
    const containerEl = containerRef.current;
    if (!containerEl || !activeSelection) {
      setHandles(null);
      setAnchorRect(null);
      setBoundsRect(null);
      return;
    }

    const { pIdx, startWordIdx, endWordIdx } = activeSelection;
    const minIdx = Math.min(startWordIdx, endWordIdx);
    const maxIdx = Math.max(startWordIdx, endWordIdx);

    const startEl = containerEl.querySelector<HTMLElement>(
      `span[data-paragraph-index="${pIdx}"][data-word-index="${minIdx}"]`,
    );
    const endEl = containerEl.querySelector<HTMLElement>(
      `span[data-paragraph-index="${pIdx}"][data-word-index="${maxIdx}"]`,
    );

    if (!startEl || !endEl) {
      setHandles(null);
      setAnchorRect(null);
      return;
    }

    const startRects = startEl.getClientRects();
    const endRects = endEl.getClientRects();
    const startRect = startRects[0] ?? startEl.getBoundingClientRect();
    const endRect =
      endRects[endRects.length - 1] ?? endEl.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();

    const nextHandles: HandleGeometry = {
      start: {
        left: startRect.left - containerRect.left,
        top: startRect.top - containerRect.top,
        height: Math.max(14, startRect.height),
      },
      end: {
        left: endRect.right - containerRect.left,
        top: endRect.top - containerRect.top,
        height: Math.max(14, endRect.height),
      },
    };
    setHandles((prev) => (sameHandles(prev, nextHandles) ? prev : nextHandles));

    // Build viewport-relative union rect for the floating pill
    let minTop = Math.min(startRect.top, endRect.top);
    let maxBottom = Math.max(startRect.bottom, endRect.bottom);
    let minLeft = Math.min(startRect.left, endRect.left);
    let maxRight = Math.max(startRect.right, endRect.right);

    if (maxIdx > minIdx) {
      const spans = getParagraphWordSpans(containerEl, pIdx);
      for (const el of spans) {
        const wAttr = el.getAttribute('data-word-index');
        if (wAttr === null) continue;
        const wIdx = parseInt(wAttr, 10);
        if (wIdx >= minIdx && wIdx <= maxIdx) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.top < minTop) minTop = r.top;
          if (r.bottom > maxBottom) maxBottom = r.bottom;
          if (r.left < minLeft) minLeft = r.left;
          if (r.right > maxRight) maxRight = r.right;
        }
      }
    }

    const nextAnchorRect: SelectionRect = {
      top: minTop,
      bottom: maxBottom,
      left: minLeft,
      right: maxRight,
    };
    setAnchorRect((prev) =>
      sameRect(prev, nextAnchorRect) ? prev : nextAnchorRect,
    );

    const scrollEl = scrollContainerRef?.current;
    const isScrollableContainer = Boolean(
      scrollEl &&
        scrollEl.scrollHeight > scrollEl.clientHeight + 2 &&
        window.getComputedStyle(scrollEl).overflowY !== 'visible',
    );
    if (scrollEl && isScrollableContainer) {
      const sr = scrollEl.getBoundingClientRect();
      const nextBoundsRect: SelectionRect = {
        top: sr.top,
        bottom: sr.bottom,
        left: sr.left,
        right: sr.right,
      };
      setBoundsRect((prev) =>
        sameRect(prev, nextBoundsRect) ? prev : nextBoundsRect,
      );
    } else {
      setBoundsRect((prev) => (prev === null ? prev : null));
    }
  }, [activeSelection, containerRef, scrollContainerRef]);

  // Measure on selection or typography changes
  const depsKey = JSON.stringify(repositionDeps);
  useLayoutEffect(() => {
    void depsKey;
    measureGeometry();
  }, [measureGeometry, depsKey]);

  // Keep handle & pill positions synced on resize
  useEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl || !activeSelection) return;

    let rafId = 0;
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measureGeometry);
    };

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(schedule)
        : null;
    observer?.observe(containerEl);

    const scrollEl = scrollContainerRef?.current;
    scrollEl?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      scrollEl?.removeEventListener('scroll', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [activeSelection, containerRef, measureGeometry, scrollContainerRef]);

  // Central outside-click & Escape dismissal
  useEffect(() => {
    if (!activeSelection && !selectedWord) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Keep selection when interacting with handles, pill, or translation drawer
      if (target.closest('[data-selection-ui="true"]')) return;

      // Keep selection when tapping a word or highlight inside THIS container
      const containerEl = containerRef.current;
      if (
        containerEl &&
        containerEl.contains(target) &&
        target.closest('[data-word-index], [data-highlight-id]')
      ) {
        return;
      }

      onClearSelection();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClearSelection();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeSelection, containerRef, onClearSelection, selectedWord]);

  const startHandleDrag = (
    which: 'start' | 'end',
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    const containerEl = containerRef.current;
    if (!containerEl || !activeSelection) return;

    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const { pIdx, startWordIdx, endWordIdx } = activeSelection;
    const minIdx = Math.min(startWordIdx, endWordIdx);
    const maxIdx = Math.max(startWordIdx, endWordIdx);
    const anchorWordIdx = which === 'start' ? maxIdx : minIdx;
    let lastFocusIdx = which === 'start' ? minIdx : maxIdx;

    const cachedWords = getParagraphWordSpans(containerEl, pIdx);
    const focusEl = containerEl.querySelector<HTMLElement>(
      `span[data-paragraph-index="${pIdx}"][data-word-index="${lastFocusIdx}"]`,
    );
    const focusRects = focusEl?.getClientRects();
    const focusRect =
      which === 'start' ? focusRects?.[0] : focusRects?.[focusRects.length - 1];
    const grabOffsetY = focusRect
      ? (focusRect.top + focusRect.bottom) / 2 - e.clientY
      : 0;

    setIsDraggingHandle(true);

    const onMove = (moveEvent: PointerEvent) => {
      const hit = findWordAtPoint(
        cachedWords,
        moveEvent.clientX,
        moveEvent.clientY + grabOffsetY,
      );
      if (hit !== null && hit !== lastFocusIdx) {
        lastFocusIdx = hit;
        onDragPreview(pIdx, anchorWordIdx, hit);
      }
    };

    const onUp = () => {
      try {
        target.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      setIsDraggingHandle(false);
      onDragCommit(pIdx, anchorWordIdx, lastFocusIdx);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  };

  const wordCount = activeSelection
    ? Math.abs(activeSelection.endWordIdx - activeSelection.startWordIdx) + 1
    : 1;

  return (
    <>
      {/* Custom Word-Snapped Teardrop Drag Handles (positioned inside container so they scroll natively) */}
      {activeSelection && handles && (
        <div
          data-selection-ui="true"
          className="pointer-events-none absolute inset-0 z-20"
          aria-hidden="true"
        >
          {/* Start handle: loop on TOP */}
          <div
            style={{
              left: `${handles.start.left}px`,
              top: `${handles.start.top}px`,
              height: `${handles.start.height}px`,
            }}
            className="absolute w-[2px] bg-tj-primary pointer-events-none"
          >
            <div className="absolute -top-3 -left-[5px] w-3 h-3 rounded-full bg-tj-primary ring-2 ring-tj-bg-card shadow-sm" />
            <div
              onPointerDown={(e) => startHandleDrag('start', e)}
              className="pointer-events-auto absolute -top-6 -left-[17px] w-9 h-9 touch-none cursor-grab active:cursor-grabbing"
            />
          </div>

          {/* End handle: loop on BOTTOM */}
          <div
            style={{
              left: `${handles.end.left}px`,
              top: `${handles.end.top}px`,
              height: `${handles.end.height}px`,
            }}
            className="absolute w-[2px] bg-tj-primary pointer-events-none"
          >
            <div className="absolute -bottom-3 -left-[5px] w-3 h-3 rounded-full bg-tj-primary ring-2 ring-tj-bg-card shadow-sm" />
            <div
              onPointerDown={(e) => startHandleDrag('end', e)}
              className="pointer-events-auto absolute -bottom-6 -left-[17px] w-9 h-9 touch-none cursor-grab active:cursor-grabbing"
            />
          </div>
        </div>
      )}

      {/* Floating Action Pill (hidden while dragging handles or while full drawer is open) */}
      <AnimatePresence>
        {showPill &&
          !isDraggingHandle &&
          !isDrawerOpen &&
          selectedWord &&
          anchorRect && (
            <SelectionActionPill
              anchorRect={anchorRect}
              boundsRect={boundsRect}
              selectedWord={selectedWord}
              wordCount={wordCount}
              languageCode={languageCode}
              activeHighlight={activeHighlight}
              currentUser={currentUser}
              isOnline={isOnline}
              onSelectHighlightColor={onSelectHighlightColor}
              onSaveHighlightNote={onSaveHighlightNote}
              onDeleteHighlight={onDeleteHighlight}
              onPlayWord={onPlayWord}
              onResumeChapterFromWord={onResumeChapterFromWord}
              onTranslate={onTranslate}
              onOpenAuth={onOpenAuth}
              onClose={onClearSelection}
            />
          )}
      </AnimatePresence>
    </>
  );
}
