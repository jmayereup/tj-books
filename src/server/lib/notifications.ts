import PocketBaseClass from 'pocketbase';
import * as webpush from 'web-push';
import type { UserNotificationPreferences, UserStreakData } from '../../types';
import { ensureAdminAuth, getPocketBaseUrl, pb } from './pocketbase';

const PocketBase = (PocketBaseClass as any).default || PocketBaseClass;

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

let vapidInitialized = false;
let vapidConfigured = false;
let cachedPublicKey = '';

function initVapidIfNeeded(): boolean {
  if (vapidInitialized) return vapidConfigured;
  vapidInitialized = true;

  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (
    process.env.VAPID_SUBJECT || 'mailto:support@teacherjake.com'
  ).trim();

  if (!publicKey || !privateKey) {
    vapidConfigured = false;
    cachedPublicKey = '';
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
    cachedPublicKey = publicKey;
  } catch (err) {
    console.error('[Notifications] Failed to configure VAPID details:', err);
    vapidConfigured = false;
    cachedPublicKey = '';
  }

  return vapidConfigured;
}

export function isWebPushConfigured(): boolean {
  return initVapidIfNeeded();
}

export function getVapidPublicKey(): string {
  initVapidIfNeeded();
  return cachedPublicKey;
}

export async function verifyPocketBaseUserToken(
  authHeader?: string,
): Promise<{ id: string; email?: string } | null> {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  if (!token) return null;

  try {
    const tempPb = new PocketBase(getPocketBaseUrl());
    tempPb.autoCancellation(false);
    tempPb.authStore.save(token, null);
    const authData = await tempPb.collection('users').authRefresh();
    const record = authData?.record;
    if (!record?.id) return null;
    return { id: record.id, email: record.email };
  } catch {
    return null;
  }
}

function escapePbFilterValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function parseJsonField<T>(field: unknown): T | null {
  if (field === null || field === undefined || field === '') return null;
  if (typeof field === 'object') return field as T;
  if (typeof field === 'string') {
    try {
      return JSON.parse(field) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export async function upsertPushSubscription(
  userId: string,
  subscription: PushSubscriptionInput,
  userAgent?: string,
): Promise<void> {
  await ensureAdminAuth();
  const safeEndpoint = escapePbFilterValue(subscription.endpoint);
  const existing = await pb
    .collection('push_subscriptions')
    .getList(1, 1, { filter: `endpoint = "${safeEndpoint}"` });

  const payload = {
    user: userId,
    endpoint: subscription.endpoint,
    p256dh: subscription.keys.p256dh,
    auth: subscription.keys.auth,
    userAgent: userAgent ? userAgent.slice(0, 500) : '',
  };

  if (existing.items.length > 0) {
    await pb
      .collection('push_subscriptions')
      .update(existing.items[0].id, payload);
  } else {
    await pb.collection('push_subscriptions').create(payload);
  }
}

export async function removePushSubscription(
  userId: string,
  endpoint: string,
): Promise<void> {
  await ensureAdminAuth();
  const safeUser = escapePbFilterValue(userId);
  const safeEndpoint = escapePbFilterValue(endpoint);
  const existing = await pb.collection('push_subscriptions').getList(1, 10, {
    filter: `user = "${safeUser}" && endpoint = "${safeEndpoint}"`,
  });
  await Promise.all(
    existing.items.map((item: any) =>
      pb.collection('push_subscriptions').delete(item.id),
    ),
  );
}

export async function sendPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!isWebPushConfigured()) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  await ensureAdminAuth();
  const safeUser = escapePbFilterValue(userId);
  const subs = await pb.collection('push_subscriptions').getFullList({
    filter: `user = "${safeUser}"`,
  });

  if (subs.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const bodyStr = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/',
    tag: payload.tag,
    icon: payload.icon || '/tj-logo-192.png',
    badge: payload.badge || '/tj-badge-96.png',
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    subs.map(async (sub: any) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyStr,
        );
        sent++;
      } catch (err: any) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          removed++;
          try {
            await pb.collection('push_subscriptions').delete(sub.id);
          } catch {
            // Ignore cleanup errors
          }
        } else {
          failed++;
          console.warn(
            `[Notifications] Push delivery failed for user ${userId} (status=${statusCode ?? 'unknown'}):`,
            err?.message || err,
          );
        }
      }
    }),
  );

  return { sent, failed, removed };
}

