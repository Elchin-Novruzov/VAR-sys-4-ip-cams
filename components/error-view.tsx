"use client";

import { useEffect } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { LogoPicture } from "@/components/brand";
import { useClubLook } from "@/components/club-look";
import type { TFn } from "@/lib/i18n/translate";

/** Next's error boundaries give the digest to quote when the server log is read. */
export type PageError = Error & { digest?: string };

/** The 404's look for a page that failed to load: what happened, try again, back to the courts. */
export function ErrorView({ error, retry, t, className }: { error: PageError; retry: () => void; t: TFn; className: string }) {
  const club = useClubLook();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className={`stage grid place-items-center px-6 py-10 text-center ${className}`}>
      <div className="space-y-6 rise">
        {club ? (
          <LogoPicture name={club.name} logo={club.logo} height={36} className="mx-auto" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- only its address is known here, not its size
          <img src="/club/logo.png" alt="" height={36} className="mx-auto h-9 w-auto" />
        )}
        <div className="space-y-2">
          <h1 className="display text-4xl">{t("er.title")}</h1>
          <p className="muted">{t("er.text")}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-accent" onClick={retry}>
            <RotateCcw className="icon" aria-hidden />
            {t("er.retry")}
          </button>
          {/* a plain link on purpose: after a crash the next page is loaded afresh, not into the broken one */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/courts" className="btn btn-ghost">
            <ArrowLeft className="icon" aria-hidden />
            {t("nf.back")}
          </a>
        </div>
        {error.digest && <p className="text-xs muted tabular-nums">{error.digest}</p>}
      </div>
    </div>
  );
}
