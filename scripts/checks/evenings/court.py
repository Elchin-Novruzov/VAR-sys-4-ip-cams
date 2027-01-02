"""The court's computer in made-up time, for page.mts: court_web/quick3d.Quick3D itself (its row, its rules, its answers), with
- a clock that only this file moves, - files that are only in memory, - a worker that is a list of messages: what it says of holes is what tests/fake_quick3d_worker.py says.
One JSON line in, one out. Its thread (_loop) is the real one; only one of it and the questions runs at a time."""
import io
import json
import os
import random
import sys
import threading
import types

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../../padel_analytics"))
sys.dont_write_bytecode = True
sys.path[:0] = [ROOT, ROOT + "/inout"]
from court_web import quick3d as api  # noqa: E402

CAMS = ("court3-north", "court3-south")


class T:
    now, skew = 1_800_000_000.0, 0.0


class Files(dict):
    def isfile(self, p):
        return p in self

    def isdir(self, p):
        p = p.rstrip("/\\") + os.sep
        return any(k.startswith(p) for k in self)

    def listdir(self, p):
        p = p.rstrip("/\\") + os.sep
        return sorted({k[len(p):].split(os.sep)[0] for k in self if k.startswith(p)})


class Out(io.StringIO):
    def __init__(self, files, path):
        super().__init__()
        self.files, self.path = files, path

    def close(self):
        if not self.closed:
            self.files[self.path] = (self.getvalue(), T.now)
        super().close()


class Ended(BaseException):
    pass


class Event:
    def __init__(self, sim):
        self.sim, self.on = sim, False

    def set(self):
        self.on = True

    def clear(self):
        self.on = False

    def wait(self, timeout=None):
        self.sim.block(lambda: self.on, T.now + (timeout if timeout is not None else 1e9))
        return self.on


class Timeout(Exception):
    pass


class WaitFor:
    def __init__(self, ev, timeout):
        self.ev, self.until = ev, T.now + timeout

    def __await__(self):
        yield self


class Ev:
    on = False

    def set(self):
        self.on = True

    def wait(self):
        return self


