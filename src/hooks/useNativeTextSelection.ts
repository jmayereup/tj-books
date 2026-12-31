import { type RefObject, useEffect, useRef } from 'react';

export interface NativeSelectionPayload {
  text: string;
  pIdx: number | null;
  startOffset: number | null;
  endOffset: number | null;
  paragraphText: string;
}

interface UseNativeTextSelectionOptions {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  selectionSource: 'tap' | 'native' | null;
  isDrawerOpen: boolean;
  hasSelection: boolean;
  onNativeSelect: (payload: NativeSelectionPayload) => void;
  onClearSelection: () => void;
  onActivate?: () => void;
}

const SELECTION_DEBOUNCE_MS = 160;

export function useNativeTextSelection({
  containerRef,
  enabled,
  selectionSource,
  isDrawerOpen,
  hasSelection,
  onNativeSelect,
  onClearSelection,
  onActivate,
}: UseNativeTextSelectionOptions) {
  const onNativeSelectRef = useRef(onNativeSelect);
  onNativeSelectRef.current = onNativeSelect;

  const onClearSelectionRef = useRef(onClearSelection);
  onClearSelectionRef.current = onClearSelection;

  const onActivateRef = useRef(onActivate);
  onActivateRef.current = onActivate;

  const selectionSourceRef = useRef(selectionSource);
  selectionSourceRef.current = selectionSource;

  const isDrawerOpenRef = useRef(isDrawerOpen);
  isDrawerOpenRef.current = isDrawerOpen;

  // Listen for native browser text selection changes (Android/iOS long-press ears & desktop drag)
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;

    let timerId: ReturnType<typeof setTimeout> | null = null;

    const getParagraphEl = (node: Node): HTMLElement | null => {
      const containerEl = containerRef.current;
      if (!containerEl) return null;
      const el = node instanceof HTMLElement ? node : node.parentElement;
      if (!el) return null;
      const paraEl = el.closest<HTMLElement>('p[data-paragraph-index]');
      if (!paraEl || !containerEl.contains(paraEl)) return null;
      return paraEl;
    };

    const evaluateSelection = () => {
      if (isDrawerOpenRef.current) return;

      const sel = window.getSelection();
      if (
        !sel ||
        sel.isCollapsed ||
        sel.rangeCount === 0 ||
        !sel.toString().trim()
      ) {
        const activeEl = document.activeElement as HTMLElement | null;
        if (
          selectionSourceRef.current === 'native' &&
          !isDrawerOpenRef.current &&
          !activeEl?.closest('[data-selection-ui="true"]')
        ) {
          onClearSelectionRef.current();
        }
        return;
      }

      const range = sel.getRangeAt(0);
      const containerEl = containerRef.current;
      if (!containerEl) return;

      const startParaEl = getParagraphEl(range.startContainer);
      const endParaEl = getParagraphEl(range.endContainer);
      if (!startParaEl) return;

      if (startParaEl === endParaEl) {
        const pIdx = parseInt(
          startParaEl.getAttribute('data-paragraph-index') ?? '',
          10,
        );
        if (Number.isNaN(pIdx)) return;

        const startRange = document.createRange();
        startRange.selectNodeContents(startParaEl);
        startRange.setEnd(range.startContainer, range.startOffset);
        const startOffset = startRange.toString().length;

        const endRange = document.createRange();
        endRange.selectNodeContents(startParaEl);
        endRange.setEnd(range.endContainer, range.endOffset);
        const endOffset = endRange.toString().length;

        const paraText = startParaEl.textContent || '';
        const raw = paraText.slice(startOffset, endOffset);
        const leadingWs = raw.length - raw.trimStart().length;
        const trailingWs = raw.length - raw.trimEnd().length;
        const trimmedStart = startOffset + leadingWs;
        const trimmedEnd = endOffset - trailingWs;

        if (trimmedEnd <= trimmedStart) return;

        onActivateRef.current?.();
        onNativeSelectRef.current({
          text: paraText.slice(trimmedStart, trimmedEnd),
          pIdx,
          startOffset: trimmedStart,
          endOffset: trimmedEnd,
          paragraphText: paraText,
        });
      } else {
        const text = sel.toString().trim();
        if (!text) return;

        onActivateRef.current?.();
        onNativeSelectRef.current({
          text,
          pIdx: null,
          startOffset: null,
          endOffset: null,
          paragraphText: startParaEl.textContent || '',
        });
      }
    };

    const handleSelectionChange = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      timerId = setTimeout(() => {
        timerId = null;
        evaluateSelection();
      }, SELECTION_DEBOUNCE_MS);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [containerRef, enabled]);

  // Outside-click & Escape dismissal
  useEffect(() => {
    if (!enabled || !hasSelection || typeof document === 'undefined') return;

    const handlePointerDown = (e: PointerEvent) => {
      if (selectionSourceRef.current === 'native') {
        // Let the browser's own selectionchange dismiss native selections
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (target.closest('[data-selection-ui="true"]')) return;

      const containerEl = containerRef.current;
      if (
        containerEl &&
        containerEl.contains(target) &&
        target.closest('[data-word-index], [data-highlight-id]')
      ) {
        return;
      }

      onClearSelectionRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectionSourceRef.current === 'native') {
          window.getSelection()?.removeAllRanges();
        }
        onClearSelectionRef.current();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [containerRef, enabled, hasSelection]);
}
