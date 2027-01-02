// Offline test of how long a sign-in is good (lib/session-age.ts), a second, no site and no browser.
// From var-replay run: node --import tsx --test scripts/checks/session-age-check.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, encode } from "next-auth/jwt";
import { DEFAULT_MAX_AGE, REMEMBER_MAX_AGE, SCREEN_MAX_AGE, sessionAge } from "../../lib/session-age";

const DAY = 24 * 60 * 60;

test("a person: eight hours, or 30 days with \"remember me\"", () => {
  for (const role of ["admin", "staff", "player", undefined]) {
    assert.equal(sessionAge({ role }), DEFAULT_MAX_AGE);
    assert.equal(sessionAge({ role, remember: false }), DEFAULT_MAX_AGE);
    assert.equal(sessionAge({ role, remember: true }), REMEMBER_MAX_AGE);
  }
  assert.equal(sessionAge(null), DEFAULT_MAX_AGE);
  assert.equal(sessionAge(undefined), DEFAULT_MAX_AGE);
});

test("a court's own screen: as long as a browser keeps a cookie, also one that was signed in before", () => {
  assert.equal(sessionAge({ role: "screen", remember: true }), SCREEN_MAX_AGE);
  assert.equal(sessionAge({ role: "screen" }), SCREEN_MAX_AGE);
  assert.equal(SCREEN_MAX_AGE, 400 * DAY);
});

test("a ticket of a court's own computer: what is left of its 12 hours, for a screen too", () => {
  const now = Date.UTC(2027, 0, 1, 12);
  assert.equal(sessionAge({ role: "screen", remember: true, endAt: now / 1000 + 600 }, now), 600);
  assert.equal(sessionAge({ role: "player", endAt: now / 1000 - 5 }, now), 1);
});

test("the library writes exactly that into the sign-in", async () => {
  const secret = "a secret of this test only, nobody's";
  const salt = "authjs.session-token";
  for (const [token, age] of [[{ role: "screen", remember: true }, SCREEN_MAX_AGE], [{ role: "admin", remember: true }, REMEMBER_MAX_AGE], [{ role: "player" }, DEFAULT_MAX_AGE]] as const) {
    const back = await decode({ token: await encode({ token, secret, salt, maxAge: sessionAge(token) }), secret, salt });
    assert.ok(back?.exp && back.iat && Math.abs(back.exp - back.iat - age) <= 1, `${token.role}: ${Number(back?.exp) - Number(back?.iat)} s`);
  }
});