class Sim:
    def __init__(self, p):
        self.p, self.r = p, random.Random(p.get("seed", 1))
        self.files, self.go, self.back, self.dead = Files(), threading.Semaphore(0), threading.Semaphore(0), False
        self.cond, self.until, self.msgs, self.waiting, self.answers, self.log, self.sent, self.stood = None, 0.0, [], [], [], [], [], []
        T.skew = p.get("skew", 0.0)
        self.have = {c: [tuple(x) for x in p["have"][c]] for c in CAMS}      # what each camera has recorded (to the end of time)
        self.late = p.get("late", {})                                       # a camera's pictures come so much later
        self.free = p.get("room", True)
        sim = self
        api.time = types.SimpleNamespace(time=lambda: T.now + T.skew, sleep=lambda s: None)
        api.asyncio = types.SimpleNamespace(get_running_loop=lambda: self, Event=Ev, wait_for=WaitFor, TimeoutError=Timeout)
        path = types.SimpleNamespace(join=os.path.join, basename=os.path.basename, normpath=os.path.normpath, dirname=os.path.dirname, isfile=self.files.isfile, isdir=self.files.isdir,
                                     exists=lambda x: self.files.isfile(x) or self.files.isdir(x), getmtime=lambda x: T.now)
        api.os = types.SimpleNamespace(path=path, name="nt", environ=os.environ, listdir=self.files.listdir, makedirs=lambda *a, **k: None, replace=self.replace, stat=self.stat)
        api.open = self.open
        api.court_marks = lambda c: (CAMS, "marks") if c in ("court3", "court4") else ((), None)
        api._kept = self.kept
        api.viewing = types.SimpleNamespace(begin=lambda r: None, end=lambda t: None)
        api.replay_here = types.SimpleNamespace(have_source=lambda: False, on=lambda: True)

        class Q(api.Quick3D):
            def _loop(self):                                                # (begun below, when everything is in its place)
                pass

            def _ensure_worker(self, job):
                self.proc = sim.proc
                self.proc_cams, self.proc_marks = CAMS, "marks"
                return True

            def _stop_worker(self):
                self.proc = None

            def _next(self, deadline):
                while True:
                    sim.block(lambda: sim.msgs and sim.msgs[0][0] <= T.now, min(deadline, sim.msgs[0][0]) if sim.msgs else deadline)
                    if sim.msgs and sim.msgs[0][0] <= T.now:
                        m = sim.msgs.pop(0)[1]
                        if "_put" in m:                              # (the scene is there just before the worker says so)
                            m.pop("_put")()
                        return m
                    return None

            def _prune_moments(self, keep=None):
                pass

        self.proc = types.SimpleNamespace(poll=lambda: None, stdin=types.SimpleNamespace(write=self.told, flush=lambda: None))
        self.m = Q(log=self.log.append, moments_root="moments", room=lambda: self.free)
        self.m.wake = Event(self)
        self.thread = threading.Thread(target=self.begin, daemon=True)
        self.thread.start()
        self.back.acquire()

    # ── one thread at a time ──
    def begin(self):
        try:
            api.Quick3D._loop(self.m)
        except Ended:
            pass
        self.back.release()

    def block(self, cond, until):
        if cond():
            return
        self.cond, self.until = cond, until
        self.back.release()
        self.go.acquire()
        if self.dead:
            raise Ended

    def let(self):
        self.go.release()
        self.back.acquire()
        if not self.thread.is_alive() or self.cond is None:
            raise SystemExit("the court computer's own thread has ended: " + "\n".join(map(str, self.log[-5:])))

    def end(self):
        self.dead = True
        self.go.release()
        self.thread.join(2)

    # ── files ──
    def open(self, path, mode="r", encoding=None):
        if "w" in mode:
            return Out(self.files, path)
        if path not in self.files:
            raise FileNotFoundError(path)
        return io.StringIO(self.files[path][0])

    def replace(self, a, b):
        self.files[b] = self.files.pop(a)

    def stat(self, path):
        if path not in self.files:
            raise FileNotFoundError(path)
        text, at = self.files[path]
        return types.SimpleNamespace(st_mtime_ns=hash(text), st_size=len(text))

    # ── what was read before, and how late a camera is ──
    def kept(self, what, *args, other=None):
        if what == "behind":
            return max([self.late.get(c, 0.0) for c in args[0]] or [0.0]) if self.p.get("knows_late", True) else 0.0
        if what in ("covers", "reach") and self.p.get("read"):
            a, b = self.p["read"]
            if what == "covers":
                return a <= args[1] and args[2] <= b
            return (a, b) if a <= args[1] <= b else None
        return other

    # ── the worker ──
    def comes(self, c, t1, now):
        """When the real program goes on without more of this camera (match_analytics/quick3d.py _transfer_camera): it has these seconds, or has been silent for five, or 8 s are over since
        then; 25 s at most. (Until 2 January 2027 this one said at once that there is none, and nobody saw what stood behind it meanwhile.)"""
        behind, rows = 1.0 + self.late.get(c, 0.0), sorted(self.have[c])
        has = [max(a, t1) + behind + .3 for a, b in rows if b >= t1][:1]
        silent = [b + behind + 5.0 for (a, b), (x, _y) in zip(rows, [*rows[1:], (1e12, 0)]) if x - b > 5.0 and x + behind > now][:1]
        return min(*has, *silent, t1 + self.late.get(c, 0.0) + 8.0, now + 25.0)

    def told(self, line):
        msg = json.loads(line)
        cams, t0, t1, at = msg.get("cams") or list(CAMS), msg["t0"], msg["t1"], msg["at"]
        past, now = -.35 if msg.get("short") else .3, T.now

        def there(now):
            have = {c: [(a, min(b, now - 1.0 - self.late.get(c, 0.0))) for a, b in self.have[c] if a < now - 1.0 - self.late.get(c, 0.0)] for c in cams}
            return have, [c for c in cams if not any(a - .35 <= t0 and t1 + past <= b for a, b in have[c])]
        have, missing = there(now)
        if missing and not msg.get("short"):                      # it stands there while a recording only has to come
            until = max(now, *(self.comes(c, t1 + past, now) for c in missing))
            if until > now:
                self.stood.append(round(until - now, 1))
                now = until
                have, missing = there(now)
        self.sent.append((round(T.now, 2), "extend" if msg.get("extend") else "run", round(t0, 2), round(t1, 2), cams if len(cams) < 2 else "both", missing))
        read = self.kept("covers", CAMS, t0 - .55, t1 + .55)
        speed = self.p.get("speed", 1.0) * (self.r.uniform(.8, 1.3) if self.p.get("noise", True) else 1)
        if missing:
            fits = {c: s for c in cams for s in have[c] if s[0] - .35 <= at <= s[1] + .35}
            back = [c for c in missing if any(a > t1 for a, _b in have[c])]
            self.msgs = [(now + self.p.get("fail_s", .8) * speed, dict(id=msg["id"], state="failed", error="no_footage", missing=missing, fits=fits, back=back))]
            return
        first = 0 if msg.get("extend") else self.p.get("warm", 0.0) if not self.files else 0.0
        took = .1 if read else first + (.5 + .32 * (t1 - t0)) * speed
        out = [(now + .1 * took, dict(id=msg["id"], state="fetching")), (now + .3 * took, dict(id=msg["id"], state="analysing"))] if not read else []

        folder = msg["folder"]

        def put():
            scene = os.path.join(folder, "scene.json")
            parts = (json.loads(self.files[scene][0])["parts"] if msg.get("extend") else []) + [[t0, t1]]
            self.files[os.path.join(folder, "parts", f"{t0:.2f}_{t1:.2f}.json")] = ("{}", T.now)
            self.files[scene] = (json.dumps(dict(t0=min(a for a, _b in parts), t1=max(b for _a, b in parts), clock="A", parts=parts, club_cams=cams)), T.now)
        self.msgs = [*out, (now + took, dict(id=msg["id"], state="ready", drawn=True, _put=put))]

    # ── the questions ──
    def call_soon_threadsafe(self, f):
        f()
        if self.p.get("race"):                     # (the answer is written down before the thread has said which piece comes next)
            self.resume()

    def view(self, i, job):
        d = self.m.view(job, full=True)
        d.pop("result", None)
        self.answers.append(dict(i=i, status=200, d=json.loads(json.dumps(d))))

    def resume(self):
        for w in list(self.waiting):
            i, co, wait, job = w
            if wait.ev.on or wait.until <= T.now:
                self.waiting.remove(w)
                try:
                    co.send(None) if wait.ev.on else co.throw(Timeout())
                except StopIteration:
                    pass
                self.view(i, job)

    def post(self, i, b, page):
        at, more = b.get("at"), b.get("next") is True
        if b.get("soon"):
            job = self.m.soon_moment(b["court"], at, b.get("on") is True, page=page, more=more) if b["soon"] == "make" else self.m.peek_moment(b["court"], at)
            if job:
                self.view(i, job)
            else:
                self.answers.append(dict(i=i, status=200, d=dict(state="none", clock="A")))
            return
        try:
            d = self.m.ask_moment(b["court"], at, full=True, pause_root=None, now=b.get("now"), on=b.get("on") is True, page=page, more=more)
        except ValueError as e:
            self.answers.append(dict(i=i, status=404, d=dict(ok=False, error=str(e))))
            return
        d.pop("result", None)
        self.answers.append(dict(i=i, status=200, d=json.loads(json.dumps(d))))

    def get(self, i, q):
        job = self.m.get_moment(q["court"], q["at"])
        if not job:
            self.answers.append(dict(i=i, status=404, d=dict(ok=False, error="Not asked yet.")))
            return
        co = self.m.wait_change(job, q.get("after"))
        try:
            self.waiting.append((i, co, co.send(None), job))
        except StopIteration:
            self.view(i, job)

    def next(self):
        return T.now if self.cond() else min([self.until, *(w[2].until for w in self.waiting)])

    def run(self, until):
        """on until this time, or until there is an answer"""
        while not self.answers:
            self.resume()
            if self.answers:
                break
            t = self.next()
            if t > until:
                T.now = max(T.now, until)
                break
            T.now = max(T.now, t)
            if self.cond() or self.until <= T.now:
                self.let()
        out, self.answers = self.answers, []
        return out

    def jobs(self):
        t0 = self.p.get("zero", 0)
        return [dict(t=round(j["t"] - t0, 1), state=j["state"], more=bool(j.get("more")), span=[round(j[k] - t0, 2) if j.get(k) is not None else None for k in ("t0", "t1")], ahead=bool(j.get("ahead")), cams=len(j.get("cams") or ()))
                for j in self.m.jobs.values()]


