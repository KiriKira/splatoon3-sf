/**
 * Round generator. Pure functions; the Durable Object owns the RNG and history.
 *
 * "Random but pleasant": every pick is weighted by how recently the thing was
 * seen, so repeats are possible but rare, and a few hard rules keep rounds sane
 * (never the same mode three times in a row, no team with three chargers, …).
 */
import { MAPS, MODE_IDS, WEAPONS, type ModeId, type Weapon } from "./data";
import { tasksFor } from "./tasks";
import type { MapPool, Settings, Slot, TaskRef, TeamTheme } from "./types";

export type Rng = () => number;

export interface History {
  modes: ModeId[]; // newest last
  maps: (string | null)[];
  weapons: string[][]; // one array per round
  themes: string[][]; // e.g. "special:SpBlower", "main:Shooter_Normal"
  tasks: string[][];
  undercovers: string[][];
}

export const emptyHistory = (): History => ({
  modes: [], maps: [], weapons: [], themes: [], tasks: [], undercovers: [],
});

const CAP = { modes: 12, maps: 12, weapons: 3, themes: 4, tasks: 3, undercovers: 3 } as const;

export function pushHistory(h: History, e: HistoryEntry): History {
  const push = <T>(arr: T[], v: T, cap: number) => [...arr, v].slice(-cap);
  return {
    modes: push(h.modes, e.mode, CAP.modes),
    maps: push(h.maps, e.map, CAP.maps),
    weapons: push(h.weapons, e.weapons, CAP.weapons),
    themes: push(h.themes, e.themes, CAP.themes),
    tasks: push(h.tasks, e.tasks, CAP.tasks),
    undercovers: h.undercovers,
  };
}

export function pushUndercovers(h: History, ids: string[]): History {
  return { ...h, undercovers: [...h.undercovers, ids].slice(-CAP.undercovers) };
}

// ---------------------------------------------------------------- helpers

/** Rounds since `item` was last seen in a flat newest-last list (1 = last round). */
function sinceFlat<T>(list: T[], item: T): number {
  const i = list.lastIndexOf(item);
  return i < 0 ? Infinity : list.length - i;
}

/** Same, for per-round arrays. */
function sinceNested<T>(rounds: T[][], item: T): number {
  for (let k = rounds.length - 1; k >= 0; k--) if (rounds[k].includes(item)) return rounds.length - k;
  return Infinity;
}

