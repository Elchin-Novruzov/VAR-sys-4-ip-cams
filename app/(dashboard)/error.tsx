"use client";

import { ErrorView, type PageError } from "@/components/error-view";
import { useT } from "@/lib/i18n/client";

/** The same page inside the site, so the menu stays: a referee can still go to another court. */
export default function DashboardError({ error, unstable_retry }: { error: PageError; unstable_retry: () => void }) {
  const t = useT();
  return <ErrorView error={error} retry={unstable_retry} t={t} className="min-h-[calc(100dvh-var(--chrome-top))]" />;
}
