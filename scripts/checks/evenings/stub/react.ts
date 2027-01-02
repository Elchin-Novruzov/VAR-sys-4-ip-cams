// In the place of React: the hooks for one component at a time, without a page. A state that changes marks its component; page.mts "renders" it again (calls the hook once more), as React does.
export type Host = { slots: any[]; i: number; dirty: boolean; fx: { f: () => void | (() => void); deps?: unknown[]; old?: unknown[]; end?: void | (() => void) }[] };
export const host = (): Host => ({ slots: [], i: 0, dirty: false, fx: [] });
let cur: Host | null = null;
export function render<T>(h: Host, f: () => T): T {
  cur = h; h.i = 0; h.dirty = false;
  const out = f();
  cur = null;
  for (const e of h.fx) if (!e.old || !e.deps || e.deps.some((d, i) => !Object.is(d, e.old![i]))) { e.end?.(); e.old = e.deps ?? [NaN]; e.end = e.f(); }
  return out;
}
const slot = <T,>(make: () => T): T => { const h = cur!; const k = h.i++; if (!(k in h.slots)) h.slots[k] = make(); return h.slots[k]; };
export const useRef = <T,>(v: T) => slot(() => ({ current: v }));
export function useState<T>(v: T | (() => T)) {
  const h = cur!, s = slot(() => { const s: any = { v: typeof v === "function" ? (v as () => T)() : v }; s.set = (n: any) => { const x = typeof n === "function" ? n(s.v) : n; if (!Object.is(x, s.v)) { s.v = x; h.dirty = true; } }; return s; });
  return [s.v, s.set];
}
export function useEffect(f: () => void | (() => void), deps?: unknown[]) { const h = cur!, e = slot(() => { const e: any = {}; h.fx.push(e); return e; }); e.f = f; e.deps = deps; }
export const useLayoutEffect = useEffect;
export function useEffectEvent<F extends (...a: any[]) => any>(f: F): F { const r = slot(() => { const r: any = { f }; r.call = (...a: any[]) => r.f(...a); return r; }); r.f = f; return r.call; }
export const useMemo = <T,>(f: () => T, _deps?: unknown[]) => f();
export const useCallback = <T,>(f: T, _deps?: unknown[]) => f;
export const useContext = () => null, createContext = () => ({}), useId = () => "id", useSyncExternalStore = (_s: unknown, g: () => unknown) => g();
export const memo = <T,>(f: T) => f, forwardRef = <T,>(f: T) => f, Fragment = "f", startTransition = (f: () => void) => f(), useTransition = () => [false, (f: () => void) => f()];
export default {};
