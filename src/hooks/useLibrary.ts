import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteStory,
  fetchPrivateStories,
  fetchStoriesMetadata,
  fetchStory,
  rateStory,
  type StoryMetadataUpdate,
  updateStoryMetadata,
  updateStoryVisibility,
} from '../services/db';
import {
  getAllCachedStories,
  getCachedStoriesMetadata,
  getStory,
  getStorySync,
  saveCachedStoriesMetadata,
  saveStory,
} from '../services/storage/offlineStorage';
import type { IUser } from '../services/types';
import { buildEditionKey, type Story } from '../types';
import { canEditStoryMetadata } from '../utils/permissionUtils';

interface UseLibraryOptions {
  currentUser: IUser | null;
  isPaid: boolean;
  isOnline: boolean;
  cachedStoryIds: string[];
  showAlert: (
    title: string,
    message: string,
    type?: 'info' | 'error' | 'warning',
  ) => void;
  ssrData?: any;
}

/** Minimum milliseconds between metadata fetches (client-side debounce). */
const METADATA_FETCH_TTL_MS = 30_000;

export function useLibrary(options: UseLibraryOptions) {
  const { currentUser, isPaid, isOnline, cachedStoryIds, showAlert, ssrData } =
    options;

  const [publicStories, setPublicStories] = useState<Story[]>(() => {
    if (ssrData?.stories) {
      return ssrData.stories;
    }
    if (
      typeof window !== 'undefined' &&
      (window as any).__PRELOADED_DATA__?.stories
    ) {
      return (window as any).__PRELOADED_DATA__.stories;
    }
    return [];
  });
  const [privateStories, setPrivateStories] = useState<Story[]>([]);
  const [offlineCachedStories, setOfflineCachedStories] = useState<Story[]>([]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Restore cached metadata on mount if publicStories is empty
  useEffect(() => {
    if (publicStories.length === 0) {
      getCachedStoriesMetadata().then((cached) => {
        if (cached && cached.length > 0) {
          setPublicStories((prev) => (prev.length === 0 ? cached : prev));
        }
      });
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Reload cached stories whenever cached IDs update
  useEffect(() => {
    getAllCachedStories().then((cached) => {
      if (cached && cached.length > 0) {
        setOfflineCachedStories(cached);
      }
    });
  }, [cachedStoryIds]);

  const [storiesLoading, setStoriesLoading] = useState<boolean>(() => {
    if (
      ssrData?.stories ||
      (typeof window !== 'undefined' &&
        (window as any).__PRELOADED_DATA__?.stories)
    ) {
      return false;
    }
    return true;
  });
  const [privateStoriesLoading, setPrivateStoriesLoading] = useState(false);
  const lastMetadataFetchRef = useRef<number>(0);

  const loadStoriesMetadata = useCallback(
    async (
      options: {
        refresh?: boolean;
        storyId?: string;
        deleteId?: string;
        forceAll?: boolean;
      } = {},
    ) => {
      // Skip fetch if within TTL cooldown — unless it's a targeted update or manual refresh/forceAll
      const now = Date.now();
      const isTargeted = !!(
        options.storyId ||
        options.deleteId ||
        options.refresh ||
        options.forceAll
      );
      if (
        !isTargeted &&
        now - lastMetadataFetchRef.current < METADATA_FETCH_TTL_MS
      ) {
        return;
      }

      setStoriesLoading(true);
      try {
        const data = await fetchStoriesMetadata(options);
        setPublicStories(data);
        saveCachedStoriesMetadata(data).catch(() => { });
        lastMetadataFetchRef.current = Date.now();
      } catch (error) {
        console.error('Failed to load public stories metadata:', error);
        try {
          const cachedMeta = await getCachedStoriesMetadata();
          if (cachedMeta && cachedMeta.length > 0) {
            setPublicStories((prev) => (prev.length === 0 ? cachedMeta : prev));
          }
          const cached = await getAllCachedStories();
          if (cached && cached.length > 0) {
            setOfflineCachedStories(cached);
          }
        } catch (cacheErr) {
          console.error('Failed to load cached stories on fallback:', cacheErr);
        }
      } finally {
        setStoriesLoading(false);
      }
    },
    [],
  );

  const privateStoriesReqIdRef = useRef(0);
  const currentUserUidRef = useRef<string | undefined>(currentUser?.uid);
  currentUserUidRef.current = currentUser?.uid;

  /** Fetches private stories on demand (one-time getDocs, no real-time listener). */
  const loadPrivateStories = useCallback(async () => {
    const reqId = ++privateStoriesReqIdRef.current;
    const targetUid = currentUser?.uid;
    if (!targetUid) {
      setPrivateStories([]);
      return;
    }
    setPrivateStoriesLoading(true);
    try {
      const loaded = await fetchPrivateStories(targetUid);
      if (
        privateStoriesReqIdRef.current !== reqId ||
        currentUserUidRef.current !== targetUid
      ) {
        return;
      }
      setPrivateStories(loaded);
    } catch (error) {
      console.error('Failed to fetch private stories:', error);
    } finally {
      if (privateStoriesReqIdRef.current === reqId) {
        setPrivateStoriesLoading(false);
      }
    }
  }, [currentUser]);

  // Derive and memoize merged stories list to prevent extra renders
  const stories = useMemo(() => {
    const map = new Map<string, Story>();
    // Seed with offline cached stories so offline stories are ALWAYS available
    offlineCachedStories.forEach((s) => {
      map.set(s.id, s);
    });
    // Overlay public stories metadata (fresher when online)
    publicStories.forEach((s) => {
      map.set(s.id, s);
    });
    // Overlay private stories
    privateStories.forEach((s) => {
      map.set(s.id, s);
    });
    const merged = Array.from(map.values());
    return merged.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [publicStories, privateStories, offlineCachedStories]);

  const handleSelectStory = async (
    story: Story,
    onBackgroundRefresh?: (freshStory: Story) => void,
  ): Promise<Story | null> => {
    try {
      // Check memory / offline storage first (or story itself if chapters already present)
      const cachedStory =
        story.chapters && story.chapters.length > 0
          ? story
          : getStorySync(story.id) || (await getStory(story.id));

      if (
        cachedStory &&
        cachedStory.chapters &&
        cachedStory.chapters.length > 0
      ) {
        // Return cached version immediately for instant opening
        if (isOnline && !cachedStory.isUnsaved) {
          // Revalidate in background to keep IndexedDB and cache fresh
          fetchStory(story.id)
            .then(async (fullStory) => {
              if (fullStory) {
                await saveStory(fullStory);
                setOfflineCachedStories((prev) => {
                  const exists = prev.some((p) => p.id === fullStory.id);
                  return exists
                    ? prev.map((p) => (p.id === fullStory.id ? fullStory : p))
                    : [...prev, fullStory];
                });
                onBackgroundRefresh?.(fullStory);
              }
            })
            .catch((fetchErr) => {
              console.warn(
                `[Library] Background refresh failed for story "${story.id}":`,
                fetchErr,
              );
            });
        }
        return cachedStory;
      }

      // Not cached locally yet: perform blocking network fetch
      if (isOnline) {
        try {
          const fullStory = await fetchStory(story.id);
          if (fullStory) {
            await saveStory(fullStory);
            setOfflineCachedStories((prev) => {
              const exists = prev.some((p) => p.id === fullStory.id);
              return exists
                ? prev.map((p) => (p.id === fullStory.id ? fullStory : p))
                : [...prev, fullStory];
            });
            return fullStory;
          }
        } catch (fetchErr) {
          console.warn(
            `[Library] Network fetch failed for story "${story.id}", falling back to cache:`,
            fetchErr,
          );
          if (cachedStory) {
            return cachedStory;
          }
        }
      }

      // Fallback to cache if exists
      if (cachedStory) {
        return cachedStory;
      }

      if (!isOnline) {
        showAlert(
          'Story Offline',
          'This story is not saved for offline reading. Please connect to the internet to download it.',
          'warning',
        );
      } else {
        showAlert(
          'Story Not Found',
          'The requested story could not be loaded.',
          'error',
        );
      }
      return null;
    } catch (err) {
      console.error('Error loading story chapters:', err);
      const cachedStory = getStorySync(story.id) || (await getStory(story.id));
      if (cachedStory) {
        return cachedStory;
      }
      showAlert(
        'Error Loading Story',
        'Failed to fetch the story chapters. Please check your connection.',
        'error',
      );
      return null;
    }
  };

  const handleDeleteStory = async (
    storyId: string,
    e: React.MouseEvent | React.KeyboardEvent | null,
    bypassConfirm = false,
  ) => {
    if (e) e.stopPropagation();
    const story = stories.find((s) => s.id === storyId);
    if (!story) return null;

    const isCreator = currentUser && story.creatorId === currentUser.uid;
    const isAdmin = currentUser?.isAdmin === true;

    if (!isAdmin && !isCreator) {
      showAlert(
        'Access Denied',
        'You are not authorized to delete this story.',
        'error',
      );
      return null;
    }
    if (
      !bypassConfirm &&
      !confirm(
        'Are you absolutely sure you want to delete this story? This cannot be undone.',
      )
    )
      return null;

    try {
      await deleteStory(storyId);
      loadStoriesMetadata({ refresh: true, deleteId: storyId });
      return storyId;
    } catch (error) {
      console.error('Delete error:', error);
      showAlert(
        'Delete Failed',
        'Failed to delete story. Permissions restricted.',
        'error',
      );
      return null;
    }
  };

  const handleToggleStoryPrivacy = async (storyId: string) => {
    const story = stories.find((s) => s.id === storyId);
    if (!story) return false;

    const newIsPublic = story.isPublic === false;

    if (newIsPublic === true && story.copyrightFlag === true) {
      showAlert(
        'Copyright-Restricted Story',
        'This story was flagged as containing copyrighted material and cannot be made public. Please contact admin@teacherjake.com if you believe this is a mistake.',
        'warning',
      );
      return false;
    }

    const isAdmin = currentUser?.isAdmin === true;
    if (newIsPublic === false && !isAdmin) {
      const privateCount = stories.filter(
        (s) =>
          s.creatorId === currentUser?.uid &&
          s.isPublic === false &&
          s.copyrightFlag !== true,
      ).length;
      const limit = isPaid ? 100 : 10;
      if (privateCount >= limit) {
        showAlert(
          'Private Story Limit Reached',
          `You currently have ${privateCount} elective private stories. ${isPaid ? 'Paid' : 'Free'} tier users are allowed up to ${limit} private stories at one time. Copyright-flagged stories do not count toward this limit. Please delete some private stories or make them public to enable toggling.`,
          'warning',
        );
        return false;
      }
    }

    try {
      await updateStoryVisibility(storyId, newIsPublic);
      loadStoriesMetadata({ refresh: true, storyId });
      return newIsPublic;
    } catch (err) {
      console.error('Error updating story privacy:', err);
      showAlert(
        'Update Failed',
        'Failed to update story privacy status.',
        'error',
      );
      return false;
    }
  };

    const handleRateStory = async (
      storyId: string,
      rating: number,
    ): Promise<boolean> => {
      if (!currentUser) {
        showAlert(
          'Authentication Required',
          'Please sign in to rate books.',
          'warning',
        );
        return false;
      }
      try {
        await rateStory(storyId, currentUser.uid, rating);
        const applyRating = (list: Story[]) =>
          list.map((s) =>
            s.id === storyId
              ? {
                ...s,
                ratings: {
                  ...(s.ratings || {}),
                  [currentUser.uid]: rating,
                },
              }
              : s,
          );
        setPublicStories(applyRating);
        setPrivateStories(applyRating);
        loadStoriesMetadata({ refresh: true, storyId });
        return true;
      } catch (error) {
        console.error('Rating error:', error);
        showAlert(
          'Rating Failed',
          'Failed to save rating. Permissions restricted or connection error.',
          'error',
        );
        return false;
      }
    };

    const handleUpdateStoryMetadata = async (
      story: Story,
      updates: StoryMetadataUpdate,
    ): Promise<Story> => {
      if (!canEditStoryMetadata(story, currentUser)) {
        throw new Error("You are not authorized to edit this book's metadata.");
      }

      const cleanUpdates: StoryMetadataUpdate = {};
      if (updates.title !== undefined) {
        const trimmedTitle = updates.title.trim();
        if (!trimmedTitle) {
          throw new Error('Book title cannot be empty.');
        }
        cleanUpdates.title = trimmedTitle;
      }
      if (updates.description !== undefined) {
        cleanUpdates.description = updates.description.trim();
      }
      if (updates.cefrLevel !== undefined) {
        cleanUpdates.cefrLevel = updates.cefrLevel;
      }
      if (updates.genre !== undefined) {
        cleanUpdates.genre = updates.genre;
      }
      if (updates.language !== undefined) {
        cleanUpdates.language = updates.language;
      }
      if (updates.translationLanguage !== undefined) {
        cleanUpdates.translationLanguage = updates.translationLanguage;
      }
      if (updates.editionGroupId !== undefined) {
        cleanUpdates.editionGroupId = updates.editionGroupId.trim();
      }

      const editionFieldChanged =
        cleanUpdates.cefrLevel !== undefined ||
        cleanUpdates.language !== undefined ||
        cleanUpdates.translationLanguage !== undefined;
      if (story.editionGroupId && story.editionKey && editionFieldChanged) {
        cleanUpdates.editionKey = buildEditionKey(
          story.editionGroupId,
          cleanUpdates.language ?? story.language,
          cleanUpdates.cefrLevel ?? story.cefrLevel,
          cleanUpdates.translationLanguage !== undefined
            ? cleanUpdates.translationLanguage
            : story.translationLanguage,
        );
      }

      if (!story.isUnsaved) {
        try {
          await updateStoryMetadata(story.id, cleanUpdates);
        } catch (err: any) {
          const responseData = err?.response?.data || err?.data || {};
          const msg = String(err?.message || '');
          if (
            responseData?.editionKey ||
            msg.includes('editionKey') ||
            msg.toUpperCase().includes('UNIQUE')
          ) {
            throw new Error(
              'Another edition of this book already exists with that language and CEFR level.',
            );
          }
          throw err;
        }
      }

      const normalizedUpdates: Partial<Story> = { ...cleanUpdates };
      if ('editionGroupId' in cleanUpdates) {
        normalizedUpdates.editionGroupId =
          cleanUpdates.editionGroupId || undefined;
      }

      const applyUpdates = (list: Story[]) =>
        list.map((s) =>
          s.id === story.id ? { ...s, ...normalizedUpdates } : s,
        );
      setPublicStories(applyUpdates);
      setPrivateStories(applyUpdates);
      setOfflineCachedStories(applyUpdates);

      const cached = await getStory(story.id);
      if (cached) {
        await saveStory({ ...cached, ...normalizedUpdates });
      }

      if (!story.isUnsaved && story.isPublic !== false) {
        loadStoriesMetadata({ refresh: true, storyId: story.id });
      }

      return { ...story, ...normalizedUpdates };
    };

    // Load stories metadata on login/logout or tab switch
    // biome-ignore lint/correctness/useExhaustiveDependencies: Refetch metadata on authentication status changes
    useEffect(() => {
      loadStoriesMetadata();
    }, [currentUser?.uid, currentUser?.email, loadStoriesMetadata]);

    // Clear private stories when user logs out
    useEffect(() => {
      if (!currentUser) {
        setPrivateStories([]);
      }
    }, [currentUser]);

    return {
      stories,
      setPublicStories,
      setPrivateStories,
      storiesLoading,
      privateStoriesLoading,
      loadStoriesMetadata,
      loadPrivateStories,
      handleSelectStory,
      handleDeleteStory,
      handleToggleStoryPrivacy,
      handleRateStory,
      handleUpdateStoryMetadata,
    };
  }
