import React, { createContext, useContext, useEffect, useState } from 'react';
import en, { type Strings } from './locales/en';
import es from './locales/es';
import fr from './locales/fr';
import ja from './locales/ja';
import ru from './locales/ru';

export const LOCALES: Record<string, Strings> = { en, es, fr, ja, ru };
// Each language is named in itself so people can find their own.
export const LANGUAGES: [string, string][] = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['ja', '日本語'], ['ru', 'Русский']];
const LANG_KEY = 'merchantgo.mobile.lang';

export function currentLang(): string {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_KEY) : null;
  if (saved && LOCALES[saved]) return saved;
  const browser = ((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2);
  return LOCALES[browser] ? browser : 'en';
}

/** The strings for code outside React, such as errors thrown by the offline register. */
export function strings(): Strings {
  return LOCALES[currentLang()];
}

/** Fills {name} placeholders: format('{count} orders', { count: 3 }). */
export function format(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
}

interface I18nValue { t: Strings; lang: string; setLang: (lang: string) => void }
const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState(currentLang);
  const setLang = (next: string) => { localStorage.setItem(LANG_KEY, next); setLangState(next); };
  // Screen readers pick their voice from the page language.
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return <I18nContext.Provider value={{ t: LOCALES[lang], lang, setLang }}>{children}</I18nContext.Provider>;
}

// Without a provider (tests, server rendering) the saved or browser language is used and cannot change.
export const useI18n = (): I18nValue => useContext(I18nContext) || { t: strings(), lang: currentLang(), setLang: () => {} };

export function LanguageSelect({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const { t, lang, setLang } = useI18n();
  return (
    <select aria-label={t.start.language} value={lang} onChange={event => setLang(event.target.value)} className={className} style={style}>
      {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select>
  );
}
