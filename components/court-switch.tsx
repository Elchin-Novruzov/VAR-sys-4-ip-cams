"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useSiteMode } from "./site-mode";
import "./court-switch.css";

/** The court's name over the replay and the live picture; a touch on it gives the club's other courts, the same page of each (2026-12-26:
 *  whoever wanted another court had to know the way over the list). With one court, and on a court's own screen, it is only the name. */
export function CourtSwitch({ court, page }: { court: { slug: string; name: string }; page: "replay" | "live" }) {
  const t = useT();
  const { courts, screen } = useSiteMode();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  const name = <span className="display text-xl sm:text-2xl pt-0.5 truncate min-w-0">{court.name}</span>;
  if (screen || !courts || courts.length < 2) return name;
  return (
    <div ref={box} className="ct-switch">
      <button type="button" className="ct-name" aria-expanded={open} aria-controls={id} aria-label={t("ct.other", { court: court.name })} title={t("ct.others")} onClick={() => setOpen((o) => !o)}>
        {name}
        <ChevronDown aria-hidden strokeWidth={2.6} />
      </button>
      {open && (
        <div id={id} className="ct-list fade" role="group" aria-label={t("ct.others")}>
          {courts.map((c) => (
            <Link
              key={c.slug}
              href={`/courts/${c.slug}${page === "live" ? "/live" : ""}`}
              prefetch={false}
              className="display"
              aria-current={c.slug === court.slug ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <span>{c.name}</span>
              {c.slug === court.slug && <Check aria-hidden strokeWidth={3} />}
            </Link>
          ))}
          <Link href="/courts" prefetch={false} className="ct-all" onClick={() => setOpen(false)}>
            <LayoutGrid aria-hidden />
            {t("ct.all")}
          </Link>
        </div>
      )}
    </div>
  );
}
