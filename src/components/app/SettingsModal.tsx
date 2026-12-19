import {
  AlertTriangle,
  Bell,
  ChevronDown,
  Cpu,
  ExternalLink,
  Globe,
  Info,
  Key,
  Lock,
  Send,
  Settings,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  COVER_IMAGE_MODELS,
  FRONTIER_LATEST_MODELS,
  formatCoverModelPriceIndicator,
  formatModelPriceIndicator,
  isMuseModel,
  MODEL_PRICES_LAST_UPDATED,
} from '../../constants/models';
import {
  calculateBaselineStoryCost,
  fetchOpenRouterModels,
  type OpenRouterModelInfo,
} from '../../services/modelPricingService';
import { useAuthStore } from '../../store/authStore';
import { useUIStore } from '../../store/uiStore';
import {
  CEFR_LEVELS,
  SUPPORTED_LANGUAGES,
  type UserNotificationPreferences,
} from '../../types';
import { buildApiHeaders } from '../../utils/modelUtils';
import AgeVerificationModal from '../creator/AgeVerificationModal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  handleSaveCustomOpenRouterKey: (key: string) => void;
  isPaid: boolean;
  initialSection?: 'general' | 'notifications';
  notificationPrefs?: UserNotificationPreferences | null;
  availableLibraryLanguages?: string[];
  pushSupported?: boolean;
  isIosSafariWithoutPwa?: boolean;
  pushPermission?: NotificationPermission | 'unsupported';
  vapidAvailable?: boolean;
  isSubscribedOnThisDevice?: boolean;
  isPushBusy?: boolean;
  pushError?: string | null;
  onUpdateNotificationPrefs?: (
    patch: Partial<UserNotificationPreferences>,
  ) => Promise<void>;
  onEnablePush?: () => Promise<boolean>;
  onDisablePush?: () => Promise<boolean>;
  onSendTestPush?: () => Promise<{ success: boolean; message: string }>;
}

function resolveModelSelection(
  modelId: string,
  presets: ReadonlyArray<{ id: string }>,
): { option: string; customInput: string } {
  const isPreset = presets.some((m) => m.id === modelId);
  return {
    option: isPreset ? modelId : 'custom',
    customInput: isPreset ? '' : modelId,
  };
}

