import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { LANG_KEY, queryRequestsLang, readInitialLang, readQueryLang, type Lang } from './lang';
import { en, es, type Messages } from './messages';

interface LocaleValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  m: Messages;
}

const LocaleContext = createContext<LocaleValue>({ lang: 'en', setLang: () => {}, m: en });

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readInitialLang);

  const setLang = (next: Lang) => {
    setLangState(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* private mode */ }
  };

  useEffect(() => {
    const m = lang === 'es' ? es : en;
    document.documentElement.lang = lang === 'es' ? 'es' : 'en';
    document.title = m.docTitle;
    if (queryRequestsLang(readQueryLang())) {
      try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode */ }
    }
  }, [lang]);

  return (
    <LocaleContext.Provider value={{ lang, setLang, m: lang === 'es' ? es : en }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useI18n() {
  return useContext(LocaleContext);
}
