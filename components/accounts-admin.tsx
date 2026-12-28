"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, MonitorSmartphone, Trash2, UserPlus } from "lucide-react";
import { useLang, useT } from "@/lib/i18n/client";
import type { Key } from "@/lib/i18n/dictionary";
import { clubLabel, translateKnown, type TFn } from "@/lib/i18n/translate";

/** The website's accounts (app/(dashboard)/accounts, admins): one login for the VAR part and the court part.
 *  Add one (a name, an email if they have one, a password, a role), change a role, give a new password, remove.
 *  "Court screen" is one court's account, for the screen that stands at it: it asks which court, and opens no other.
 *  Your own role and account, and the last admin, stay (lib/accounts.ts says why). */
type Role = "admin" | "staff" | "player" | "court";
type Account = { id: string; name: string; email: string | null; role: Role; court: string | null; createdAt: string | null };
type Court = { slug: string; name: string; club: string };

const ROLES: Role[] = ["admin", "staff", "player", "court"];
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

/** Which court a court's account is for. */
function CourtPick({ courts, value, onChange, disabled }: { courts: Court[]; value: string | null; onChange: (slug: string) => void; disabled?: boolean }) {
  const t = useT();
  const lang = useLang();
  const clubs = [...new Set(courts.map((c) => c.club))];
  return (
    <div className="space-y-3 rounded-2xl border border-[var(--line)] p-3 sm:p-4">
      <p className="flex items-center gap-2 text-sm">
        <MonitorSmartphone className="icon shrink-0" aria-hidden /> {t("acc.whichCourt")}
      </p>
      {clubs.map((club) => (
        <div key={club} className="space-y-1.5" role="group" aria-label={`${t("acc.whichCourt")} ${clubLabel(lang, club)}`}>
          {clubs.length > 1 && <p className="text-xs muted">{clubLabel(lang, club)}</p>}
          <div className="flex flex-wrap gap-1.5">
            {courts.filter((c) => c.club === club).map((c) => (
              <button key={c.slug} type="button" className="seg text-sm" aria-pressed={value === c.slug} disabled={disabled} onClick={() => value !== c.slug && onChange(c.slug)}>
                {c.name}
              </button>
            ))}
          </div>
        </div>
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
  const [courts, setCourts] = useState<Court[]>([]);
  /** the account whose role was just set to "Court screen": it is one only when its court is chosen */
  const [choosing, setChoosing] = useState<string | null>(null);
  const courtName = (slug: string | null) => courts.find((c) => c.slug === slug)?.name ?? slug ?? "";
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({ name: "", email: "", password: "", role: "player" as Role, court: null as string | null });
  const [pw, setPw] = useState<{ id: string; value: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await call("GET", "/api/accounts");
      setAccounts(d.accounts as Account[]);
      setMe(d.me as string);
      setCourts(d.courts as Court[]);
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
        setCourts(d.courts as Court[]);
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
          const screen = add.role === "court";
          if (screen && !add.court) return setMsg({ ok: false, text: "Choose the court of this screen." });
          const name = add.name.trim();
          const ok = await act(() => call("POST", "/api/accounts", { ...add, ...(screen ? { email: "" } : null) }), screen ? t("acc.screenReady", { name, court: courtName(add.court) }) : t("acc.canSignIn", { name }));
          if (ok) setAdd({ name: "", email: "", password: "", role: add.role, court: null });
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
          {add.role !== "court" && (
            <label className="block text-sm space-y-1.5">
              <span className="muted">{t("acc.fEmail")}</span>
              <input className="field" type="email" value={add.email} autoComplete="off"
                onChange={(e) => setAdd({ ...add, email: e.target.value })} />
            </label>
          )}
          <label className="block text-sm space-y-1.5">
            <span className="muted">{t("acc.fPassword")}</span>
            <input className="field" type="password" required minLength={8} value={add.password} autoComplete="new-password"
              onChange={(e) => setAdd({ ...add, password: e.target.value })} />
          </label>
        </div>
        <RolePick value={add.role} onChange={(role) => setAdd({ ...add, role })} name={t("acc.newAccount")} />
        {add.role === "court" && <CourtPick courts={courts} value={add.court} onChange={(court) => setAdd({ ...add, court })} />}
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
                      <div className="text-sm muted truncate">{a.role === "court" ? t("acc.screenOf", { court: courtName(a.court) }) : (a.email ?? t("acc.noEmail"))}</div>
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
                    value={choosing === a.id ? "court" : a.role}
                    name={a.name}
                    disabled={busy || mine}
                    onChange={(role) => {
                      setChoosing(role === "court" && a.role !== "court" ? a.id : null);
                      if (role !== "court" && role !== a.role) void act(() => call("PATCH", `/api/accounts/${a.id}`, { role }), t("acc.roleNow", { name: a.name, role: roleLabel(t, role) }));
                    }}
                  />
                  {(a.role === "court" || choosing === a.id) && (
                    <CourtPick
                      courts={courts}
                      value={a.court}
                      disabled={busy}
                      onChange={(court) =>
                        void act(() => call("PATCH", `/api/accounts/${a.id}`, { role: "court", court }), t("acc.screenReady", { name: a.name, court: courtName(court) })).then((ok) => ok && setChoosing(null))
                      }
                    />
                  )}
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
