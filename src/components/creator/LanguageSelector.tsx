import { Globe, Search, X } from 'lucide-react';
import { useState } from 'react';
import type { SUPPORTED_LANGUAGES } from '../../types';

interface LanguageSelectorProps {
  selectedLanguage: string;
  onLanguageChange: (langCode: string) => void;
  sortedLanguages: typeof SUPPORTED_LANGUAGES;
  isCollapsed?: boolean;
  onToggleCollapsed?: (collapsed: boolean) => void;
  label?: string;
  showCollapseToggle?: boolean;
}

export default function LanguageSelector({
  selectedLanguage,
  onLanguageChange,
  sortedLanguages,
  isCollapsed = false,
  onToggleCollapsed,
  label = 'Target Language',
  showCollapseToggle = true,
}: LanguageSelectorProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const isExpanded = !showCollapseToggle || !isCollapsed;
  const showSearch = isExpanded && sortedLanguages.length > 12;
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const displayedLanguages = showCollapseToggle
    ? isCollapsed
      ? sortedLanguages.filter(
          (lang) =>
            ['en', 'fr', 'es', 'th'].includes(lang.code) ||
            lang.code === selectedLanguage,
        )
      : sortedLanguages.filter((lang) => {
          if (!trimmedQuery) return true;
          return (
            lang.name.toLowerCase().includes(trimmedQuery) ||
            lang.nativeName.toLowerCase().includes(trimmedQuery) ||
            lang.code.toLowerCase().includes(trimmedQuery)
          );
        })
    : sortedLanguages.filter((lang) => {
        if (!trimmedQuery) return true;
        return (
          lang.name.toLowerCase().includes(trimmedQuery) ||
          lang.nativeName.toLowerCase().includes(trimmedQuery) ||
          lang.code.toLowerCase().includes(trimmedQuery)
        );
      });

  return (
    <div>
      <span className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
        <Globe className="w-4 h-4 text-tj-primary" />
        {label}
      </span>
      {showSearch && (
        <div className="relative mb-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search languages..."
            className="w-full pl-8 pr-8 py-2 rounded-xl border border-tj-border-main bg-tj-bg-card text-tj-text-main text-xs focus:border-tj-primary focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-tj-text-main cursor-pointer"
              aria-label="Clear language search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
      <div
        className={`grid grid-cols-2 sm:grid-cols-4 gap-2 ${
          isExpanded && sortedLanguages.length > 12
            ? 'max-h-64 overflow-y-auto pr-1'
            : ''
        }`}
      >
        {displayedLanguages.map((lang) => (
          <button
            key={lang.code}
            type="button"
            onClick={() => onLanguageChange(lang.code)}
            className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
              selectedLanguage === lang.code
                ? 'border-tj-primary bg-tj-primary-light dark:bg-tj-primary-light/10 text-tj-primary dark:text-tj-primary-hover ring-2 ring-tj-primary/20'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-transparent text-slate-700 dark:text-slate-300'
            }`}
          >
            <span className="text-2xl mb-1">{lang.flag}</span>
            <span className="text-xs font-semibold">{lang.name}</span>
            {lang.nativeName && (
              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                {lang.nativeName}
              </span>
            )}
          </button>
        ))}

        {showSearch && displayedLanguages.length === 0 && (
          <div className="col-span-full py-4 text-center text-xs text-slate-400">
            No languages match &ldquo;{searchQuery}&rdquo;.
          </div>
        )}
      </div>

      {showCollapseToggle &&
        onToggleCollapsed &&
        (isCollapsed ? (
          <button
            type="button"
            onClick={() => onToggleCollapsed(false)}
            className="w-full py-2.5 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-750 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-tj-primary hover:border-tj-primary/50 transition-all cursor-pointer text-center bg-transparent mt-2"
          >
            Show More Languages
          </button>
        ) : (
          <div className="space-y-3 mt-2">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onToggleCollapsed(true);
              }}
              className="w-full py-2.5 px-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-750 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-tj-primary hover:border-tj-primary/50 transition-all cursor-pointer text-center bg-transparent"
            >
              Show Less
            </button>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center font-medium leading-normal">
              Don't see your language? Email me at{' '}
              <a
                href="mailto:admin@teacherjake.com"
                className="text-tj-primary hover:underline font-semibold"
              >
                admin@teacherjake.com
              </a>{' '}
              to request support!
            </p>
          </div>
        ))}
    </div>
  );
}