def main():
    sim = None
    for line in sys.stdin:
        c = json.loads(line)
        out = {}
        if c["cmd"] == "new":
            if sim:
                sim.end()
            T.now = c["now"]
            sim = Sim(c["p"])
        elif c["cmd"] == "run":
            out["answers"] = sim.run(c["until"])
        else:
            assert c["now"] >= T.now - 1e-6, (c["now"], T.now)
            out["answers"] = sim.run(c["now"])                # (what was due before this)
            T.now = max(T.now, c["now"])
            if c["cmd"] == "post":
                sim.post(c["i"], c["body"], c["page"])
            elif c["cmd"] == "get":
                sim.get(c["i"], c["q"])
            elif c["cmd"] == "prepare":
                out["put"] = sim.m.prepare(c["court"], c["a"], c["b"], signal=c.get("signal"), point=bool(c.get("point")))
            elif c["cmd"] == "set":
                if "room" in c:
                    sim.free = c["room"]
                if "skew" in c:
                    T.skew = c["skew"]
                sim.m.wake.set()
            elif c["cmd"] == "what":
                out.update(jobs=sim.jobs(), sent=sim.sent, stood=sim.stood, log=sim.log[-20:])
            out["answers"] += sim.answers
            sim.answers = []
        out.update(now=T.now, next=sim.next())
        sys.stdout.write(json.dumps(out) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
