"use client";

import { useTransition } from "react";
import { Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { LANGS, LANG_NAMES, type Lang } from "@/lib/i18n/langs";
import { useLang, useT } from "@/lib/i18n/client";
import { rememberLang } from "@/lib/i18n/store";

/** EN / RU / AZ, the chosen one lit. A tap writes the `padel_lang` cookie and `localStorage.padel_lang` (the court
 *  website under /court reads and writes the same two, so one choice covers both) and refreshes the page: the root
 *  layout reads the cookie again on the server and the whole page comes back in the new language, the video
 *  players and the page's state untouched. Sized like the header's other buttons (40 px, 44 px on a tablet through
 *  `.app-header button`, app/globals.css), a little narrower on a phone where the menu needs the room. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const lang = useLang();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (next: Lang) => {
    if (next === lang) return;
    rememberLang(next);
    start(() => router.refresh());
  };
  return (
    <>
      {/* a phone or an upright tablet: one small button with the language's letters, the system's own picker behind it (the three buttons took
          100 px of a 390 px header and left the menu one and a half tabs) */}
      {/* (a wrapper hides it from a landscape tablet up: `.btn`'s own display would win over `lg:hidden` on the label; a tablet held upright
          is 744-834 px wide and the three buttons left its menu four tabs of eight) */}
      <span className="lg:hidden shrink-0">
        <label
          className={`btn btn-ghost relative !min-h-10 !min-w-11 !gap-1 !px-2 text-[0.7rem] font-semibold ${className}`}
          aria-busy={pending}
        >
          <Globe className="h-4 w-4" aria-hidden />
          <span aria-hidden>{LANG_NAMES[lang].short}</span>
          <select
            aria-label={t("lang.label")}
            value={lang}
            onChange={(e) => choose(e.target.value as Lang)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {LANGS.map((l) => (
              <option key={l} value={l} lang={l}>
                {LANG_NAMES[l].name}
              </option>
            ))}
          </select>
        </label>
      </span>
      <div role="group" aria-label={t("lang.label")} aria-busy={pending} className={`hidden lg:flex items-center gap-0.5 shrink-0 ${className}`}>
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            lang={l}
            className="seg !min-h-10 !min-w-9 !px-1.5 text-xs font-semibold"
            aria-pressed={l === lang}
            title={LANG_NAMES[l].name}
            onClick={() => choose(l)}
          >
            {LANG_NAMES[l].short}
          </button>
        ))}
      </div>
    </>
  );
}
