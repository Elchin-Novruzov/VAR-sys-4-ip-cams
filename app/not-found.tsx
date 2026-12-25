import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo, PageBall } from "@/components/logo";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="stage min-h-dvh grid place-items-center px-6 text-center">
      <div className="space-y-6 rise">
        <Logo height={36} className="mx-auto" />
        <div className="display text-[clamp(6rem,24vw,12rem)] flex items-center justify-center gap-2 leading-none">
          4<PageBall size={120} className="inline-block w-[0.72em] h-[0.72em]" />4
        </div>
        <div className="space-y-1">
          <h1 className="display text-4xl">{t("nf.title")}</h1>
          <p className="muted">{t("nf.text")}</p>
        </div>
        <Link href="/courts" className="btn btn-accent">
          <ArrowLeft className="icon" aria-hidden />
          {t("nf.back")}
        </Link>
      </div>
    </main>
  );
}
