import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { fetchStory } from '../services/db';
import {
  getStory as getStoryFromOffline,
  getStorySync as getStorySyncFromOffline,
  saveStory as saveStoryToOffline,
} from '../services/storage/offlineStorage';
import type { IUser } from '../services/types';
import type { Story } from '../types';
import {
  isComparableStory,
  isSameEditionFamily,
} from '../utils/editionUtils';

interface UseCompareStoryOptions {
  selectedStory: Story | null;
  setSelectedStory: Dispatch<SetStateAction<Story | null>>;
  activeChapterIdx: number;
  setActiveChapterIdx: (idx: number) => void;
  stories: Story[];
  isOnline: boolean;
  currentUser: IUser | null;
  libHandleSelectStory: (
    story: Story,
    onBackgroundRefresh?: (freshStory: Story) => void,
  ) => Promise<Story | null>;
  setCachedStoryIds: Dispatch<SetStateAction<string[]>>;
  showAlert: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
}

export interface OpenCompareOptions {
  chapterIdx?: number;
  preserveSyncChapters?: boolean;
  syncChaptersOverride?: boolean;
}

export function useCompareStory({
  selectedStory,
  setSelectedStory,
  activeChapterIdx,
  setActiveChapterIdx,
  stories,
  isOnline,
  currentUser,
  libHandleSelectStory,
  setCachedStoryIds,
  showAlert,
}: UseCompareStoryOptions) {
  const [compareStory, setCompareStory] = useState<Story | null>(null);
  const [loadingCompareStoryId, setLoadingCompareStoryId] = useState<
    string | null
  >(null);
  const [compareChapterIdx, setCompareChapterIdx] = useState<number>(0);
  const [syncChapters, setSyncChapters] = useState<boolean>(true);

  const loadingCompareIdRef = useRef<string | null>(null);
  loadingCompareIdRef.current = loadingCompareStoryId;

  const selectedStoryRef = useRef<Story | null>(selectedStory);
  selectedStoryRef.current = selectedStory;

  const activeChapterIdxRef = useRef<number>(activeChapterIdx);
  activeChapterIdxRef.current = activeChapterIdx;

  const storiesRef = useRef<Story[]>(stories);
  storiesRef.current = stories;

  const syncChaptersRef = useRef<boolean>(syncChapters);
  syncChaptersRef.current = syncChapters;

  const canReadStory = useCallback(
    (s: Story): boolean => {
      if (!isComparableStory(s)) return false;
      const isOwner = Boolean(currentUser && s.creatorId === currentUser.uid);
      const isAdmin = currentUser?.isAdmin === true;
      if (s.copyrightFlag === true && !isOwner && !isAdmin) return false;
      return s.isPublic !== false || isOwner || isAdmin || !isOnline;
    },
    [currentUser, isOnline],
  );

  const applyLoadedCompareStory = useCallback(
    (loadedStory: Story, opts?: OpenCompareOptions) => {
      const primary = selectedStoryRef.current;
      const nextSync =
        opts?.syncChaptersOverride !== undefined
          ? opts.syncChaptersOverride
          : opts?.preserveSyncChapters
            ? syncChaptersRef.current
            : primary
              ? isSameEditionFamily(primary, loadedStory)
              : false;

      const totalLoaded = loadedStory.chapters?.length ?? 0;
      let nextIdx = 0;
      if (opts?.chapterIdx !== undefined) {
        nextIdx =
          totalLoaded > 0
            ? Math.max(0, Math.min(opts.chapterIdx, totalLoaded - 1))
            : 0;
      } else if (nextSync) {
        // Keep exact primary chapter index when synced so partial conversions can show placeholder UI
        nextIdx = activeChapterIdxRef.current;
      } else {
        nextIdx = 0;
      }

      setSyncChapters(nextSync);
      setCompareChapterIdx(nextIdx);
      setCompareStory(loadedStory);
      setLoadingCompareStoryId(null);
      loadingCompareIdRef.current = null;
    },
    [],
  );

  const openCompareStory = useCallback(
    async (storyOrId: Story | string, opts?: OpenCompareOptions) => {
      const storyId = typeof storyOrId === 'string' ? storyOrId : storyOrId.id;
      const primary = selectedStoryRef.current;
      if (!storyId || (primary && primary.id === storyId)) {
        return;
      }

      const providedStory = typeof storyOrId === 'string' ? null : storyOrId;
      if (providedStory && !isComparableStory(providedStory)) {
        showAlert(
          'Cannot Compare Book',
          'Embedded or external storybooks cannot be opened in Side-by-Side mode.',
          'warning',
        );
        return;
      }

      // Check memory / IndexedDB cache first for instant open
      const cached =
        providedStory &&
        providedStory.chapters &&
        providedStory.chapters.length > 0
          ? providedStory
          : getStorySyncFromOffline(storyId) ||
            (await getStoryFromOffline(storyId));

      if (cached && cached.chapters && cached.chapters.length > 0) {
        if (!canReadStory(cached)) {
          showAlert(
            'Cannot Open Book',
            'You do not have permission to open this book side by side.',
            'warning',
          );
          return;
        }
        applyLoadedCompareStory(cached, opts);

        // Background revalidation (stale-while-revalidate)
        if (isOnline && !cached.isUnsaved) {
          libHandleSelectStory(cached, (freshStory) => {
            setCompareStory((prev) => {
              if (!prev || prev.id !== freshStory.id) return prev;
              if (prev.isUnsaved) return prev;
              return {
                ...prev,
                ...freshStory,
                chapters: freshStory.chapters || prev.chapters,
              };
            });
          }).catch((err) => {
            console.warn('[useCompareStory] Background refresh error:', err);
          });
        }
        return;
      }

      // Network fetch required
      setLoadingCompareStoryId(storyId);
      loadingCompareIdRef.current = storyId;

      try {
        const metaStory =
          providedStory ||
          storiesRef.current.find((s) => s.id === storyId) ||
          null;

        let fullStory: Story | null = null;
        if (metaStory) {
          fullStory = await libHandleSelectStory(metaStory);
        } else if (isOnline) {
          fullStory = await fetchStory(storyId);
        }

        if (loadingCompareIdRef.current !== storyId) return;

        if (!fullStory || !canReadStory(fullStory)) {
          setLoadingCompareStoryId(null);
          loadingCompareIdRef.current = null;
          if (!isOnline) {
            showAlert(
              'Book Offline',
              'This book is not cached for offline reading. Connect to the internet to open it.',
              'warning',
            );
          } else {
            showAlert(
              'Book Not Found',
              'Could not load the selected book for side-by-side reading.',
              'error',
            );
          }
          return;
        }

        await saveStoryToOffline(fullStory);
        setCachedStoryIds((prev) =>
          prev.includes(fullStory.id) ? prev : [...prev, fullStory.id],
        );
        applyLoadedCompareStory(fullStory, opts);
      } catch (err) {
        console.error('[useCompareStory] Failed to open compare story:', err);
        if (loadingCompareIdRef.current === storyId) {
          setLoadingCompareStoryId(null);
          loadingCompareIdRef.current = null;
          showAlert(
            'Load Failed',
            'Could not load the selected book for side-by-side reading.',
            'error',
          );
        }
      }
    },
    [
      applyLoadedCompareStory,
      canReadStory,
      isOnline,
      libHandleSelectStory,
      setCachedStoryIds,
      showAlert,
    ],
  );

  const closeCompareStory = useCallback(() => {
    setCompareStory(null);
    setLoadingCompareStoryId(null);
    loadingCompareIdRef.current = null;
  }, []);

  const closePrimaryKeepCompare = useCallback((): boolean => {
    if (!compareStory) return false;
    if (selectedStoryRef.current?.isUnsaved) {
      showAlert(
        'Unsaved Draft',
        'Please save your draft changes to the left book before closing it.',
        'warning',
      );
      return false;
    }
    const targetChapters = compareStory.chapters?.length ?? 0;
    const clampedIdx =
      targetChapters > 0
        ? Math.max(0, Math.min(compareChapterIdx, targetChapters - 1))
        : 0;
    setSelectedStory(compareStory);
    setActiveChapterIdx(clampedIdx);
    setCompareStory(null);
    setLoadingCompareStoryId(null);
    loadingCompareIdRef.current = null;
    return true;
  }, [
    compareChapterIdx,
    compareStory,
    setActiveChapterIdx,
    setSelectedStory,
    showAlert,
  ]);

  const swapStories = useCallback((): boolean => {
    if (!selectedStory || !compareStory) return false;
    if (selectedStory.isUnsaved) {
      showAlert(
        'Unsaved Draft',
        'Please save your draft changes before swapping sides.',
        'warning',
      );
      return false;
    }
    const prevPrimary = selectedStory;
    const prevPrimaryIdx = activeChapterIdx;
    const prevCompare = compareStory;
    const prevCompareIdx = compareChapterIdx;

    const newPrimaryMax = Math.max(0, (prevCompare.chapters?.length ?? 1) - 1);
    setSelectedStory(prevCompare);
    setActiveChapterIdx(Math.max(0, Math.min(prevCompareIdx, newPrimaryMax)));
    setCompareStory(prevPrimary);
    setCompareChapterIdx(prevPrimaryIdx);
    return true;
  }, [
    activeChapterIdx,
    compareChapterIdx,
    compareStory,
    selectedStory,
    setActiveChapterIdx,
    setSelectedStory,
    showAlert,
  ]);

  const handlePrimaryChapterChange = useCallback(
    (newIdx: number) => {
      if (syncChaptersRef.current && (compareStory || loadingCompareStoryId)) {
        setCompareChapterIdx(newIdx);
      }
    },
    [compareStory, loadingCompareStoryId],
  );

  const handleCompareChapterChange = useCallback(
    (newIdx: number) => {
      setCompareChapterIdx(newIdx);
      if (syncChaptersRef.current && selectedStoryRef.current) {
        const primaryMax = selectedStoryRef.current.chapters?.length ?? 0;
        if (primaryMax > 0) {
          setActiveChapterIdx(Math.max(0, Math.min(newIdx, primaryMax - 1)));
        }
      }
    },
    [setActiveChapterIdx],
  );

  const handleStoryDeleted = useCallback((storyId: string) => {
    if (
      compareStory?.id === storyId ||
      loadingCompareIdRef.current === storyId
    ) {
      setCompareStory(null);
      setLoadingCompareStoryId(null);
      loadingCompareIdRef.current = null;
    }
  }, [compareStory?.id]);

  // Clear comparison state whenever the primary book is closed
  useEffect(() => {
    if (!selectedStory) {
      setCompareStory(null);
      setLoadingCompareStoryId(null);
      loadingCompareIdRef.current = null;
    }
  }, [selectedStory]);

  return {
    compareStory,
    setCompareStory,
    loadingCompareStoryId,
    compareChapterIdx,
    setCompareChapterIdx,
    syncChapters,
    setSyncChapters,
    openCompareStory,
    closeCompareStory,
    closePrimaryKeepCompare,
    swapStories,
    handlePrimaryChapterChange,
    handleCompareChapterChange,
    handleStoryDeleted,
  };
}
