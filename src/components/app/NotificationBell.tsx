import {
  Bell,
  BookOpen,
  CheckCheck,
  Flame,
  Settings,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  Story,
  UserNotificationPreferences,
  UserStreakData,
} from '../../types';
import { getStoryCoverUrls } from '../../utils/coverUtils';

interface NotificationBellProps {
  streakData: UserStreakData | null;
  isStreakMetToday: boolean;
  notificationPrefs: UserNotificationPreferences | null;
  newBooksNotifications: Story[];
  unreadCount: number;
  pushSupported: boolean;
  vapidAvailable: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  isSubscribedOnThisDevice: boolean;
  isPushBusy: boolean;
  onSelectStory: (story: Story) => void;
  onMarkAllSeen: () => void;
  onOpenStreakDashboard: () => void;
  onOpenNotificationSettings: () => void;
  onEnablePush: () => Promise<boolean>;
}

function formatRelativeTime(isoString?: string): string {
  if (!isoString) return '';
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return '';
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

export default function NotificationBell({
  streakData,
  isStreakMetToday,
  notificationPrefs,
  newBooksNotifications,
  unreadCount,
  pushSupported,
  vapidAvailable,
  pushPermission,
  isSubscribedOnThisDevice,
  isPushBusy,
  onSelectStory,
  onMarkAllSeen,
  onOpenStreakDashboard,
  onOpenNotificationSettings,
  onEnablePush,
}: NotificationBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const hasActiveUnmetStreak = Boolean(
    streakData && streakData.currentStreak > 0 && !isStreakMetToday,
  );
  const studyLanguages = notificationPrefs?.studyLanguages || [];

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const showPushPrompt =
    pushSupported &&
    vapidAvailable &&
    !isSubscribedOnThisDevice &&
    pushPermission !== 'denied';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="p-2 text-slate-800 dark:text-slate-200 hover:bg-tj-primary-light rounded-full transition-all cursor-pointer relative flex items-center justify-center bg-transparent border-0 focus:outline-none"
        title="Notifications"
        aria-label="Notifications"
        aria-expanded={isOpen}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-tj-primary text-tj-bg-main text-[10px] font-extrabold flex items-center justify-center leading-none border border-tj-bg-main">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : hasActiveUnmetStreak ? (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 border border-tj-bg-main" />
        ) : null}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-tj-bg-card rounded-2xl border border-tj-border-main shadow-xl z-50 text-tj-text-main font-sans overflow-hidden"
          style={{ top: '100%' }}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-tj-border-main/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-tj-primary" />
              <span className="text-xs font-bold">Notifications</span>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onMarkAllSeen();
                  }}
                  className="flex items-center gap-1 text-[11px] font-semibold text-tj-primary hover:underline bg-transparent border-0 cursor-pointer p-0"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenNotificationSettings();
                }}
                className="p-1 text-tj-text-muted hover:text-tj-primary hover:bg-tj-primary-light rounded-lg transition-colors bg-transparent border-0 cursor-pointer"
                title="Notification settings"
                aria-label="Notification settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[70vh] overflow-y-auto divide-y divide-tj-border-main/40">
            {/* Active streak at risk */}
            {hasActiveUnmetStreak && streakData && (
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onOpenStreakDashboard();
                }}
                className="w-full px-4 py-3 bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/70 dark:hover:bg-amber-950/30 transition-colors flex items-start gap-3 text-left border-0 cursor-pointer"
              >
                <div className="p-1.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5">
                  <Flame className="w-4 h-4 fill-amber-500 text-amber-500" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-tj-text-main">
                    Keep your {streakData.currentStreak}-day streak alive!
                  </p>
                  <p className="text-[11px] text-tj-text-muted mt-0.5 leading-snug">
                    Read a chapter or review vocabulary today so your streak
                    doesn&apos;t reset.
                  </p>
                </div>
              </button>
            )}

            {/* New Books in Studied Languages */}
            <div className="p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-tj-text-muted">
                  New Books in Your Languages
                </span>
                {studyLanguages.length > 0 && (
                  <div className="flex flex-wrap gap-1 justify-end">
                    {studyLanguages.slice(0, 3).map((lang) => (
                      <span
                        key={lang}
                        className="text-[10px] px-1.5 py-0.5 rounded-full bg-tj-primary-light text-tj-primary font-semibold"
                      >
                        {lang}
                      </span>
                    ))}
                    {studyLanguages.length > 3 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-tj-bg-recessed text-tj-text-muted font-semibold">
                        +{studyLanguages.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {studyLanguages.length === 0 ? (
                <div className="p-3 rounded-xl bg-tj-bg-recessed/70 border border-tj-border-main/60 text-center space-y-2">
                  <p className="text-xs text-tj-text-muted">
                    Select the languages you&apos;re studying to get alerted
                    when new graded books are published.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsOpen(false);
                      onOpenNotificationSettings();
                    }}
                    className="px-3 py-1.5 bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-[11px] font-bold rounded-lg cursor-pointer border-0"
                  >
                    Choose Study Languages
                  </button>
                </div>
              ) : newBooksNotifications.length === 0 ? (
                <div className="py-5 px-3 text-center space-y-1">
                  <BookOpen className="w-5 h-5 text-tj-text-muted/60 mx-auto" />
                  <p className="text-xs font-semibold text-tj-text-main">
                    You&apos;re all caught up!
                  </p>
                  <p className="text-[11px] text-tj-text-muted">
                    No unread books in {studyLanguages.join(', ')}.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {newBooksNotifications.map((story) => {
                    const coverUrl = getStoryCoverUrls(story)[0];
                    return (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          onSelectStory(story);
                        }}
                        className="w-full p-2 rounded-xl hover:bg-tj-bg-recessed/80 transition-colors flex items-center gap-3 text-left bg-transparent border-0 cursor-pointer"
                      >
                        <img
                          src={coverUrl}
                          alt={story.title}
                          className="w-10 h-14 object-cover rounded-lg border border-tj-border-main/60 shrink-0 bg-tj-bg-recessed"
                          loading="lazy"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-tj-text-main line-clamp-2 leading-snug">
                            {story.title}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                              {story.language}
                            </span>
                            {story.cefrLevel && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-tj-bg-recessed text-tj-text-muted">
                                {story.cefrLevel}
                              </span>
                            )}
                            <span className="text-[10px] text-tj-text-muted ml-auto">
                              {formatRelativeTime(story.createdAt)}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Push Opt-In Footer */}
          {showPushPrompt && (
            <div className="px-4 py-2.5 bg-tj-bg-recessed/70 border-t border-tj-border-main/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-tj-primary shrink-0" />
                <span className="text-[11px] text-tj-text-muted truncate">
                  Get streak &amp; book push alerts
                </span>
              </div>
              <button
                type="button"
                disabled={isPushBusy}
                onClick={() => {
                  void onEnablePush();
                }}
                className="px-2.5 py-1 bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main text-[11px] font-bold rounded-lg cursor-pointer border-0 shrink-0 disabled:opacity-50"
              >
                {isPushBusy ? 'Enabling...' : 'Enable'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