export function weightedPick<T>(items: readonly T[], weight: (t: T) => number, rng: Rng): T | undefined {
  let total = 0;
  const ws = items.map((t) => {
    const w = Math.max(0, weight(t));
    total += w;
    return w;
  });
  if (total <= 0) return undefined;
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- modes & maps

export function pickMode(h: History, rng: Rng): ModeId {
  const [last2, last] = h.modes.slice(-2);
  return weightedPick(MODE_IDS, (m) => {
    if (h.modes.length >= 2 && m === last && m === last2) return 0; // never three in a row
    const s = sinceFlat(h.modes, m);
    if (s === 1) return 0.12;
    if (s === 2) return 0.55;
    if (s === 3) return 0.85;
    return s === Infinity ? 1.15 : 1;
  }, rng)!;
}

export const emptyMapPool = (): MapPool => ({ played: [], banned: [] });

/**
 * Pick the round's map.
 * - random: independent uniform draw.
 * - norepeat: draw without replacement from maps neither played nor struck out;
 *   once every map is used, start a new cycle (host strikes stay).
 * `avoid` (used by reroll) is skipped when there is any alternative.
 */
export function pickMap(rule: Settings["map"], pool: MapPool, rng: Rng, avoid: string | null = null): { map: string | null; pool: MapPool } {
  if (rule === "none") return { map: null, pool };
  const uniform = (ids: string[]) => {
    const c = avoid && ids.length > 1 ? ids.filter((x) => x !== avoid) : ids;
    return c[Math.floor(rng() * c.length)];
  };
  const all = MAPS.map((m) => m.id);
  if (rule === "random") return { map: uniform(all), pool };
  const banned = new Set(pool.banned);
  let played = pool.played;
  let avail = all.filter((id) => !banned.has(id) && !played.includes(id));
  if (!avail.length) {
    played = [];
    avail = all.filter((id) => !banned.has(id));
  }
  if (!avail.length) avail = all;
  const map = uniform(avail);
  return { map, pool: { played: [...played, map], banned: pool.banned } };
}

export function toggleMap(pool: MapPool, id: string): MapPool {
  if (pool.played.includes(id)) return { ...pool, played: pool.played.filter((x) => x !== id) };
  if (pool.banned.includes(id)) return { ...pool, banned: pool.banned.filter((x) => x !== id) };
  return { ...pool, banned: [...pool.banned, id] };
}

// ---------------------------------------------------------------- weapons

const BACKLINE_RANGE = 20;
const isBackline = (w: Weapon) => w.range >= BACKLINE_RANGE;

function weaponRecency(h: History, id: string): number {
  const s = sinceNested(h.weapons, id);
  if (s === 1) return 0.06;
  if (s === 2) return 0.35;
  if (s === 3) return 0.7;
  return 1;
}

interface PickCtx {
  team: Weapon[];
  taken: Set<string>;
  takenFam: Set<string>;
}

/**
 * Pick one weapon for a team from `pool`. Hard rules are relaxed step by step
 * when the pool cannot satisfy them (small unified pools).
 */
function pickWeapon(pool: Weapon[], ctx: PickCtx, h: History, rng: Rng, strict: number): Weapon | undefined {
  const clsCount = (c: string) => ctx.team.filter((w) => w.cls === c).length;
  const back = ctx.team.filter(isBackline).length;
  const teamFams = new Set(ctx.team.map((w) => w.fam));
  const levels: ((w: Weapon) => boolean)[] = [
    (w) => !ctx.taken.has(w.id) && !ctx.takenFam.has(w.fam) && clsCount(w.cls) < 2 && (!isBackline(w) || back < 2),
    (w) => !ctx.taken.has(w.id) && !teamFams.has(w.fam) && clsCount(w.cls) < 2,
    (w) => !ctx.taken.has(w.id) && !teamFams.has(w.fam),
    (w) => !ctx.taken.has(w.id),
    (w) => !ctx.team.some((x) => x.id === w.id), // other team may share, own team never
    () => true,
  ];
  for (let lv = Math.min(strict, levels.length - 1); lv < levels.length; lv++) {
    const cands = pool.filter(levels[lv]);
    const w = weightedPick(cands, (x) => weaponRecency(h, x.id), rng);
    if (w) return w;
  }
  return undefined;
}

function fillTeam(pool: Weapon[], size: number, ctx: PickCtx, h: History, rng: Rng, strict = 0): Weapon[] {
  const team: Weapon[] = [];
  const local: PickCtx = { team, taken: ctx.taken, takenFam: ctx.takenFam };
  for (let i = 0; i < size; i++) {
    const w = pickWeapon(pool, local, h, rng, strict);
    if (!w) break;
    team.push(w);
    ctx.taken.add(w.id);
    ctx.takenFam.add(w.fam);
  }
  return team;
}

function themeKey(t: TeamTheme) {
  return `${t.kind}:${t.id}`;
}

function themeWeight(h: History, key: string, otherTeam: string | null) {
  const s = sinceNested(h.themes, key);
  let w = s === 1 ? 0.08 : s === 2 ? 0.4 : s === 3 ? 0.75 : 1;
  if (otherTeam === key) w *= 0.7; // allowed, just a little less likely than a fresh theme
  return w;
}

function pickTheme(kind: "special" | "sub" | "main", size: number, h: History, other: string | null, rng: Rng): TeamTheme {
  const groups = new Map<string, number>();
  for (const w of WEAPONS) {
    const id = kind === "special" ? w.sp : kind === "sub" ? w.sub : w.fam;
    groups.set(id, (groups.get(id) ?? 0) + 1);
  }
  // Unified sub/special: need enough distinct weapons; main families are filled by repeats.
  const ids = [...groups.keys()].filter((id) => kind === "main" || groups.get(id)! >= size);
  const id = weightedPick(ids, (x) => themeWeight(h, `${kind}:${x}`, other), rng)!;
  return { kind, id };
}

/** Variants of one main weapon: distinct kits first, then repeat to fill the team. */
function familyTeam(fam: string, size: number, h: History, rng: Rng): Weapon[] {
  const variants = WEAPONS.filter((w) => w.fam === fam);
  const seenKit = new Set<string>();
  const distinct: Weapon[] = [];
  const dupes: Weapon[] = [];
  for (const w of shuffle(variants, rng)) {
    const kit = `${w.sub}|${w.sp}`;
    (seenKit.has(kit) ? dupes : distinct).push(w);
    seenKit.add(kit);
  }
  const order = [...distinct.sort((a, b) => weaponRecency(h, b.id) - weaponRecency(h, a.id)), ...dupes];
  return Array.from({ length: size }, (_, i) => order[i % order.length]);
}

export interface WeaponsResult {
  teams: [(string | null)[], (string | null)[]];
  themes: [TeamTheme | null, TeamTheme | null];
}

export function rollWeapons(rule: Settings["weapon"], sizes: [number, number], h: History, rng: Rng): WeaponsResult {
  if (rule === "none") {
    return { teams: [Array(sizes[0]).fill(null), Array(sizes[1]).fill(null)], themes: [null, null] };
  }
  const ctx: PickCtx = { team: [], taken: new Set(), takenFam: new Set() };
  if (rule === "random") {
    // Pure random means pure random: every slot is an independent uniform draw (repeats allowed).
    const draw = (n: number) => Array.from({ length: n }, () => WEAPONS[Math.floor(rng() * WEAPONS.length)].id);
    return { teams: [draw(sizes[0]), draw(sizes[1])], themes: [null, null] };
  }

  const kind = rule === "special" ? "special" : rule === "sub" ? "sub" : "main";
  const ta = pickTheme(kind, sizes[0], h, null, rng);
  const tb = pickTheme(kind, sizes[1], h, themeKey(ta), rng);
  const teamFor = (t: TeamTheme, size: number): Weapon[] => {
    if (kind === "main") return familyTeam(t.id, size, h, rng);
    const pool = WEAPONS.filter((w) => (kind === "special" ? w.sp : w.sub) === t.id);
    // Inside a unified pool, families may repeat across teams; within a team prefer variety.
    return fillTeam(pool, size, { team: [], taken: ctx.taken, takenFam: new Set() }, h, rng, 1);
  };
  const a = teamFor(ta, sizes[0]);
  const b = teamFor(tb, sizes[1]);
  return { teams: [a.map((w) => w.id), b.map((w) => w.id)], themes: [ta, tb] };
}

// ---------------------------------------------------------------- tasks

/**
 * Pick `n` distinct tasks for `mode` (tasks for any mode plus that mode's own),
 * avoiding `exclude` and recently used ones. Returns nulls if no task is enabled.
 */
export function rollTasks(n: number, mode: ModeId, h: History, rng: Rng, exclude: Set<string> = new Set()): (TaskRef | null)[] {
  const pool = tasksFor(mode);
  const extra = new Set(pool.filter((t) => t.extra).map((t) => t.id));
  const ids = pool.map((t) => t.id);
  const used = new Set(exclude);
  const recency = (id: string) => {
    const s = sinceNested(h.tasks, id);
    return s === 1 ? 0.03 : s === 2 ? 0.25 : s === 3 ? 0.6 : 1;
  };
  const pickOne = (allowExtra: boolean): string | null => {
    const ok = (id: string) => allowExtra || !extra.has(id);
    const id = weightedPick(ids.filter((id) => !used.has(id) && ok(id)), recency, rng) ?? weightedPick(ids.filter(ok), () => 1, rng);
    if (id) used.add(id);
    return id ?? null;
  };
  const out: (TaskRef | null)[] = [];
  for (let k = 0; k < n; k++) {
    const id = pickOne(true);
    if (!id) out.push(null);
    else if (!extra.has(id)) out.push([id]);
    else out.push([id, pickOne(false), pickOne(false)].filter((x): x is string => !!x));
  }
  return out;
}

// ---------------------------------------------------------------- team sizes & undercover

export function teamSizes(setting: Settings["teamSize"], online: number): [number, number] {
  if (setting > 0) return [setting, setting];
  const n = Math.max(2, Math.min(8, online));
  return [Math.ceil(n / 2), Math.floor(n / 2)];
}

/** Draw undercover member(s) from seated players; avoid repeating last round's undercover. */
export function drawUndercover(
  rule: Settings["undercover"],
  teams: [Slot[], Slot[]],
  h: History,
  rng: Rng,
): { member: string; team: 0 | 1 }[] {
  const recent = (id: string) => {
    const s = sinceNested(h.undercovers, id);
    return s === 1 ? 0.2 : s === 2 ? 0.6 : 1;
  };
  const seated = (t: 0 | 1) => teams[t].filter((s) => s.member).map((s) => ({ member: s.member!, team: t }));
  if (rule === "one") {
    const all = [...seated(0), ...seated(1)];
    const pick = weightedPick(all, (x) => recent(x.member), rng);
    return pick ? [pick] : [];
  }
  if (rule === "each") {
    return ([0, 1] as const).flatMap((t) => {
      const pick = weightedPick(seated(t), (x) => recent(x.member), rng);
      return pick ? [pick] : [];
    });
  }
  return [];
}

// ---------------------------------------------------------------- whole round

export interface HistoryEntry {
  mode: ModeId;
  map: string | null;
  weapons: string[];
  themes: string[];
  tasks: string[];
}

export interface GeneratedRound {
  mode: ModeId;
  map: string | null;
  mapPool: MapPool;
  teams: [Slot[], Slot[]];
  themes: [TeamTheme | null, TeamTheme | null];
  entry: HistoryEntry;
}

export function generateRound(
  settings: Settings,
  h: History,
  online: number,
  rng: Rng,
  mapPool: MapPool = emptyMapPool(),
  avoidMap: string | null = null,
): GeneratedRound {
  const mode = settings.mode === "fixed" ? settings.fixedMode : pickMode(h, rng);
  const { map, pool } = pickMap(settings.map, mapPool, rng, avoidMap);
  const sizes = teamSizes(settings.teamSize, online);
  const wr = rollWeapons(settings.weapon, sizes, h, rng);
  const tasks = settings.task === "all" ? rollTasks(sizes[0] + sizes[1], mode, h, rng) : [];
  let ti = 0;
  const teams = wr.teams.map((ids) =>
    ids.map((weapon): Slot => ({ weapon, task: tasks[ti++] ?? null, member: null })),
  ) as [Slot[], Slot[]];
  return {
    mode,
    map,
    mapPool: pool,
    teams,
    themes: wr.themes,
    entry: {
      mode,
      map,
      weapons: wr.teams.flat().filter((x): x is string => !!x),
      themes: wr.themes.filter((t): t is TeamTheme => !!t).map(themeKey),
      tasks: tasks.flatMap((x) => x ?? []),
    },
  };
}
