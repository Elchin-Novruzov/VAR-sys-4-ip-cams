"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import { afterColon, translateKnown, whyFailed } from "@/lib/i18n/translate";

/** Deletes a saved clip, after one clear question. Drawn for admins and staff only; the route looks at the role again
 *  (app/api/clips/[id]/route.ts). `inList`: the bin on a card of the clips page, which then goes from the list;
 *  without it the button of the clip's own page, which leads back to the list. */
export function DeleteClip({ id, label, inList = false }: { id: string; label: string; inList?: boolean }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const name = translateKnown(lang, label || "Saved moment");

  const remove = async () => {
    setState({ busy: true });
    try {
      const res = await fetch(`/api/clips/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" });
      // (somebody else was quicker: gone is gone)
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `HTTP ${res.status}`);
      }
      box.current?.close();
      if (!inList) router.push("/clips");
      router.refresh();
    } catch (e) {
      setState({ busy: false, error: whyFailed(e) });
    }
  };

  return (
    <>
      <button
        type="button"
        className={inList ? "clip-bin" : "btn btn-ghost btn-danger !min-h-9 !px-3 text-sm !font-medium"}
        aria-label={inList ? t("clip.deleteOf", { label: name }) : undefined}
        title={inList ? t("clip.delete") : undefined}
        onClick={() => {
          setState({ busy: false });
          box.current?.showModal();
        }}
      >
        <Trash2 className="icon" aria-hidden />
        {!inList && t("clip.delete")}
      </button>
      {/* (a tap beside the question leaves it, as Cancel and Escape do) */}
      <dialog
        ref={box}
        className="ask"
        aria-labelledby={`ask-${id}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !state.busy) box.current?.close();
        }}
        onCancel={(e) => {
          if (state.busy) e.preventDefault();
        }}
      >
        <div className="ask-in">
          <h2 id={`ask-${id}`} className="display">
            {t("clip.deleteAsk")}
          </h2>
          <p className="ask-what">{name}</p>
          <p className="muted text-sm">{t("clip.deleteText")}</p>
          {state.error && (
            <p className="alert text-sm rounded-[var(--r-md)] px-3 py-2" role="alert">
              {t("clip.deleteFailed", { msg: afterColon(lang, state.error) })}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button type="button" className="btn btn-ghost" disabled={state.busy} autoFocus onClick={() => box.current?.close()}>
              {t("c.cancel")}
            </button>
            <button type="button" className="btn btn-danger is-full" disabled={state.busy} onClick={() => void remove()}>
              <Trash2 className="icon" aria-hidden />
              {t(state.busy ? "clip.deleting" : "clip.deleteYes")}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
