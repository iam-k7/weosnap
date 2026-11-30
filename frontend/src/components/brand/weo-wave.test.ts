import { test } from "node:test";
import assert from "node:assert/strict";
import { wavePath, LOOP_COUNT } from "./weo-wave.ts";

test("logo path starts and ends on the baseline", () => {
  const d = wavePath();
  assert.match(d, /^M292 798/);
  assert.match(d, /H1308$/);
  assert.equal(d.match(/A/g)?.length, LOOP_COUNT + 2);
});

test("flattened loops clamp to the lead-in arcs instead of inverting", () => {
  const flat = wavePath(Array(LOOP_COUNT).fill(0));
  const ys = [...flat.matchAll(/V([\d.]+)/g)].map((m) => Number(m[1]));
  ys.slice(0, LOOP_COUNT).forEach((y, i) => assert.equal(y, i % 2 === 0 ? 846 : 750));
});

test("no NaN for short or empty scale arrays", () => {
  assert.doesNotMatch(wavePath([]), /NaN/);
});