export default function SettingsModal({
  isOpen,
  onClose,
  handleSaveCustomOpenRouterKey,
  isPaid,
  initialSection = 'general',
  notificationPrefs = null,
  availableLibraryLanguages = [],
  pushSupported = false,
  isIosSafariWithoutPwa = false,
  pushPermission = 'unsupported',
  vapidAvailable = false,
  isSubscribedOnThisDevice = false,
  isPushBusy = false,
  pushError = null,
  onUpdateNotificationPrefs,
  onEnablePush,
  onDisablePush,
  onSendTestPush,
}: SettingsModalProps) {
  const {
    customOpenRouterKey,
    translationTargetLanguage,
    setTranslationTargetLanguage,
    defaultStoryModel,
    setDefaultStoryModel,
    defaultGlossaryModel,
    setDefaultGlossaryModel,
    defaultTranslationModel,
    setDefaultTranslationModel,
    defaultCoverModel,
    setDefaultCoverModel,
    isAgeVerified,
    setIsAgeVerified,
  } = useUIStore();
  const { currentUser } = useAuthStore();
  const [isTestingKey, setIsTestingKey] = useState<boolean>(false);
  const [keyTestResult, setKeyTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [showAgeVerificationModal, setShowAgeVerificationModal] =
    useState<boolean>(false);
  const [pendingStoryModelOption, setPendingStoryModelOption] = useState<
    string | null
  >(null);
  const [pendingCoverModelOption, setPendingCoverModelOption] = useState<
    string | null
  >(null);

  const [apiKeyInput, setApiKeyInput] = useState<string>(
    customOpenRouterKey || '',
  );
  const notificationsSectionRef = useRef<HTMLDivElement>(null);
  const [testPushResult, setTestPushResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [isSendingTestPush, setIsSendingTestPush] = useState(false);

  useEffect(() => {
    if (isOpen && initialSection === 'notifications') {
      const timer = setTimeout(() => {
        notificationsSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!isOpen) {
      setTestPushResult(null);
    }
  }, [isOpen]);

  // Default Story Model selection state
  const initialStory = resolveModelSelection(
    defaultStoryModel,
    FRONTIER_LATEST_MODELS,
  );
  const [selectedStoryModelOption, setSelectedStoryModelOption] =
    useState<string>(initialStory.option);
  const [customStoryModelIdInput, setCustomStoryModelIdInput] =
    useState<string>(initialStory.customInput);

  // Default Glossary Model selection state
  const initialGlossary = resolveModelSelection(
    defaultGlossaryModel,
    FRONTIER_LATEST_MODELS,
  );
  const [selectedGlossaryModelOption, setSelectedGlossaryModelOption] =
    useState<string>(initialGlossary.option);
  const [customGlossaryModelIdInput, setCustomGlossaryModelIdInput] =
    useState<string>(initialGlossary.customInput);

  // Default Word Translation Model selection state
  const initialTranslation = resolveModelSelection(
    defaultTranslationModel,
    FRONTIER_LATEST_MODELS,
  );
  const [selectedTranslationModelOption, setSelectedTranslationModelOption] =
    useState<string>(initialTranslation.option);
  const [customTranslationModelIdInput, setCustomTranslationModelIdInput] =
    useState<string>(initialTranslation.customInput);

  // Default Cover Model selection state
  const initialCover = resolveModelSelection(
    defaultCoverModel,
    COVER_IMAGE_MODELS,
  );
  const [selectedCoverModelOption, setSelectedCoverModelOption] =
    useState<string>(initialCover.option);
  const [customCoverModelIdInput, setCustomCoverModelIdInput] =
    useState<string>(initialCover.customInput);

  useEffect(() => {
    if (!isOpen) return;
    setKeyTestResult(null);
    setApiKeyInput(customOpenRouterKey || '');

    const story = resolveModelSelection(
      defaultStoryModel,
      FRONTIER_LATEST_MODELS,
    );
    setSelectedStoryModelOption(story.option);
    setCustomStoryModelIdInput(story.customInput);

    const glossary = resolveModelSelection(
      defaultGlossaryModel,
      FRONTIER_LATEST_MODELS,
    );
    setSelectedGlossaryModelOption(glossary.option);
    setCustomGlossaryModelIdInput(glossary.customInput);

    const translation = resolveModelSelection(
      defaultTranslationModel,
      FRONTIER_LATEST_MODELS,
    );
    setSelectedTranslationModelOption(translation.option);
    setCustomTranslationModelIdInput(translation.customInput);

    const cover = resolveModelSelection(defaultCoverModel, COVER_IMAGE_MODELS);
    setSelectedCoverModelOption(cover.option);
    setCustomCoverModelIdInput(cover.customInput);
  }, [
    customOpenRouterKey,
    defaultStoryModel,
    defaultGlossaryModel,
    defaultTranslationModel,
    defaultCoverModel,
    isOpen,
  ]);

  const hasApiKey = Boolean(apiKeyInput.trim());

  const handleStoryModelSelectChange = (val: string) => {
    if (isMuseModel(val) && !isAgeVerified) {
      setPendingStoryModelOption(val);
      setShowAgeVerificationModal(true);
      return;
    }
    setSelectedStoryModelOption(val);
  };

  const handleCoverModelSelectChange = (val: string) => {
    if (isMuseModel(val) && !isAgeVerified) {
      setPendingCoverModelOption(val);
      setShowAgeVerificationModal(true);
      return;
    }
    setSelectedCoverModelOption(val);
  };

  const handleAgeVerificationConfirm = () => {
    setIsAgeVerified(true);
    setShowAgeVerificationModal(false);
    if (pendingStoryModelOption) {
      setSelectedStoryModelOption(pendingStoryModelOption);
      setPendingStoryModelOption(null);
    }
    if (pendingCoverModelOption) {
      setSelectedCoverModelOption(pendingCoverModelOption);
      setPendingCoverModelOption(null);
    }
  };

  const handleAgeVerificationCancel = () => {
    setShowAgeVerificationModal(false);
    setPendingStoryModelOption(null);
    setPendingCoverModelOption(null);
  };

  const [pricingMap, setPricingMap] = useState<
    Map<string, OpenRouterModelInfo>
  >(new Map());

  useEffect(() => {
    fetchOpenRouterModels().then((map) => setPricingMap(map));
  }, []);

  const activeStoryModelId =
    selectedStoryModelOption === 'custom'
      ? customStoryModelIdInput.trim()
      : selectedStoryModelOption;

  const activeGlossaryModelId =
    selectedGlossaryModelOption === 'custom'
      ? customGlossaryModelIdInput.trim()
      : selectedGlossaryModelOption;

  const activeTranslationModelId =
    selectedTranslationModelOption === 'custom'
      ? customTranslationModelIdInput.trim()
      : selectedTranslationModelOption;

  const activeCoverModelId =
    selectedCoverModelOption === 'custom'
      ? customCoverModelIdInput.trim()
      : selectedCoverModelOption;

  const currentPricing = activeStoryModelId
    ? pricingMap.get(activeStoryModelId)
    : null;
  const baselineEst = currentPricing
    ? calculateBaselineStoryCost(
        10,
        currentPricing.promptPrice1M,
        currentPricing.completionPrice1M,
      )
    : null;

  if (!isOpen) return null;

  const testApiKey = async (testKey: string) => {
    if (!testKey.trim()) {
      setKeyTestResult({
        success: false,
        message: 'Please enter an API Key first.',
      });
      return;
    }
    setIsTestingKey(true);
    setKeyTestResult(null);

    try {
      const headers = buildApiHeaders(testKey.trim());

      const response = await fetch('/api/translate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          word: 'test',
          language: 'English',
          context: 'Testing key connection',
          model: '~deepseek/deepseek-flash-latest',
          userId: currentUser?.uid,
          userEmail: currentUser?.email,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.error ||
            'Server rejected key. Make sure it is a valid OpenRouter key.',
        );
      }

      await response.json();
      setKeyTestResult({
        success: true,
        message: `Connection successful! Your custom OpenRouter key is valid & fully functional.`,
      });
    } catch (err: any) {
      console.error(err);
      setKeyTestResult({
        success: false,
        message: err.message || 'Key verification failed.',
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/70 backdrop-blur-sm">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-lg bg-tj-bg-card rounded-lg border border-tj-border-main p-6 shadow-2xl relative space-y-6 overflow-y-auto max-h-[90vh] text-tj-text-main"
      >
        <div className="flex items-center justify-between border-b border-tj-border-main pb-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-tj-primary" />
            <h3 className="text-base font-bold text-tj-text-main">Settings</h3>
          </div>
          <button
            onClick={() => {
              onClose();
              setKeyTestResult(null);
            }}
            className="p-1 hover:bg-tj-bg-recessed rounded-full text-tj-text-muted hover:text-tj-text-main cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div className="bg-tj-bg-recessed p-4 rounded border border-tj-border-main text-xs text-tj-text-muted leading-normal space-y-3">
            <p>
              <strong>Easy eBooks</strong> lets free accounts read the shared
              library and convert existing library books into other languages
              and CEFR levels (up to 10 chapters per day). To create new custom
              stories from scratch or convert books without daily chapter
              limits, connect your own <strong>OpenRouter API Key</strong>{' '}
              below.
            </p>
            <p className="text-[11px] text-amber-600 dark:text-amber-450 font-medium leading-normal bg-amber-500/5 dark:bg-amber-500/10 p-2.5 rounded border border-amber-500/20">
              ⚠️ <strong>Security Disclosure:</strong> Your key is stored in your
              browser's local storage and is never saved, persisted, or logged
              on our servers. However, because local storage can be accessed by
              scripts, a malicious browser extension could potentially steal it.
              To minimize risk, we strongly recommend using a{' '}
              <strong>prepaid OpenRouter key</strong> with strict usage limits
              configured in your OpenRouter console.
            </p>
          </div>

          {/* Lookup Target Language */}
          <div className="space-y-2">
            <label className="block text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold">
              Translation Target Language
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-tj-text-muted pointer-events-none">
                <Globe className="w-4 h-4" />
              </span>
              <select
                value={translationTargetLanguage || ''}
                onChange={(e) => {
                  const newLang = e.target.value;
                  setTranslationTargetLanguage(newLang);
                  localStorage.setItem('translation_target_language', newLang);
                }}
                className="w-full pl-10 pr-10 py-3 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-semibold focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors cursor-pointer appearance-none rounded-none"
              >
                {translationTargetLanguage === null && (
                  <option value="" disabled>
                    Select language...
                  </option>
                )}
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.name}>
                    {lang.flag} {lang.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
            </div>
            <p className="text-[10px] text-tj-text-muted">
              Select the language you want looked up words translated into.
            </p>
          </div>

          {/* Notifications & Study Languages */}
          {currentUser && notificationPrefs && onUpdateNotificationPrefs && (
            <div
              id="settings-notifications-section"
              ref={notificationsSectionRef}
              className="space-y-4 pt-3 border-t border-tj-border-main"
            >
              <div className="flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-tj-primary" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold">
                  Notifications &amp; Study Languages
                </span>
              </div>

              {/* Studied Languages */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-tj-text-main">
                  Languages You&apos;re Studying
                </label>
                {notificationPrefs.studyLanguages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {notificationPrefs.studyLanguages.map((lang) => (
                      <span
                        key={lang}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                      >
                        <span>{lang}</span>
                        <button
                          type="button"
                          onClick={() => {
                            void onUpdateNotificationPrefs({
                              studyLanguages:
                                notificationPrefs.studyLanguages.filter(
                                  (l) => l !== lang,
                                ),
                            });
                          }}
                          className="hover:text-rose-500 cursor-pointer bg-transparent border-0 p-0 leading-none"
                          aria-label={`Remove ${lang}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="relative">
                  <select
                    value=""
                    onChange={(e) => {
                      const selected = e.target.value;
                      if (!selected) return;
                      if (
                        !notificationPrefs.studyLanguages.includes(selected)
                      ) {
                        void onUpdateNotificationPrefs({
                          studyLanguages: [
                            ...notificationPrefs.studyLanguages,
                            selected,
                          ],
                        });
                      }
                    }}
                    className="w-full px-3 py-2 bg-tj-bg-recessed/60 border border-tj-border-main rounded-lg text-tj-text-main text-xs font-semibold focus:border-tj-primary focus:outline-none cursor-pointer appearance-none"
                  >
                    <option value="">
                      + Add a language you are studying...
                    </option>
                    {(() => {
                      const librarySet = new Set(
                        availableLibraryLanguages.map((l) => l.toLowerCase()),
                      );
                      const sorted = [...SUPPORTED_LANGUAGES].sort((a, b) => {
                        const aInLib = librarySet.has(a.name.toLowerCase())
                          ? 0
                          : 1;
                        const bInLib = librarySet.has(b.name.toLowerCase())
                          ? 0
                          : 1;
                        if (aInLib !== bInLib) return aInLib - bInLib;
                        return a.name.localeCompare(b.name);
                      });
                      return sorted
                        .filter(
                          (lang) =>
                            !notificationPrefs.studyLanguages.includes(
                              lang.name,
                            ),
                        )
                        .map((lang) => (
                          <option key={lang.code} value={lang.name}>
                            {lang.flag} {lang.name}
                          </option>
                        ));
                    })()}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
                </div>
              </div>

              {/* Optional CEFR Level Filter */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-tj-text-muted">
                  CEFR Level Filter (optional — leave empty for all levels)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CEFR_LEVELS.map((lvl) => {
                    const active = (
                      notificationPrefs.studyLevels || []
                    ).includes(lvl.code);
                    return (
                      <button
                        key={lvl.code}
                        type="button"
                        onClick={() => {
                          const current = notificationPrefs.studyLevels || [];
                          const next = active
                            ? current.filter((c) => c !== lvl.code)
                            : [...current, lvl.code];
                          void onUpdateNotificationPrefs({ studyLevels: next });
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-tj-primary text-tj-bg-main border-tj-primary'
                            : 'bg-tj-bg-recessed/50 text-tj-text-muted border-tj-border-main hover:border-tj-text-muted'
                        }`}
                      >
                        {lvl.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* In-App Bell Toggle */}
              <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-tj-bg-recessed/50 border border-tj-border-main/60 cursor-pointer">
                <div>
                  <span className="text-xs font-semibold text-tj-text-main block">
                    In-App New Book Alerts
                  </span>
                  <span className="text-[10px] text-tj-text-muted">
                    Show unread badge on the header bell for matching new books.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={notificationPrefs.inAppNewBooksEnabled}
                  onChange={(e) => {
                    void onUpdateNotificationPrefs({
                      inAppNewBooksEnabled: e.target.checked,
                    });
                  }}
                  className="w-4 h-4 accent-tj-primary cursor-pointer"
                />
              </label>

              {/* Web Push Section */}
              <div className="p-3 rounded-lg bg-tj-bg-recessed/60 border border-tj-border-main space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-tj-text-main block">
                      Push Notifications (This Device)
                    </span>
                    <span className="text-[10px] text-tj-text-muted">
                      Receive streak reminders &amp; new book alerts even when
                      closed.
                    </span>
                  </div>
                  {isSubscribedOnThisDevice && notificationPrefs.pushEnabled ? (
                    <button
                      type="button"
                      disabled={isPushBusy}
                      onClick={() => {
                        if (onDisablePush) void onDisablePush();
                      }}
                      className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isPushBusy ? 'Updating...' : 'Disable Push'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        isPushBusy ||
                        !pushSupported ||
                        !vapidAvailable ||
                        pushPermission === 'denied' ||
                        isIosSafariWithoutPwa
                      }
                      onClick={() => {
                        if (onEnablePush) void onEnablePush();
                      }}
                      className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-tj-primary hover:bg-tj-primary-hover text-tj-bg-main cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isPushBusy ? 'Enabling...' : 'Enable Push'}
                    </button>
                  )}
                </div>

                {isIosSafariWithoutPwa && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 p-2 rounded">
                    On iOS, tap <strong>Share → Add to Home Screen</strong> to
                    install the app first, then enable push notifications.
                  </p>
                )}

                {!isIosSafariWithoutPwa && !pushSupported && (
                  <p className="text-[11px] text-tj-text-muted">
                    Push notifications are not supported in this browser.
                  </p>
                )}

                {pushSupported && !vapidAvailable && (
                  <p className="text-[11px] text-tj-text-muted">
                    Push notifications are not configured on this server yet.
                  </p>
                )}

                {pushPermission === 'denied' && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    Notifications are blocked for this site. Re-enable them in
                    your browser&apos;s site settings.
                  </p>
                )}

                {pushError && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    {pushError}
                  </p>
                )}

                {isSubscribedOnThisDevice && notificationPrefs.pushEnabled && (
                  <div className="space-y-2.5 pt-2 border-t border-tj-border-main/60">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-medium text-tj-text-main">
                        Daily Streak Reminder
                      </span>
                      <input
                        type="checkbox"
                        checked={notificationPrefs.streakReminderEnabled}
                        onChange={(e) => {
                          void onUpdateNotificationPrefs({
                            streakReminderEnabled: e.target.checked,
                          });
                        }}
                        className="w-4 h-4 accent-tj-primary cursor-pointer"
                      />
                    </label>

                    {notificationPrefs.streakReminderEnabled && (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-tj-text-muted text-[11px]">
                          Reminder time ({notificationPrefs.timezone || 'UTC'})
                        </span>
                        <select
                          value={notificationPrefs.reminderHour}
                          onChange={(e) => {
                            void onUpdateNotificationPrefs({
                              reminderHour: Number.parseInt(e.target.value, 10),
                            });
                          }}
                          className="px-2 py-1 rounded bg-tj-bg-card border border-tj-border-main text-xs font-semibold text-tj-text-main cursor-pointer"
                        >
                          {Array.from({ length: 24 }, (_, hour) => {
                            const label =
                              hour === 0
                                ? '12:00 AM'
                                : hour < 12
                                  ? `${hour}:00 AM`
                                  : hour === 12
                                    ? '12:00 PM'
                                    : `${hour - 12}:00 PM`;
                            return (
                              <option key={hour} value={hour}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs font-medium text-tj-text-main">
                        New Books Push Alerts
                      </span>
                      <input
                        type="checkbox"
                        checked={notificationPrefs.newBooksPushEnabled}
                        onChange={(e) => {
                          void onUpdateNotificationPrefs({
                            newBooksPushEnabled: e.target.checked,
                          });
                        }}
                        className="w-4 h-4 accent-tj-primary cursor-pointer"
                      />
                    </label>

                    {onSendTestPush && (
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={isSendingTestPush}
                          onClick={async () => {
                            setIsSendingTestPush(true);
                            setTestPushResult(null);
                            const res = await onSendTestPush();
                            setTestPushResult(res);
                            setIsSendingTestPush(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-tj-bg-card hover:bg-tj-primary-light border border-tj-border-main text-[11px] font-semibold text-tj-text-main cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3 h-3 text-tj-primary" />
                          <span>
                            {isSendingTestPush
                              ? 'Sending...'
                              : 'Send Test Push'}
                          </span>
                        </button>
                        {testPushResult && (
                          <span
                            className={`text-[10px] font-medium ${
                              testPushResult.success
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {testPushResult.message}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* OpenRouter Key */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold">
                My Custom OpenRouter API Key
              </label>
              <button
                type="button"
                onClick={() => testApiKey(apiKeyInput)}
                disabled={isTestingKey}
                className="text-[10px] font-bold text-tj-primary hover:underline cursor-pointer disabled:opacity-50"
              >
                Test Key
              </button>
            </div>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-tj-text-muted">
                <Key className="w-4 h-4" />
              </span>
              <input
                type="password"
                placeholder={
                  customOpenRouterKey
                    ? '••••••••••••••••••••••••••••'
                    : 'Paste your OpenRouter API Key directly (sk-or-...)'
                }
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                id="custom-openrouter-key-input"
                className="w-full pl-10 pr-4 py-3 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-mono placeholder:font-sans focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors rounded-none"
              />
            </div>
            <p className="text-[10px] text-tj-text-muted flex items-center gap-1">
              💡 Need to generate more stories?{' '}
              <a
                href="https://openrouter.ai/keys"
                target="_blank"
                rel="noreferrer"
                className="text-tj-primary hover:underline inline-flex items-center gap-0.5 font-semibold"
              >
                Purchase an API key at openrouter.ai/keys{' '}
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </p>
          </div>

          {/* Connection Test Outcome */}
          {keyTestResult && (
            <div
              className={`p-3 rounded text-xs border ${
                keyTestResult.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300 border-emerald-100 dark:border-emerald-900/30'
                  : 'bg-rose-50 dark:bg-rose-955/20 text-rose-850 dark:text-rose-300 border-rose-100 dark:border-rose-955/30'
              }`}
            >
              <p className="font-semibold leading-tight">
                {keyTestResult.success
                  ? 'Validated Successfully'
                  : 'Verification Denied'}
              </p>
              <p className="text-[10px] mt-1 opacity-90 leading-normal">
                {keyTestResult.message}
              </p>
            </div>
          )}

          {/* BYOK Model Selection Settings */}
          <div className="space-y-4 pt-3 border-t border-tj-border-main">
            <div className="flex items-center justify-between flex-wrap gap-1">
              <label className="block text-[10px] font-mono uppercase tracking-wider text-tj-text-muted font-bold flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-tj-primary" />
                BYOK AI Model Configurations
              </label>
              <span className="text-[10px] text-tj-text-muted">
                Rates verified: {MODEL_PRICES_LAST_UPDATED}
              </span>
            </div>

            {!hasApiKey && !currentUser?.isAdmin ? (
              <div className="p-3 bg-tj-bg-recessed border border-tj-border-main rounded-lg text-xs text-tj-text-muted flex items-center gap-2">
                <Lock className="w-4 h-4 text-tj-primary shrink-0" />
                <span>
                  Connect a custom OpenRouter API Key above to configure custom
                  models for story generation, glossaries, covers, and word
                  lookups.
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 1. Default Story Generation Model */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-semibold text-tj-text-main">
                      Story Generation Model
                    </label>
                    {currentPricing && (
                      <span className="text-[9px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded">
                        ${currentPricing.promptPrice1M.toFixed(2)} in / $
                        {currentPricing.completionPrice1M.toFixed(2)} out (1M)
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <select
                      value={selectedStoryModelOption}
                      onChange={(e) =>
                        handleStoryModelSelectChange(e.target.value)
                      }
                      className="w-full pl-3 pr-10 py-2.5 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-semibold focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors cursor-pointer appearance-none rounded-none"
                    >
                      {[...FRONTIER_LATEST_MODELS]
                        .sort((a, b) =>
                          a.name.localeCompare(b.name, undefined, {
                            sensitivity: 'base',
                          }),
                        )
                        .map((m) => {
                          const priceLabel = formatModelPriceIndicator(
                            m.inputCost1M,
                            m.outputCost1M,
                          );
                          const ageBadge = isMuseModel(m.id) ? ' [18+]' : '';
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name}
                              {ageBadge} {priceLabel}
                            </option>
                          );
                        })}
                      <option value="custom">
                        ⚙️ Enter Custom OpenRouter Model ID...
                      </option>
                    </select>
                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
                  </div>
                  {selectedStoryModelOption === 'custom' && (
                    <div className="space-y-1 pt-1">
                      <input
                        type="text"
                        placeholder="e.g. meta-llama/llama-3.3-70b-instruct"
                        value={customStoryModelIdInput}
                        onChange={(e) =>
                          setCustomStoryModelIdInput(e.target.value)
                        }
                        className="w-full px-3 py-2 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-mono focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors rounded-none"
                      />
                      <p className="text-[10px] text-tj-text-muted">
                        Specify any valid OpenRouter model ID slug.
                      </p>
                    </div>
                  )}
                </div>

                {/* 2. Glossary Generation Model */}
                <div className="space-y-1.5 pt-1 border-t border-tj-border-main/50">
                  <label className="block text-[11px] font-semibold text-tj-text-main">
                    Glossary Generation Model
                  </label>
                  <div className="relative">
                    <select
                      value={selectedGlossaryModelOption}
                      onChange={(e) =>
                        setSelectedGlossaryModelOption(e.target.value)
                      }
                      className="w-full pl-3 pr-10 py-2.5 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-semibold focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors cursor-pointer appearance-none rounded-none"
                    >
                      {[...FRONTIER_LATEST_MODELS]
                        .sort((a, b) =>
                          a.name.localeCompare(b.name, undefined, {
                            sensitivity: 'base',
                          }),
                        )
                        .map((m) => {
                          const priceLabel = formatModelPriceIndicator(
                            m.inputCost1M,
                            m.outputCost1M,
                          );
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name} {priceLabel}
                            </option>
                          );
                        })}
                      <option value="custom">
                        ⚙️ Enter Custom OpenRouter Model ID...
                      </option>
                    </select>
                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
                  </div>
                  {selectedGlossaryModelOption === 'custom' && (
                    <div className="space-y-1 pt-1">
                      <input
                        type="text"
                        placeholder="e.g. ~deepseek/deepseek-flash-latest"
                        value={customGlossaryModelIdInput}
                        onChange={(e) =>
                          setCustomGlossaryModelIdInput(e.target.value)
                        }
                        className="w-full px-3 py-2 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-mono focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors rounded-none"
                      />
                      <p className="text-[10px] text-tj-text-muted">
                        Specify any valid OpenRouter model ID slug.
                      </p>
                    </div>
                  )}
                </div>

                {/* 3. Word Translation Model */}
                <div className="space-y-1.5 pt-1 border-t border-tj-border-main/50">
                  <label className="block text-[11px] font-semibold text-tj-text-main">
                    Word Translation Model
                  </label>
                  <div className="relative">
                    <select
                      value={selectedTranslationModelOption}
                      onChange={(e) =>
                        setSelectedTranslationModelOption(e.target.value)
                      }
                      className="w-full pl-3 pr-10 py-2.5 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-semibold focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors cursor-pointer appearance-none rounded-none"
                    >
                      {[...FRONTIER_LATEST_MODELS]
                        .sort((a, b) =>
                          a.name.localeCompare(b.name, undefined, {
                            sensitivity: 'base',
                          }),
                        )
                        .map((m) => {
                          const priceLabel = formatModelPriceIndicator(
                            m.inputCost1M,
                            m.outputCost1M,
                          );
                          return (
                            <option key={m.id} value={m.id}>
                              {m.name} {priceLabel}
                            </option>
                          );
                        })}
                      <option value="custom">
                        ⚙️ Enter Custom OpenRouter Model ID...
                      </option>
                    </select>
                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
                  </div>
                  {selectedTranslationModelOption === 'custom' && (
                    <div className="space-y-1 pt-1">
                      <input
                        type="text"
                        placeholder="e.g. ~deepseek/deepseek-flash-latest"
                        value={customTranslationModelIdInput}
                        onChange={(e) =>
                          setCustomTranslationModelIdInput(e.target.value)
                        }
                        className="w-full px-3 py-2 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-mono focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors rounded-none"
                      />
                      <p className="text-[10px] text-tj-text-muted">
                        Specify any valid OpenRouter model ID slug.
                      </p>
                    </div>
                  )}
                </div>

                {/* 4. Cover Image Generation Model */}
                <div className="space-y-1.5 pt-1 border-t border-tj-border-main/50">
                  <div className="flex items-center justify-between">
                    <label className="block text-[11px] font-semibold text-tj-text-main">
                      Cover Image Generation Model
                    </label>
                  </div>
                  <div className="relative">
                    <select
                      value={selectedCoverModelOption}
                      onChange={(e) =>
                        handleCoverModelSelectChange(e.target.value)
                      }
                      className="w-full pl-3 pr-10 py-2.5 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-semibold focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors cursor-pointer appearance-none rounded-none"
                    >
                      {COVER_IMAGE_MODELS.map((m) => {
                        const priceLabel = formatCoverModelPriceIndicator(m);
                        const ageBadge = isMuseModel(m.id) ? ' [18+]' : '';
                        return (
                          <option key={m.id} value={m.id}>
                            {m.name}
                            {ageBadge} {priceLabel}
                          </option>
                        );
                      })}
                      <option value="custom">
                        ⚙️ Enter Custom OpenRouter Model ID...
                      </option>
                    </select>
                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-tj-text-muted pointer-events-none" />
                  </div>
                  {selectedCoverModelOption === 'custom' && (
                    <div className="space-y-1 pt-1">
                      <input
                        type="text"
                        placeholder="e.g. meta/muse-image-2"
                        value={customCoverModelIdInput}
                        onChange={(e) =>
                          setCustomCoverModelIdInput(e.target.value)
                        }
                        className="w-full px-3 py-2 bg-transparent border-t-0 border-l-0 border-r-0 border-b border-tj-border-main hover:border-b-tj-text-muted text-tj-text-main text-xs font-mono focus:border-b-tj-primary focus:ring-0 focus:outline-none transition-colors rounded-none"
                      />
                      <p className="text-[10px] text-tj-text-muted">
                        Specify any valid OpenRouter image model ID slug.
                      </p>
                    </div>
                  )}
                </div>

                {/* JSON Support & Credit Loss Warning */}
                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-700 dark:text-amber-300 text-[11px] space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>JSON Format & Credit Loss Liability Notice</span>
                  </div>
                  <p className="opacity-90 leading-normal text-[10px]">
                    Easy eBooks uses structured JSON prompts for story creation,
                    chapter outlines, and vocabulary glossaries. Custom or
                    user-selected models must reliably adhere to JSON output
                    formatting. Easy eBooks is not responsible for OpenRouter
                    API credit consumption or financial loss incurred from
                    malformed, unparseable, or rejected model responses.
                  </p>
                </div>

                {/* Baseline Cost Reference */}
                {baselineEst && (
                  <div className="p-3 bg-tj-bg-recessed rounded-lg border border-tj-border-main text-[11px] space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-tj-text-main">
                      <Info className="w-3.5 h-3.5 text-tj-primary shrink-0" />
                      <span>Estimated Story Generation Cost</span>
                    </div>
                    <p className="text-[10px] text-tj-text-muted leading-normal">
                      A standard 10-chapter story (~25,000 total tokens) using{' '}
                      <strong>{activeStoryModelId}</strong> will cost
                      approximately{' '}
                      <strong className="text-tj-text-main">
                        $
                        {baselineEst.totalEstimatedCost < 0.01
                          ? '<$0.01'
                          : baselineEst.totalEstimatedCost.toFixed(3)}{' '}
                        USD
                      </strong>{' '}
                      directly on your OpenRouter account (~$
                      {(baselineEst.totalEstimatedCost / 10).toFixed(4)}
                      /chapter).
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between gap-3 pt-2">
            <div className="text-xs text-tj-text-muted">
              {isTestingKey && (
                <div className="flex items-center gap-1.5">
                  <div className="w-3.5 h-3.5 border-2 border-tj-primary/20 border-t-tj-primary rounded-full animate-spin shrink-0"></div>
                  <span>Verifying...</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {hasApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setApiKeyInput('');
                    handleSaveCustomOpenRouterKey('');
                    setKeyTestResult({
                      success: true,
                      message:
                        'Custom API key removed. Restoring default authorization rules.',
                    });
                  }}
                  className="px-3.5 py-2 text-xs text-tj-error hover:text-tj-error/80 bg-tj-error-light/10 hover:bg-tj-error-light/25 rounded border border-tj-error-light/35 transition-colors font-bold cursor-pointer"
                >
                  Remove Key
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleSaveCustomOpenRouterKey(apiKeyInput.trim());
                  if (activeStoryModelId) {
                    setDefaultStoryModel(activeStoryModelId);
                  }
                  if (activeGlossaryModelId) {
                    setDefaultGlossaryModel(activeGlossaryModelId);
                  }
                  if (activeTranslationModelId) {
                    setDefaultTranslationModel(activeTranslationModelId);
                  }
                  if (activeCoverModelId) {
                    setDefaultCoverModel(activeCoverModelId);
                  }
                  onClose();
                }}
                className="px-5 py-2.5 text-xs text-tj-bg-main bg-tj-primary hover:bg-tj-primary-hover font-bold rounded cursor-pointer transition-all shadow-none"
              >
                Save & Close
              </button>
            </div>
          </div>

          {/* Legal & Support Links */}
          <div className="pt-3 mt-2 border-t border-tj-border-main flex flex-wrap items-center justify-between text-xs text-tj-text-muted gap-2">
            <span>CEFR Graded Short Story Builder</span>
            <div className="flex items-center gap-3 font-medium text-xs">
              <button
                type="button"
                onClick={() => {
                  if (typeof localStorage !== 'undefined') {
                    localStorage.removeItem('cefr_hide_instruction_box');
                    window.location.reload();
                  }
                }}
                className="hover:text-tj-primary transition-colors cursor-pointer"
                title="Reset hidden onboarding instruction banner"
              >
                Reset Guide Banner
              </button>
              <span className="text-tj-border-main">•</span>
              <a
                href="/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-tj-primary transition-colors"
              >
                Privacy
              </a>
              <span className="text-tj-border-main">•</span>
              <a
                href="/terms.html"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-tj-primary transition-colors"
              >
                Terms
              </a>
              <span className="text-tj-border-main">•</span>
              <a
                href="mailto:admin@teacherjake.com"
                className="hover:text-tj-primary transition-colors"
              >
                Support
              </a>
            </div>
          </div>
        </div>
      </motion.div>

      <AgeVerificationModal
        isOpen={showAgeVerificationModal}
        modelName={
          pendingCoverModelOption
            ? COVER_IMAGE_MODELS.find((m) => m.id === pendingCoverModelOption)
                ?.name || pendingCoverModelOption
            : FRONTIER_LATEST_MODELS.find(
                (m) => m.id === pendingStoryModelOption,
              )?.name ||
              pendingStoryModelOption ||
              'Meta Muse'
        }
        onConfirm={handleAgeVerificationConfirm}
        onCancel={handleAgeVerificationCancel}
      />
    </div>
  );
}
