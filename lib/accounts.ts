import { hash } from "bcryptjs";
import { ObjectId, type Collection } from "mongodb";
import { getDb } from "@/lib/mongodb";
import type { ClipDoc, UserDoc, UserRole } from "@/lib/types";

/**
 * The website's accounts in one place (2026-12-09, one website with the court PC's pages): the login of both
 * parts. Signing in takes an email or a name; the Accounts page (admins) adds, changes and removes accounts.
 *
 * Names: two old accounts share a name, so a name signs in only when exactly one account has it (else the email);
 * a new or renamed account may not take a name already used (letter case ignored).
 * Emails: optional for a new account (players often have none): the unique email index is partial
 * (`scripts/accounts-indexes.mjs`, run once on the server).
 */
export const ROLES: UserRole[] = ["admin", "staff", "player"];
const NAME_COLLATION = { locale: "en", strength: 2 } as const; // letter case ignored

async function users(): Promise<Collection<UserDoc>> {
  return (await getDb()).collection<UserDoc>("users");
}

/** The account an email or a name signs in, or null (no such account; a name two accounts share). */
export async function findLogin(login: string): Promise<UserDoc | null> {
  const s = login.trim();
  if (!s) return null;
  const col = await users();
  if (s.includes("@")) return col.findOne({ email: s.toLowerCase() });
  const hits = await col.find({ name: s }).collation(NAME_COLLATION).limit(2).toArray();
  return hits.length === 1 ? hits[0] : null;
}

// ── failed sign-ins: five per login in five minutes, twenty per address; then wait ───────────────────────────
const WINDOW_MS = 5 * 60_000;
const PER_LOGIN = 5;
const PER_ADDRESS = 20;
const fails = new Map<string, number[]>();

function recent(key: string): number[] {
  const now = Date.now();
  const list = (fails.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) fails.set(key, list);
  else fails.delete(key);
  return list;
}

export function throttled(login: string, address: string): boolean {
  return recent(`l:${login.trim().toLowerCase()}`).length >= PER_LOGIN || recent(`a:${address}`).length >= PER_ADDRESS;
}

export function failed(login: string, address: string) {
  for (const key of [`l:${login.trim().toLowerCase()}`, `a:${address}`]) fails.set(key, [...recent(key), Date.now()]);
  if (fails.size > 5000) fails.clear(); // a flood of made-up logins must not grow it for ever
}

export function succeeded(login: string) {
  fails.delete(`l:${login.trim().toLowerCase()}`);
}

// ── the Accounts page ────────────────────────────────────────────────────────────────────────────────────────
export type AccountRow = { id: string; name: string; email: string | null; role: UserRole; createdAt: string | null };

export class AccountError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function row(u: UserDoc): AccountRow {
  return {
    id: u._id!.toString(),
    name: u.name,
    email: u.email || null,
    role: u.role,
    createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
  };
}

/** The signed-in user if they are an admin now (read from the database, not the login cookie's role). */
export async function adminById(id: string | undefined): Promise<UserDoc | null> {
  if (!id || !ObjectId.isValid(id)) return null;
  const u = await (await users()).findOne({ _id: new ObjectId(id) });
  return u && u.role === "admin" ? u : null;
}

export async function listAccounts(): Promise<AccountRow[]> {
  const all = await (await users()).find({}, { projection: { passwordHash: 0 } }).collation(NAME_COLLATION).sort({ name: 1 }).toArray();
  return all.map(row);
}

function cleanName(v: unknown): string {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (s.length < 2 || s.length > 60) throw new AccountError("A name of 2 to 60 characters.");
  if (s.includes("@")) throw new AccountError("A name without @ (that is how an email is told apart).");
  return s;
}

function cleanEmail(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!s) return null;
  if (s.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new AccountError("That email does not look right.");
  return s;
}

function cleanPassword(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  if (s.length < 8 || s.length > 200) throw new AccountError("A password of at least 8 characters.");
  return s;
}

function cleanRole(v: unknown): UserRole {
  if (!ROLES.includes(v as UserRole)) throw new AccountError("The role is admin, staff or player.");
  return v as UserRole;
}

async function nameFree(name: string, except?: ObjectId) {
  const hit = await (await users())
    .find({ name, ...(except ? { _id: { $ne: except } } : {}) })
    .collation(NAME_COLLATION)
    .limit(1)
    .toArray();
  if (hit.length) throw new AccountError("Another account has that name.", 409);
}

async function emailFree(email: string, except?: ObjectId) {
  const hit = await (await users()).findOne({ email, ...(except ? { _id: { $ne: except } } : {}) });
  if (hit) throw new AccountError("Another account has that email.", 409);
}

export async function addAccount(body: Record<string, unknown>): Promise<AccountRow> {
  const name = cleanName(body.name);
  const email = cleanEmail(body.email);
  const password = cleanPassword(body.password);
  const role = cleanRole(body.role ?? "player");
  await nameFree(name);
  if (email) await emailFree(email);
  const doc: UserDoc = { name, passwordHash: await hash(password, 10), role, createdAt: new Date(), ...(email ? { email } : {}) } as UserDoc;
  const res = await (await users()).insertOne(doc);
  return row({ ...doc, _id: res.insertedId });
}

async function admins(): Promise<number> {
  return (await users()).countDocuments({ role: "admin" });
}

export async function changeAccount(id: string, body: Record<string, unknown>, actor: UserDoc): Promise<AccountRow> {
  if (!ObjectId.isValid(id)) throw new AccountError("No such account.", 404);
  const _id = new ObjectId(id);
  const col = await users();
  const u = await col.findOne({ _id });
  if (!u) throw new AccountError("No such account.", 404);
  const set: Partial<UserDoc> = {};
  if (body.name !== undefined) {
    set.name = cleanName(body.name);
    if (set.name.toLowerCase() !== u.name.toLowerCase()) await nameFree(set.name, _id);
  }
  if (body.email !== undefined) {
    const e = cleanEmail(body.email);
    if (e) {
      await emailFree(e, _id);
      set.email = e;
    } else if (u.email) {
      throw new AccountError("An account that has an email keeps one (change it instead).");
    }
  }
  if (body.role !== undefined) {
    set.role = cleanRole(body.role);
    if (u.role === "admin" && set.role !== "admin" && (await admins()) <= 1) throw new AccountError("The last admin stays an admin.");
    if (u._id!.equals(actor._id!) && set.role !== "admin") throw new AccountError("Ask another admin to change your own role.");
  }
  if (body.password !== undefined) set.passwordHash = await hash(cleanPassword(body.password), 10);
  // The clips he saved before 25 December 2026 carry the address: they stay his, and are not those of whoever gets that address next. (They go first: if
  // the account is not written after them, they are still his, and the next try does the rest.)
  if (set.email && u.email && set.email !== u.email) {
    await (await getDb()).collection<ClipDoc>("clips").updateMany({ createdBy: u.email }, { $set: { createdBy: String(_id) } });
  }
  if (Object.keys(set).length) await col.updateOne({ _id }, { $set: set });
  return row({ ...u, ...set });
}

export async function removeAccount(id: string, actor: UserDoc) {
  if (!ObjectId.isValid(id)) throw new AccountError("No such account.", 404);
  const _id = new ObjectId(id);
  const col = await users();
  const u = await col.findOne({ _id });
  if (!u) throw new AccountError("No such account.", 404);
  if (u._id!.equals(actor._id!)) throw new AccountError("You cannot remove your own account.");
  if (u.role === "admin" && (await admins()) <= 1) throw new AccountError("The last admin stays.");
  await col.deleteOne({ _id });
}
