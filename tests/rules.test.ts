// Run: npm test   (statistical sanity checks for the round generator)
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAPS, WEAPON_BY_ID, WEAPONS } from "../src/shared/data";
import { emptyHistory, emptyMapPool, generateRound, pickMap, pushHistory, toggleMap, type History } from "../src/shared/rules";
import type { MapPool } from "../src/shared/types";
import { ALL_TASKS, TASK_BY_ID } from "../src/shared/tasks";
import { DEFAULT_SETTINGS, type Settings } from "../src/shared/types";

function run(settings: Partial<Settings>, rounds: number, online = 8, pool: MapPool = emptyMapPool()) {
  let h: History = emptyHistory();
  const out = [];
  for (let i = 0; i < rounds; i++) {
    const g = generateRound({ ...DEFAULT_SETTINGS, ...settings }, h, online, Math.random, pool);
    h = pushHistory(h, g.entry);
    pool = g.mapPool;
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

test("no-repeat maps: each cycle uses every map exactly once", () => {
  const rs = run({ map: "norepeat" }, MAPS.length * 3);
  for (let c = 0; c < 3; c++) {
    const cycle = rs.slice(c * MAPS.length, (c + 1) * MAPS.length).map((r) => r.map);
    assert.equal(new Set(cycle).size, MAPS.length, `cycle ${c}`);
  }
});

test("no-repeat maps: host strikes are never drawn and survive new cycles", () => {
  let pool = emptyMapPool();
  const struck = MAPS.slice(0, 5).map((m) => m.id);
  for (const id of struck) pool = toggleMap(pool, id);
  const rs = run({ map: "norepeat" }, (MAPS.length - 5) * 3, 8, pool);
  assert.ok(rs.every((r) => !struck.includes(r.map!)));
  assert.equal(new Set(rs.slice(0, MAPS.length - 5).map((r) => r.map)).size, MAPS.length - 5);
});

test("map toggle: played → back in pool; banned → back; free → banned", () => {
  let pool: MapPool = { played: ["A"], banned: ["B"] };
  assert.deepEqual(toggleMap(pool, "A"), { played: [], banned: ["B"] });
  assert.deepEqual(toggleMap(pool, "B"), { played: ["A"], banned: [] });
  assert.deepEqual(toggleMap(pool, "C"), { played: ["A"], banned: ["B", "C"] });
});

test("reroll avoids the map it replaces when possible", () => {
  for (let i = 0; i < 200; i++) {
    const first = pickMap("norepeat", emptyMapPool(), Math.random);
    const again = pickMap("norepeat", emptyMapPool(), Math.random, first.map);
    assert.notEqual(again.map, first.map);
  }
});

test("map rule none gives no map; random can repeat", () => {
  assert.ok(run({ map: "none" }, 5).every((r) => r.map === null));
  const rs = run({ map: "random" }, 300);
  assert.ok(rs.some((r, i) => i > 0 && r.map === rs[i - 1].map) || new Set(rs.map((r) => r.map)).size === MAPS.length);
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
  const [r] = run({ weapon: "none", teamSize: 0 }, 1, 5);
  assert.deepEqual(r.teams.map((t) => t.length), [3, 2]);
  assert.ok(r.teams.flat().every((s) => s.weapon === null));
});

test("tasks for all: one per slot, all distinct", () => {
  for (const r of run({ task: "all" }, 200)) {
    const all = r.teams.flat().flatMap((s) => s.task!);
    assert.equal(all.length, 8);
    assert.equal(new Set(all).size, all.length);
    // Only enabled tasks, and mode-specific ones only in their own mode.
    for (const id of all) {
      const t = TASK_BY_ID.get(id)!;
      assert.ok(t.on, `disabled task ${id}`);
      assert.ok(t.mode === null || t.mode === r.mode, `${id} (${t.mode}) in ${r.mode}`);
    }
  }
});

test("task catalog: ids unique, 32 curated + 4 old + 8 split tasks on", () => {
  assert.equal(new Set(ALL_TASKS.map((t) => t.id)).size, ALL_TASKS.length);
  assert.equal(ALL_TASKS.filter((t) => t.on).length, 44);
  assert.deepEqual(ALL_TASKS.filter((t) => t.on && /^old-\d+$/.test(t.id)).map((t) => t.id), ["old-7", "old-8", "old-12", "old-19"]);
  assert.equal(TASK_BY_ID.get("old-19")!.text, "每次死亡必须跳最前线的队友");
  // Every mode gets exactly 2 split tasks (one from old 34, one from old 36).
  for (const mode of ["zones", "tower", "rainmaker", "clams"]) {
    assert.equal(ALL_TASKS.filter((t) => t.on && t.id.startsWith("old-3") && t.mode === mode).length, 2);
  }
  assert.equal(ALL_TASKS.filter((t) => /^old-\d+$/.test(t.id)).length, 96);
});

test("fixed mode is respected", () => {
  assert.ok(run({ mode: "fixed", fixedMode: "clams" }, 50).every((r) => r.mode === "clams"));
});

test("data sanity", () => {
  assert.equal(WEAPONS.length, 174);
  // 25 battle stages; Salmon Run–only stages (Vss_Manbou / 蛮颓大巨蛋) must not appear.
  assert.equal(MAPS.length, 25);
  assert.ok(!MAPS.some((m) => m.id === "Vss_Manbou"));
});

test("default team size is 4v4 regardless of headcount", () => {
  const [r] = run({}, 1, 5);
  assert.deepEqual(r.teams.map((t) => t.length), [4, 4]);
});
