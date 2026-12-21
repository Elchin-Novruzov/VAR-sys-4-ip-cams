"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_LANG, type Lang } from "./langs";
import { hasLangCookie, rememberLang, storedLang } from "./store";
import { makeT, type TFn } from "./translate";

const LangContext = createContext<Lang>(DEFAULT_LANG);

/** The root layout reads the language on the server and gives it here, so every client component starts in the
 *  right language (no flash, nothing differs between the server's HTML and the first client render). */
export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <LangContext.Provider value={lang}>
      <LangSync lang={lang} />
      {children}
    </LangContext.Provider>
  );
}

/** A browser that chose its language on the court website before that site wrote the cookie has it in
 *  localStorage only: with no cookie yet, adopt that choice once (cookie, then a refresh). */
function LangSync({ lang }: { lang: Lang }) {
  const router = useRouter();
  useEffect(() => {
    if (hasLangCookie()) return;
    const stored = storedLang();
    if (stored && stored !== lang) {
      rememberLang(stored);
      router.refresh();
    }
  }, [lang, router]);
  return null;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

/** `const t = useT()` in a client component: `t("key", vars)`, in the visitor's language. */
export function useT(): TFn {
  const lang = useLang();
  return useMemo(() => makeT(lang), [lang]);
}
