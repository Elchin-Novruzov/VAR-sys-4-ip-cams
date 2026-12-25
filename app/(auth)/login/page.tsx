import type { Metadata } from "next";
import { signIn } from "@/auth";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { PasswordField } from "@/components/password-field";
import { CourtArt } from "@/components/brand";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n/server";
import { ownClub } from "@/lib/own-club";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("login.title") };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl, error } = await searchParams;
  const t = await getT();

  async function login(formData: FormData) {
    "use server";
    const target = (formData.get("callbackUrl") as string) || "/courts";
    try {
      await signIn("credentials", {
        email: formData.get("email"),
        password: formData.get("password"),
        // "on" when the box is ticked; auth.ts turns this into a 30-day token
        remember: formData.get("remember") === "on" ? "true" : "false",
        redirectTo: target,
      });
    } catch (e) {
      if (e instanceof AuthError) {
        // too many wrong tries (auth.ts Throttled): say to wait, not "wrong password"
        const wait = (e as AuthError & { code?: string }).code === "throttled";
        redirect(`/login?error=${wait ? "wait" : "1"}&callbackUrl=${encodeURIComponent(target)}`);
      }
      throw e;
    }
  }

  return (
    <main className="stage relative min-h-dvh flex flex-col" style={{ overflowX: "clip" }}>
      {/* the club's court, drawn flat and faint behind the page */}
      <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.08]">
        <CourtArt rally={false} className="w-[140%] sm:w-full max-w-[1100px] shrink-0" />
      </div>

      <div className="relative z-10 flex-1 w-full max-w-6xl mx-auto grid lg:grid-cols-[1.15fr_1fr] items-center gap-6 lg:gap-12 short:grid-cols-2 short:items-start px-5 sm:px-10 pt-[max(2rem,env(safe-area-inset-top))] pb-8">
        <section className="space-y-5 text-center lg:text-left short:text-left short:space-y-3">
          <div className="eyebrow rise">
            <span className="hidden sm:inline">{`${ownClub().name} · `}</span>{t("login.eyebrow")}
          </div>
          <h1 className="display text-[clamp(2.75rem,8vw,4rem)] short:!text-[3rem]">
            <span className="block rise" style={{ ["--d" as string]: "80ms" }}>
              {t("login.h1a")}
            </span>
            <span className="block rise text-[var(--accent)]" style={{ ["--d" as string]: "180ms" }}>
              {t("login.h1b")}
            </span>
          </h1>
          <p className="hidden sm:block short:!hidden rise muted text-lg max-w-xl mx-auto lg:mx-0" style={{ ["--d" as string]: "280ms" }}>
            {t("login.lead")}
          </p>
        </section>

        <form
          action={login}
          className="card rise w-full max-w-md mx-auto p-6 sm:p-8 space-y-5 short:!p-5 short:!space-y-3"
          style={{ ["--d" as string]: "200ms" }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <Logo height={44} />
              {/* the language of this site and of the court pages (one cookie): chosen before signing in */}
              <LangSwitch />
            </div>
            <div>
              <h2 className="display text-4xl">{t("login.title")}</h2>
              <p className="text-sm muted">{t("login.sub")}</p>
            </div>
          </div>
          {error && (
            <p className="alert text-sm rounded-xl px-3 py-2" role="alert">
              {error === "wait" ? t("login.wait") : t("login.wrong")}
            </p>
          )}
          <input type="hidden" name="callbackUrl" value={callbackUrl ?? "/courts"} />
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("login.id")}</span>
            <input name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required className="field" />
          </label>
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("login.password")}</span>
            <PasswordField />
          </label>
          <label className="flex items-center gap-3 text-sm py-1 cursor-pointer muted">
            <input name="remember" type="checkbox" className="h-5 w-5" />
            <span>
              {t("login.remember")}
              <span className="block text-xs opacity-70">{t("login.rememberHint")}</span>
            </span>
          </label>
          <button type="submit" className="btn btn-accent group w-full text-base !min-h-12">
            {t("login.title")}
            <ArrowRight className="icon transition-transform group-hover:translate-x-1" aria-hidden />
          </button>
        </form>
      </div>
    </main>
  );
}
