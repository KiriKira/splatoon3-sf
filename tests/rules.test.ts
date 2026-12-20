// Run: npm test   (statistical sanity checks for the round generator)
import { test } from "node:test";
import assert from "node:assert/strict";
import { WEAPON_BY_ID, WEAPONS } from "../src/shared/data";
import { emptyHistory, generateRound, pushHistory, type History } from "../src/shared/rules";
import { DEFAULT_SETTINGS, type Settings } from "../src/shared/types";

function run(settings: Partial<Settings>, rounds: number, online = 8) {
  let h: History = emptyHistory();
  const out = [];
  for (let i = 0; i < rounds; i++) {
    const g = generateRound({ ...DEFAULT_SETTINGS, ...settings }, h, online, Math.random);
    h = pushHistory(h, g.entry);
    out.push(g);
  }
  return out;
}

test("random mode never repeats three times and rarely twice", () => {
  const rs = run({}, 3000);
  let doubles = 0;
  for (let i = 2; i < rs.length; i++) {
    assert.ok(!(rs[i].mode === rs[i - 1].mode && rs[i].mode === rs[i - 2].mode), "three in a row");
    if (rs[i].mode === rs[i - 1].mode) doubles++;
  }
  const rate = doubles / rs.length;
  assert.ok(rate < 0.08, `double rate ${rate}`);
  const counts = new Map<string, number>();
  for (const r of rs) counts.set(r.mode, (counts.get(r.mode) ?? 0) + 1);
  for (const [, c] of counts) assert.ok(c > rs.length * 0.18, "modes roughly balanced");
});

test("maps avoid the last four rounds almost always", () => {
  const rs = run({}, 2000);
  let hits = 0;
  for (let i = 4; i < rs.length; i++) if (rs.slice(i - 4, i).some((r) => r.map === rs[i].map)) hits++;
  assert.ok(hits / rs.length < 0.02, `recent map rate ${hits / rs.length}`);
});

test("pure random: 8 independent draws, every weapon reachable", () => {
  const rs = run({ weapon: "random" }, 2000);
  const seen = new Set<string>();
  let dupRounds = 0;
  for (const r of rs) {
    const ids = r.teams.flat().map((s) => s.weapon!);
    assert.equal(ids.length, 8);
    ids.forEach((x) => seen.add(x));
    if (new Set(ids).size < 8) dupRounds++;
  }
  assert.equal(seen.size, WEAPONS.length);
  // With 174 weapons, P(some repeat among 8) ≈ 15% — repeats must be possible.
  assert.ok(dupRounds > 0 && dupRounds / rs.length < 0.3, `dup rate ${dupRounds / rs.length}`);
});

for (const kind of ["special", "sub"] as const) {
  test(`${kind} unified: same ${kind} within each team, distinct weapons`, () => {
    for (const r of run({ weapon: kind }, 300)) {
      for (const [t, team] of r.teams.entries()) {
        const ws = team.map((s) => WEAPON_BY_ID.get(s.weapon!)!);
        const key = kind === "special" ? "sp" : "sub";
        assert.equal(new Set(ws.map((w) => w[key])).size, 1);
        assert.equal(ws[0][key], r.themes[t]!.id);
        assert.equal(new Set(ws.map((w) => w.id)).size, ws.length);
      }
    }
  });
}

test("main unified: same family within each team", () => {
  for (const r of run({ weapon: "main" }, 300)) {
    for (const team of r.teams) assert.equal(new Set(team.map((s) => WEAPON_BY_ID.get(s.weapon!)!.fam)).size, 1);
  }
});

test("none: placeholders, auto team sizes", () => {
  const [r] = run({ weapon: "none" }, 1, 5);
  assert.deepEqual(r.teams.map((t) => t.length), [3, 2]);
  assert.ok(r.teams.flat().every((s) => s.weapon === null));
});

test("tasks for all: one per slot, all distinct", () => {
  for (const r of run({ task: "all" }, 200)) {
    const all = r.teams.flat().flatMap((s) => s.task!);
    assert.equal(new Set(all).size, all.length);
  }
});

test("fixed mode is respected", () => {
  assert.ok(run({ mode: "fixed", fixedMode: "clams" }, 50).every((r) => r.mode === "clams"));
});

test("data sanity", () => {
  assert.equal(WEAPONS.length, 174);
});
