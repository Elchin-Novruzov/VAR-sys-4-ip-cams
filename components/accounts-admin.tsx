"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { translateKnown, type TFn } from "@/lib/i18n/translate";

/** The website's accounts (app/(dashboard)/accounts, admins): one login for the VAR part and the court part.
 *  Add one (a name, an email if they have one, a password, a role), change a role, give a new password, remove.
 *  Your own role and account, and the last admin, stay (lib/accounts.ts says why). */
type Role = "admin" | "staff" | "player";
type Account = { id: string; name: string; email: string | null; role: Role; createdAt: string | null };

const ROLES: Role[] = ["admin", "staff", "player"];
const roleLabel = (t: TFn, role: Role) => t(`acc.role.${role}` as Key);

async function call(method: string, url: string, body?: unknown) {
  const r = await fetch(url, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  let d: Record<string, unknown> = {};
  try {
    d = await r.json();
  } catch {}
  if (!r.ok) throw new Error(typeof d.error === "string" ? d.error : `failed (${r.status})`);
  return d;
}

function RolePick({ value, onChange, disabled, name }: { value: Role; onChange: (r: Role) => void; disabled?: boolean; name: string }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("acc.roleOf", { name })}>
      {ROLES.map((r) => (
        <button
          key={r}
          type="button"
          className="seg text-sm"
          aria-pressed={value === r}
          disabled={disabled}
          title={t(`acc.hint.${r}` as Key)}
          onClick={() => value !== r && onChange(r)}
        >
          {roleLabel(t, r)}
        </button>
      ))}
    </div>
  );
}

export function AccountsAdmin() {
  const t = useT();
  const lang = useLang();
  /** A failure in the visitor's language: the server's known messages (matched on their English text) and
   *  "failed (status)"; anything else (a browser's own, "Failed to fetch") as it is. */
  const said = (m: string) => {
    const status = /^failed \((\d+)\)$/.exec(m);
    return status ? t("acc.failed", { status: status[1] }) : translateKnown(lang, m);
  };
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({ name: "", email: "", password: "", role: "player" as Role });
  const [pw, setPw] = useState<{ id: string; value: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await call("GET", "/api/accounts");
      setAccounts(d.accounts as Account[]);
      setMe(d.me as string);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }, []);
  useEffect(() => {
    let alive = true;
    call("GET", "/api/accounts")
      .then((d) => {
        if (!alive) return;
        setAccounts(d.accounts as Account[]);
        setMe(d.me as string);
      })
      .catch((e) => alive && setMsg({ ok: false, text: (e as Error).message }));
    return () => {
      alive = false;
    };
  }, []);

  const act = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await what();
      setMsg({ ok: true, text: done });
      await load();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <p className={`${msg.ok ? "pill pill-ok" : "alert"} text-sm rounded-xl px-3 py-2 inline-block`} role={msg.ok ? "status" : "alert"}>
          {msg.ok ? msg.text : said(msg.text)}
        </p>
      )}

      <form
        className="glass rounded-[1.5rem] p-5 sm:p-6 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await act(() => call("POST", "/api/accounts", add), t("acc.canSignIn", { name: add.name.trim() }));
          if (ok) setAdd({ name: "", email: "", password: "", role: add.role });
        }}
      >
        <h2 className="display text-3xl flex items-center gap-2">
          <UserPlus className="h-6 w-6" aria-hidden /> {t("acc.addTitle")}
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("acc.fName")}</span>
            <input className="field" required minLength={2} maxLength={60} value={add.name} autoComplete="off"
              onChange={(e) => setAdd({ ...add, name: e.target.value })} />
          </label>
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("acc.fEmail")}</span>
            <input className="field" type="email" value={add.email} autoComplete="off"
              onChange={(e) => setAdd({ ...add, email: e.target.value })} />
          </label>
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("acc.fPassword")}</span>
            <input className="field" type="password" required minLength={8} value={add.password} autoComplete="new-password"
              onChange={(e) => setAdd({ ...add, password: e.target.value })} />
          </label>
        </div>
        <RolePick value={add.role} onChange={(role) => setAdd({ ...add, role })} name={t("acc.newAccount")} />
        <button type="submit" className="btn btn-accent" disabled={busy}>
          {t("acc.add")}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="display text-3xl">{t("acc.list")} {accounts ? <span className="muted text-xl">· {accounts.length}</span> : null}</h2>
        {!accounts ? (
          <p className="muted">{t("c.loadingDots")}</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {accounts.map((a) => {
              const mine = a.id === me;
              return (
                <li key={a.id} className="glass rounded-[1.25rem] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {a.name} {mine && <span className="pill pill-quiet !py-0.5 !text-xs">{t("acc.you")}</span>}
                      </div>
                      <div className="text-sm muted truncate">{a.email ?? t("acc.noEmail")}</div>
                    </div>
                    {!mine && (
                      <button
                        type="button"
                        className="btn btn-ghost !px-3"
                        aria-label={t("acc.removeLabel", { name: a.name })}
                        title={t("acc.removeTip")}
                        disabled={busy}
                        onClick={() => confirm(t("acc.confirmRemove", { name: a.name })) && act(() => call("DELETE", `/api/accounts/${a.id}`), t("acc.removed", { name: a.name }))}
                      >
                        <Trash2 className="icon" aria-hidden />
                      </button>
                    )}
                  </div>
                  <RolePick
                    value={a.role}
                    name={a.name}
                    disabled={busy || mine}
                    onChange={(role) => act(() => call("PATCH", `/api/accounts/${a.id}`, { role }), t("acc.roleNow", { name: a.name, role: roleLabel(t, role) }))}
                  />
                  {pw?.id === a.id ? (
                    <form
                      className="flex flex-wrap gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (await act(() => call("PATCH", `/api/accounts/${a.id}`, { password: pw.value }), t("acc.newPwFor", { name: a.name }))) setPw(null);
                      }}
                    >
                      <input className="field flex-1 min-w-48" type="password" minLength={8} required autoFocus autoComplete="new-password"
                        aria-label={t("acc.newPwLabel", { name: a.name })} value={pw.value} onChange={(e) => setPw({ id: a.id, value: e.target.value })} />
                      <button type="submit" className="btn btn-accent" disabled={busy}>{t("c.save")}</button>
                      <button type="button" className="btn btn-ghost" onClick={() => setPw(null)}>{t("c.cancel")}</button>
                    </form>
                  ) : (
                    <button type="button" className="btn btn-ghost text-sm" onClick={() => setPw({ id: a.id, value: "" })}>
                      <KeyRound className="icon" aria-hidden /> {t("acc.newPw")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
