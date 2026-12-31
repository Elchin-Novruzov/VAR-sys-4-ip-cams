import type { Metadata } from "next";
import { signIn } from "@/auth";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import Image from "next/image";
import { PasswordField } from "@/components/password-field";
import { LangSwitch } from "@/components/lang-switch";
import { Logo } from "@/components/logo";
import { getT } from "@/lib/i18n/server";
import "./door.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("login.title") };
}

/** The front door of the club's address: who plays here goes to the players' own pages, who works here signs in (2026-12-27, the UX round: a player met a
 *  locked door for the staff). */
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
    <main className="stage door-page">
      <header className="door-top rise">
        <Logo height={40} />
        {/* the language of this site and of the court pages (one cookie): chosen before signing in */}
        <LangSwitch />
      </header>

      <div className="door-pair">
        {/* the players' own pages: their games, level and videos, with a login of their own (players_hub, at this address) */}
        <a href="/players/me" className="door-play rise" style={{ ["--d" as string]: "60ms" }}>
          <span className="door-court">
            <Image src="/brand/court.webp" alt="" width={1800} height={1350} priority unoptimized />
          </span>
          <div className="door-words">
            <h1 className="display">{t("login.play")}</h1>
            <p>{t("login.playSub")}</p>
          </div>
          <span className="btn btn-accent">
            {t("login.mine")}
          </span>
          {/* (somebody new does not look for "register": the page asks for a name, and a new one makes a page) */}
          <p className="door-new">{t("login.new")}</p>
        </a>

        <form action={login} className="card door-work rise" style={{ ["--d" as string]: "140ms" }}>
          <div>
            <h2 className="display">{t("login.work")}</h2>
            <p className="muted">{t("login.workSub")}</p>
          </div>
          {error && (
            <p className="alert text-sm rounded-xl px-4 py-3" role="alert">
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
            <input name="remember" type="checkbox" />
            <span>
              {t("login.remember")}
              <span className="block text-xs opacity-70">{t("login.rememberHint")}</span>
            </span>
          </label>
          <button type="submit" className="btn door-in">
            {t("login.title")}
          </button>
        </form>
      </div>

      {/* (plain links: the court website is another server behind this address. The first asks for the number an admin was given, the second shows one) */}
      <nav className="door-more rise" style={{ ["--d" as string]: "220ms" }}>
        <a href="/players/top">
          {t("login.board")}
        </a>
        <a href="/court/#/pair">
          {t("login.screen")}
        </a>
        <a href="/court/tv">
          {t("login.tv")}
        </a>
      </nav>
    </main>
  );
}
