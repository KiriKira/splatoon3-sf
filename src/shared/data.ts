import { WEAPON_ROWS, SUB_NAMES, SPECIAL_NAMES, MAP_ROWS } from "./data.gen";
import { TASK_BY_ID } from "./tasks";

export interface Weapon {
  id: string;
  name: string;
  /** Weapon class, e.g. Shooter / Charger */
  cls: string;
  /** Main-weapon family: all variants share it (e.g. Shooter_Normal) */
  fam: string;
  sub: string;
  sp: string;
  range: number;
}

export const WEAPONS: Weapon[] = WEAPON_ROWS.map(([id, name, cls, fam, sub, sp, range]) => ({
  id, name, cls, fam, sub, sp, range,
}));
export const WEAPON_BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));

export const MODE_IDS = ["zones", "tower", "rainmaker", "clams"] as const;
export type ModeId = (typeof MODE_IDS)[number];
export const MODE_NAMES: Record<ModeId, string> = {
  zones: "真格区域",
  tower: "真格塔楼",
  rainmaker: "真格鱼虎",
  clams: "真格蛤蜊",
};
/** Short names used inside task texts */
export const MODE_SHORT: Record<ModeId, string> = {
  zones: "区域",
  tower: "塔楼",
  rainmaker: "鱼虎",
  clams: "蛤蜊",
};

export interface GameMap { id: string; name: string }
export const MAPS: GameMap[] = MAP_ROWS.map(([id, name]) => ({ id, name }));
export const MAP_BY_ID = new Map(MAPS.map((m) => [m.id, m]));

export { SUB_NAMES, SPECIAL_NAMES };

export const CLASS_NAMES: Record<string, string> = {
  Shooter: "射击枪",
  Blaster: "爆破枪",
  Roller: "滚筒",
  Brush: "笔刷",
  Charger: "狙击枪",
  Slosher: "泼桶",
  Spinner: "旋转枪",
  Maneuver: "双枪",
  Shelter: "伞",
  Stringer: "弓",
  Saber: "刮水刀",
};

/** Family display name = name of its first variant, trimmed of variant suffix where obvious. */
const famFirst = new Map<string, Weapon>();
for (const w of WEAPONS) if (!famFirst.has(w.fam)) famFirst.set(w.fam, w);
export function familyName(fam: string): string {
  return famFirst.get(fam)?.name ?? fam;
}

export const img = {
  weapon: (id: string) => `/img/weapons/${id}.webp`,
  map: (id: string) => `/img/maps/${id}.webp`,
  /** 640×360, for the round banner */
  mapLarge: (id: string) => `/img/maps-l/${id}.webp`,
  mode: (id: ModeId) => `/img/modes/${id}.webp`,
  sub: (id: string) => `/img/subspe/Wsb_${id}.webp`,
  sp: (id: string) => `/img/subspe/Wsp_${id}.webp`,
};

/** Every image URL the app may ever show — used to warm the offline cache. */
export function allImageUrls(): string[] {
  return [
    ...MODE_IDS.map(img.mode),
    ...MAPS.map((m) => img.map(m.id)),
    ...Object.keys(SUB_NAMES).map(img.sub),
    ...Object.keys(SPECIAL_NAMES).map(img.sp),
    ...WEAPONS.map((w) => img.weapon(w.id)),
  ];
}

/**
 * Some tasks list one rule per mode separated by "/" ("塔楼…/区域…/鱼虎…/蛤蜊…").
 * Keep only the rule for the current mode.
 */
export function taskText(id: string, mode: ModeId | null): string {
  const t = TASK_BY_ID.get(id)?.text ?? "";
  if (!mode || !t.includes("/")) return t;
  const parts = t.split("/");
  const shorts = Object.values(MODE_SHORT);
  if (!parts.every((p) => shorts.some((s) => p.startsWith(s)))) return t;
  return parts.find((p) => p.startsWith(MODE_SHORT[mode])) ?? t;
}

export interface TaskView { title: string | null; stars: number | null; text: string }

/** One-line form: "标题：内容" */
export const taskLine = (v: TaskView | null): string | null => (v ? (v.title ? `${v.title}：${v.text}` : v.text) : null);

/** A task reference (main task + optional extra ones) ready for display. */
export function taskView(ref: string[] | null | undefined, mode: ModeId | null): TaskView | null {
  if (!ref?.length) return null;
  const [first, ...rest] = ref;
  const t = TASK_BY_ID.get(first);
  if (!t) return null;
  return {
    title: t.title,
    stars: t.stars,
    text: taskText(first, mode) + rest.map((i) => taskText(i, mode)).join("；"),
  };
}
