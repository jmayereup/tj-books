import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import {
  CacheFirst,
  NetworkFirst,
  StaleWhileRevalidate,
} from 'workbox-strategies';

interface PrecacheEntryLike {
  url: string;
  revision: string | null;
}

interface PushMessageDataLike {
  json: () => unknown;
  text: () => string;
}

interface PushEventLike extends Event {
  data: PushMessageDataLike | null;
  waitUntil: (f: Promise<unknown>) => void;
}

interface NotificationOptionsLike {
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: {
    url?: string;
    [key: string]: unknown;
  };
}

interface NotificationLike {
  close: () => void;
  data?: {
    url?: string;
    [key: string]: unknown;
  };
}

interface NotificationClickEventLike extends Event {
  notification: NotificationLike;
  waitUntil: (f: Promise<unknown>) => void;
}

interface WindowClientLike {
  url: string;
  focused?: boolean;
  focus: () => Promise<WindowClientLike>;
  navigate?: (url: string) => Promise<WindowClientLike | null>;
}

interface SWGlobalScope {
  __WB_MANIFEST: Array<PrecacheEntryLike | string>;
  skipWaiting: () => Promise<void>;
  location: {
    origin: string;
  };
  registration: {
    showNotification: (
      title: string,
      options?: NotificationOptionsLike,
    ) => Promise<void>;
  };
  clients: {
    matchAll: (options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }) => Promise<WindowClientLike[]>;
    openWindow: (url: string) => Promise<WindowClientLike | null>;
  };
  addEventListener: (type: string, listener: (event: any) => void) => void;
}

const sw = self as unknown as SWGlobalScope;

void sw.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWGlobalScope).__WB_MANIFEST);

// SPA navigation fallback (skipping /covers and /api/)
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/covers/, /^\/api\//],
  }),
);

// Google Fonts stylesheets
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

// Google Fonts static assets
registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

// Stories metadata API
registerRoute(
  /\/api\/stories\/metadata/,
  new NetworkFirst({
    cacheName: 'stories-metadata-cache',
    networkTimeoutSeconds: 3,
    plugins: [
      new ExpirationPlugin({
        maxEntries: 1,
        maxAgeSeconds: 60 * 60 * 24,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

// Story covers
registerRoute(
  ({ url }) =>
    url.pathname.startsWith('/covers/') ||
    url.hostname === 'files.teacherjake.com' ||
    url.hostname === 'gen.teacherjake.com' ||
    (url.hostname === 'pb.teacherjake.com' &&
      url.pathname.startsWith('/api/files/')),
  new StaleWhileRevalidate({
    cacheName: 'story-covers-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 100,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

// Web Push notification handler
sw.addEventListener('push', (event: PushEventLike) => {
  let payload: {
    title?: string;
    body?: string;
    icon?: string;
    badge?: string;
    tag?: string;
    url?: string;
  } = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as typeof payload;
      }
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }

  const title = payload.title || 'Easy eBooks';
  const options: NotificationOptionsLike = {
    body: payload.body || '',
    icon: payload.icon || '/tj-logo-192.png',
    badge: payload.badge || '/tj-logo-maskable-192.png',
    tag: payload.tag,
    data: {
      url: payload.url || '/',
    },
  };

  event.waitUntil(sw.registration.showNotification(title, options));
});

// Notification click handler: focus existing app window or open a new one
sw.addEventListener(
  'notificationclick',
  (event: NotificationClickEventLike) => {
    event.notification.close();

    const rawUrl = event.notification.data?.url || '/';
    const targetUrl = new URL(rawUrl, sw.location.origin).href;

    event.waitUntil(
      sw.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then(async (clientList) => {
          for (const client of clientList) {
            if (client.url.startsWith(sw.location.origin)) {
              if (client.navigate) {
                try {
                  await client.navigate(targetUrl);
                } catch {
                  // Ignore navigation failures and still focus the window
                }
              }
              return client.focus();
            }
          }
          return sw.clients.openWindow(targetUrl);
        }),
    );
  },
);
