"use client";

import { ErrorView, type PageError } from "@/components/error-view";
import { useT } from "@/lib/i18n/client";

export default function RootError({ error, unstable_retry }: { error: PageError; unstable_retry: () => void }) {
  const t = useT();
  return <ErrorView error={error} retry={unstable_retry} t={t} className="min-h-dvh" />;
}