function getLocalDateAndHour(
  timezone: string,
  now = new Date(),
): { localToday: string; localYesterday: string; localHour: number } {
  let tz = timezone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now);
  } catch {
    tz = 'UTC';
  }

  const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const localToday = dateFormatter.format(now);

  // Compute yesterday relative to localToday calendar date
  const yesterdayRef = new Date(`${localToday}T12:00:00Z`);
  yesterdayRef.setUTCDate(yesterdayRef.getUTCDate() - 1);
  const localYesterday = yesterdayRef.toISOString().slice(0, 10);

  const hourFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    hour12: false,
  });
  const parsedHour = Number.parseInt(hourFormatter.format(now), 10);
  const localHour = Number.isNaN(parsedHour) ? 0 : parsedHour % 24;

  return { localToday, localYesterday, localHour };
}

let isStreakSweepRunning = false;

export async function runStreakReminderSweep(): Promise<void> {
  if (!isWebPushConfigured() || isStreakSweepRunning) return;
  isStreakSweepRunning = true;

  try {
    await ensureAdminAuth();
    const users = await pb.collection('users').getFullList({
      filter: 'notificationPrefs != "" && streak != ""',
      fields: 'id,streak,notificationPrefs',
    });

    const now = new Date();

    for (const user of users) {
      const prefs = parseJsonField<UserNotificationPreferences>(
        user.notificationPrefs,
      );
      const streak = parseJsonField<UserStreakData>(user.streak);
      if (!prefs || !streak) continue;
      if (!prefs.pushEnabled || prefs.streakReminderEnabled === false) continue;
      if ((streak.currentStreak ?? 0) <= 0) continue;

      const { localToday, localYesterday, localHour } = getLocalDateAndHour(
        prefs.timezone || 'UTC',
        now,
      );

      const reminderHour =
        typeof prefs.reminderHour === 'number' &&
        Number.isInteger(prefs.reminderHour) &&
        prefs.reminderHour >= 0 &&
        prefs.reminderHour <= 23
          ? prefs.reminderHour
          : 19;

      const windowEnd = Math.min(23, reminderHour + 3);
      if (localHour < reminderHour || localHour > windowEnd) continue;

      const alreadyActiveToday =
        streak.lastActiveDate === localToday ||
        (Array.isArray(streak.activityHistory) &&
          streak.activityHistory.includes(localToday));

      if (alreadyActiveToday) continue;
      if (streak.lastActiveDate !== localYesterday) continue;
      if (prefs.lastStreakNotifiedDate === localToday) continue;

      const result = await sendPushToUser(user.id, {
        title: `Keep your ${streak.currentStreak}-day streak alive!`,
        body: 'Read a chapter or review vocab today to extend your streak.',
        url: '/bookshelf',
        tag: `streak-reminder-${localToday}`,
      });

      if (result.sent > 0) {
        const updatedPrefs: UserNotificationPreferences = {
          ...prefs,
          lastStreakNotifiedDate: localToday,
        };
        try {
          await pb
            .collection('users')
            .update(user.id, { notificationPrefs: updatedPrefs });
        } catch (updateErr) {
          console.warn(
            `[Notifications] Failed to update lastStreakNotifiedDate for ${user.id}:`,
            updateErr,
          );
        }
      }
    }
  } catch (err) {
    console.error('[Notifications] Streak reminder sweep error:', err);
  } finally {
    isStreakSweepRunning = false;
  }
}

let schedulerStarted = false;

export function initNotificationSchedulers(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  if (!isWebPushConfigured()) {
    console.log(
      '[Notifications] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set — Web Push schedulers disabled.',
    );
    return;
  }

  console.log(
    '[Notifications] Web Push streak reminder scheduler initialized (15-minute interval).',
  );

  const runAll = () => {
    void runStreakReminderSweep();
  };

  setTimeout(runAll, 60 * 1000);
  setInterval(runAll, 15 * 60 * 1000);
}
