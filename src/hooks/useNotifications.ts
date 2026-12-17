import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveUserProfileData } from '../services/db';
import { getAuthHeaders } from '../services/pocketbase';
import type {
  RecentlyReadItem,
  Story,
  UserNotificationPreferences,
  UserStreakData,
  VocabularyTerm,
} from '../types';

const PREFS_STORAGE_KEY_PREFIX = 'tj_notification_prefs_';
const DEFAULT_LOOKBACK_DAYS = 7;

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function inferStudyLanguages(
  stories: Story[],
  recentlyRead: RecentlyReadItem[],
  bookshelf: string[],
  savedVocab: VocabularyTerm[],
): string[] {
  const storyMap = new Map<string, Story>();
  for (const s of stories) {
    storyMap.set(s.id, s);
  }

  const langs = new Set<string>();

  for (const item of recentlyRead) {
    const lang = storyMap.get(item.storyId)?.language?.trim();
    if (lang) langs.add(lang);
  }

  for (const storyId of bookshelf) {
    const lang = storyMap.get(storyId)?.language?.trim();
    if (lang) langs.add(lang);
  }

  for (const term of savedVocab) {
    const lang = term.language?.trim();
    if (lang) langs.add(lang);
  }

  return Array.from(langs);
}

function buildDefaultPrefs(
  inferredLanguages: string[],
): UserNotificationPreferences {
  return {
    studyLanguages: inferredLanguages,
    studyLevels: [],
    inAppNewBooksEnabled: true,
    pushEnabled: false,
    streakReminderEnabled: true,
    newBooksPushEnabled: true,
    reminderHour: 19,
    timezone: detectBrowserTimezone(),
    lastSeenNewBooksAt: new Date(
      Date.now() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString(),
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function checkIsIosSafariWithoutPwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true;
  return !isStandalone;
}

interface UseNotificationsOptions {
  currentUser: { uid: string } | null;
  stories: Story[];
  recentlyRead: RecentlyReadItem[];
  bookshelf: string[];
  savedVocab: VocabularyTerm[];
  streakData: UserStreakData | null;
}

export function useNotifications({
  currentUser,
  stories,
  recentlyRead,
  bookshelf,
  savedVocab,
}: UseNotificationsOptions) {
  const [notificationPrefs, setNotificationPrefs] =
    useState<UserNotificationPreferences | null>(null);
  const prefsRef = useRef<UserNotificationPreferences | null>(null);
  useEffect(() => {
    prefsRef.current = notificationPrefs;
  }, [notificationPrefs]);

  const [pushSupported, setPushSupported] = useState(false);
  const [isIosSafariWithoutPwa, setIsIosSafariWithoutPwa] = useState(false);
  const [pushPermission, setPushPermission] = useState<
    NotificationPermission | 'unsupported'
  >('unsupported');
  const [vapidAvailable, setVapidAvailable] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState('');
  const [isSubscribedOnThisDevice, setIsSubscribedOnThisDevice] =
    useState(false);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  const storiesRef = useRef(stories);
  const recentlyReadRef = useRef(recentlyRead);
  const bookshelfRef = useRef(bookshelf);
  const savedVocabRef = useRef(savedVocab);

  useEffect(() => {
    storiesRef.current = stories;
    recentlyReadRef.current = recentlyRead;
    bookshelfRef.current = bookshelf;
    savedVocabRef.current = savedVocab;
  }, [stories, recentlyRead, bookshelf, savedVocab]);

  // Hydrate cached preferences on user change (SSR-safe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!currentUser?.uid) {
      setNotificationPrefs(null);
      return;
    }
    const raw = localStorage.getItem(
      PREFS_STORAGE_KEY_PREFIX + currentUser.uid,
    );
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as UserNotificationPreferences;
        setNotificationPrefs(parsed);
      } catch {
        // Ignore malformed local cache
      }
    }
  }, [currentUser?.uid]);

  // Check browser push support, permission, VAPID public key, and current SW subscription
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser?.uid) return;

    const iosNeedsInstall = checkIsIosSafariWithoutPwa();
    setIsIosSafariWithoutPwa(iosNeedsInstall);

    const supported =
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window;
    setPushSupported(supported);

    if ('Notification' in window) {
      setPushPermission(Notification.permission);
    } else {
      setPushPermission('unsupported');
    }

    let cancelled = false;

    fetch('/api/notifications/vapid-public-key')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setVapidAvailable(Boolean(data.enabled && data.publicKey));
        setVapidPublicKey(data.publicKey || '');
      })
      .catch(() => {
        if (!cancelled) {
          setVapidAvailable(false);
        }
      });

    if (supported) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          if (!cancelled) {
            setIsSubscribedOnThisDevice(Boolean(sub));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setIsSubscribedOnThisDevice(false);
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid]);

  const persistPrefs = useCallback(
    async (userId: string, nextPrefs: UserNotificationPreferences) => {
      setNotificationPrefs(nextPrefs);
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          PREFS_STORAGE_KEY_PREFIX + userId,
          JSON.stringify(nextPrefs),
        );
      }
      try {
        await saveUserProfileData(userId, { notificationPrefs: nextPrefs });
      } catch (err) {
        console.error(
          '[useNotifications] Failed to persist notificationPrefs:',
          err,
        );
      }
    },
    [],
  );

  const syncInitialNotificationPrefs = useCallback(
    async (
      userId: string,
      profilePrefs: UserNotificationPreferences | null | undefined,
    ) => {
      if (!userId) return;

      const inferred = inferStudyLanguages(
        storiesRef.current,
        recentlyReadRef.current,
        bookshelfRef.current,
        savedVocabRef.current,
      );

      const detectedTz = detectBrowserTimezone();
      let resolved: UserNotificationPreferences;
      let shouldPersist = false;

      if (profilePrefs && typeof profilePrefs === 'object') {
        resolved = {
          ...buildDefaultPrefs(inferred),
          ...profilePrefs,
          studyLanguages: Array.isArray(profilePrefs.studyLanguages)
            ? profilePrefs.studyLanguages
            : inferred,
          studyLevels: Array.isArray(profilePrefs.studyLevels)
            ? profilePrefs.studyLevels
            : [],
        };
        if (resolved.pushEnabled && resolved.timezone !== detectedTz) {
          resolved.timezone = detectedTz;
          shouldPersist = true;
        }
      } else {
        resolved = buildDefaultPrefs(inferred);
        shouldPersist = true;
      }

      setNotificationPrefs(resolved);
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          PREFS_STORAGE_KEY_PREFIX + userId,
          JSON.stringify(resolved),
        );
      }

      if (shouldPersist) {
        try {
          await saveUserProfileData(userId, { notificationPrefs: resolved });
        } catch (err) {
          console.warn(
            '[useNotifications] Failed to save initial notificationPrefs:',
            err,
          );
        }
      }
    },
    [],
  );

  const updateNotificationPrefs = useCallback(
    async (patch: Partial<UserNotificationPreferences>) => {
      if (!currentUser?.uid) return;
      const base =
        prefsRef.current ||
        buildDefaultPrefs(
          inferStudyLanguages(
            storiesRef.current,
            recentlyReadRef.current,
            bookshelfRef.current,
            savedVocabRef.current,
          ),
        );
      const next: UserNotificationPreferences = {
        ...base,
        ...patch,
      };
      await persistPrefs(currentUser.uid, next);
    },
    [currentUser?.uid, persistPrefs],
  );

  // Compute unread new books matching the user's studied languages & optional CEFR levels
  const newBooksNotifications = useMemo(() => {
    if (!currentUser?.uid || !notificationPrefs) return [];
    if (!notificationPrefs.inAppNewBooksEnabled) return [];

    const studyLangs = new Set(
      (notificationPrefs.studyLanguages || []).map((l) =>
        l.trim().toLowerCase(),
      ),
    );
    if (studyLangs.size === 0) return [];

    const studyLevels = new Set(
      (notificationPrefs.studyLevels || []).map((lvl) =>
        lvl.trim().toLowerCase(),
      ),
    );

    const lastSeenMs = notificationPrefs.lastSeenNewBooksAt
      ? new Date(notificationPrefs.lastSeenNewBooksAt).getTime()
      : Date.now() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;

    return stories
      .filter((story) => {
        if (story.isPublic === false || !story.isCompleted) return false;
        if (story.copyrightFlag === true) return false;
        if (story.creatorId === currentUser.uid) return false;

        const lang = (story.language || '').trim().toLowerCase();
        if (!studyLangs.has(lang)) return false;

        if (studyLevels.size > 0) {
          const lvl = (story.cefrLevel || '').trim().toLowerCase();
          if (!studyLevels.has(lvl)) return false;
        }

        const createdMs = new Date(story.createdAt).getTime();
        if (Number.isNaN(createdMs)) return false;
        return createdMs > lastSeenMs;
      })
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 20);
  }, [currentUser?.uid, notificationPrefs, stories]);

  const unreadCount = notificationPrefs?.inAppNewBooksEnabled
    ? newBooksNotifications.length
    : 0;

  // Keep PWA app icon badge synced with unread count
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as any;
      if (unreadCount > 0 && typeof nav.setAppBadge === 'function') {
        void nav.setAppBadge(unreadCount);
      } else if (unreadCount === 0 && typeof nav.clearAppBadge === 'function') {
        void nav.clearAppBadge();
      }
    } catch {
      // Ignore badge API errors on unsupported platforms
    }
  }, [unreadCount]);

  const markAllBooksSeen = useCallback(async () => {
    if (!currentUser?.uid) return;
    await updateNotificationPrefs({
      lastSeenNewBooksAt: new Date().toISOString(),
    });
  }, [currentUser?.uid, updateNotificationPrefs]);

  const enablePushNotifications = useCallback(async (): Promise<boolean> => {
    if (!currentUser?.uid) return false;
    setPushError(null);
    setIsPushBusy(true);

    try {
      if (!pushSupported) {
        setPushError('Push notifications are not supported in this browser.');
        return false;
      }
      if (!vapidAvailable || !vapidPublicKey) {
        setPushError(
          'Push notifications are not configured on the server yet.',
        );
        return false;
      }

      const permission = await Notification.requestPermission();
      setPushPermission(permission);
      if (permission !== 'granted') {
        setPushError(
          permission === 'denied'
            ? 'Notifications are blocked in your browser settings.'
            : 'Notification permission was dismissed.',
        );
        return false;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(
            vapidPublicKey,
          ) as unknown as BufferSource,
        });
      }

      const subJson = subscription.toJSON();
      const response = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ subscription: subJson }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(
          errData.error || 'Failed to register push subscription.',
        );
      }

      setIsSubscribedOnThisDevice(true);
      await updateNotificationPrefs({
        pushEnabled: true,
        timezone: detectBrowserTimezone(),
      });
      return true;
    } catch (err: any) {
      console.error('[useNotifications] enablePushNotifications error:', err);
      setPushError(err?.message || 'Failed to enable push notifications.');
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [
    currentUser?.uid,
    pushSupported,
    updateNotificationPrefs,
    vapidAvailable,
    vapidPublicKey,
  ]);

  const disablePushNotifications = useCallback(async (): Promise<boolean> => {
    if (!currentUser?.uid) return false;
    setPushError(null);
    setIsPushBusy(true);

    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          const endpoint = subscription.endpoint;
          await subscription.unsubscribe();
          await fetch('/api/notifications/unsubscribe', {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ endpoint }),
          }).catch(() => {});
        }
      }

      setIsSubscribedOnThisDevice(false);
      await updateNotificationPrefs({ pushEnabled: false });
      return true;
    } catch (err: any) {
      console.error('[useNotifications] disablePushNotifications error:', err);
      setPushError(err?.message || 'Failed to disable push notifications.');
      return false;
    } finally {
      setIsPushBusy(false);
    }
  }, [currentUser?.uid, updateNotificationPrefs]);

  const sendTestPush = useCallback(async (): Promise<{
    success: boolean;
    message: string;
  }> => {
    try {
      const response = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return {
          success: false,
          message: data.error || 'Failed to send test notification.',
        };
      }
      if ((data.sent ?? 0) === 0) {
        return {
          success: false,
          message: 'No active push subscriptions found for your account.',
        };
      }
      return {
        success: true,
        message: 'Test notification sent! Check your device.',
      };
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || 'Network error sending test notification.',
      };
    }
  }, []);

  return {
    notificationPrefs,
    newBooksNotifications,
    unreadCount,
    pushSupported,
    isIosSafariWithoutPwa,
    pushPermission,
    vapidAvailable,
    isSubscribedOnThisDevice,
    isPushBusy,
    pushError,
    syncInitialNotificationPrefs,
    updateNotificationPrefs,
    markAllBooksSeen,
    enablePushNotifications,
    disablePushNotifications,
    sendTestPush,
  };
}
