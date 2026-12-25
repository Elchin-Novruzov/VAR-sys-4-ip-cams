import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { CourtArt } from "@/components/brand";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/logo";
import { clubMode, signInUrl } from "@/lib/club-mode";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("again.title") };
}

/** Club mode: the ticket the court website gave was old, already used or not real (app/court-login/route.ts). One
 *  button, back through the court website, which gives a new one. */
export default async function SignInAgainPage({ searchParams }: { searchParams: Promise<{ to?: string | string[] }> }) {
  if (!clubMode()) notFound();
  const { to } = await searchParams;
  const t = await getT();
  return (
    <main className="stage relative min-h-dvh grid place-items-center px-6 py-10 text-center" style={{ overflowX: "clip" }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.08]">
        <CourtArt rally={false} className="w-[140%] sm:w-full max-w-[1100px] shrink-0" />
      </div>
      <div className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-10">
        <LangSwitch />
      </div>
      <div className="relative z-10 space-y-7 rise max-w-xl">
        <Logo height={40} className="mx-auto" />
        <div className="space-y-2">
          <h1 className="display text-[clamp(2.5rem,8vw,4rem)] leading-none">{t("again.title")}</h1>
          <p className="muted text-lg">{t("again.text")}</p>
        </div>
        {/* (a plain link: the court website is another server behind the same address) */}
        <a href={signInUrl(typeof to === "string" ? to : null)} className="btn btn-accent group text-base !min-h-14 !px-7">
          {t("again.button")}
          <ArrowRight className="icon transition-transform group-hover:translate-x-1" aria-hidden />
        </a>
      </div>
    </main>
  );
}
