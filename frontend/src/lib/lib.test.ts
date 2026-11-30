import { test } from "node:test";
import assert from "node:assert/strict";
import { sniffImageType } from "./image-type.ts";
import { groupByDay } from "./group-by-day.ts";
import { safeNext } from "./safe-next.ts";
import { passwordProblem } from "./password.ts";

const bytes = (...v: (number | string)[]) =>
  Uint8Array.from(v.flatMap((x) => (typeof x === "string" ? [...x].map((c) => c.charCodeAt(0)) : [x])));

test("sniffImageType reads magic bytes, not names", () => {
  assert.equal(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0)), "jpeg");
  assert.equal(sniffImageType(bytes(0x89, "PNG", 0x0d, 0x0a, 0x1a, 0x0a)), "png");
  assert.equal(sniffImageType(bytes("RIFF", 0, 0, 0, 0, "WEBP")), "webp");
  assert.equal(sniffImageType(bytes("GIF89a")), null);
  assert.equal(sniffImageType(bytes("<svg ")), null);
  assert.equal(sniffImageType(bytes(0xff, 0xd8)), null);
  assert.equal(sniffImageType(bytes("RIFF", 0, 0, 0, 0, "WAVE")), null);
});

test("safeNext only allows same-origin paths", () => {
  assert.equal(safeNext("/c/abc?x=1"), "/c/abc?x=1");
  assert.equal(safeNext("//evil.com"), "/");
  assert.equal(safeNext("/\\evil.com"), "/");
  assert.equal(safeNext("https://evil.com"), "/");
  assert.equal(safeNext(null), "/");
});

test("groupByDay labels today, yesterday, then dates", () => {
  const now = new Date(2026, 10, 29, 12);
  const at = (d: number, h = 9) => ({ updated_at: new Date(2026, 10, d, h).toISOString() });
  const groups = groupByDay([at(29, 11), at(29, 1), at(28), at(20)], now);
  assert.deepEqual(groups.map((g) => [g.label, g.items.length]), [
    ["Today", 2],
    ["Yesterday", 1],
    [new Date(2026, 10, 20).toLocaleDateString(undefined, { month: "short", day: "numeric" }), 1],
  ]);
});

test("passwordProblem requires 8+ chars with upper, lower and a digit", () => {
  assert.equal(passwordProblem("Weosnap2026"), null);
  assert.match(passwordProblem("Ab1")!, /8–72/);
  assert.match(passwordProblem("weosnap2026")!, /uppercase/);
  assert.match(passwordProblem("WEOSNAP2026")!, /lowercase/);
  assert.match(passwordProblem("WeoSnapPass")!, /digit/);
  assert.match(passwordProblem("A1" + "a".repeat(71))!, /8–72/);
});
