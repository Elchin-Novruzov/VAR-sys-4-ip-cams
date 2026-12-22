"use client";

import type { CSSProperties } from "react";
import { ErrorView, type PageError } from "@/components/error-view";
import { DEFAULT_LANG, LANG_COOKIE, isLang, type Lang } from "@/lib/i18n/langs";
import { makeT } from "@/lib/i18n/translate";
import "./globals.css";

/** The root layout itself failed: this page brings its own <html>. It has no language from the server and no
 *  downloaded fonts, so it reads the cookie and uses the system's faces. */
function cookieLang(): Lang {
  if (typeof document === "undefined") return DEFAULT_LANG;
  const v = document.cookie.match(new RegExp(`(?:^|;\\s*)${LANG_COOKIE}=([^;]+)`))?.[1];
  return isLang(v) ? v : DEFAULT_LANG;
}

const SYSTEM_FONTS = { "--font-bebas": "Impact", "--font-inter": "system-ui", "--font-fira": "'Arial Narrow'" } as CSSProperties;

export default function GlobalError({ error, unstable_retry }: { error: PageError; unstable_retry: () => void }) {
  const lang = cookieLang();
  const t = makeT(lang);
  return (
    <html lang={lang} style={SYSTEM_FONTS}>
      <body className="min-h-dvh">
        <title>{t("er.title")}</title>
        <ErrorView error={error} retry={unstable_retry} t={t} className="min-h-dvh" />
      </body>
    </html>
  );
}
