import type { ModeId } from "./data";
import { TASKS as LEGACY_TEXTS } from "./data.gen";

/**
 * Task catalog. Ids are stable (rooms store them), so never renumber: add new ids,
 * and switch tasks off with `on: false` instead of deleting them.
 */
export interface Task {
  id: string;
  /** null = any mode */
  mode: ModeId | null;
  title: string | null;
  /** Difficulty 1–3 */
  stars: 1 | 2 | 3 | null;
  text: string;
  on: boolean;
  /** "Extra" task: carries two more tasks with it */
  extra?: boolean;
}

const t = (id: string, mode: ModeId | null, title: string, stars: 1 | 2 | 3, text: string): Task =>
  ({ id, mode, title, stars, text, on: true });

/** 鱿鱼杀 Squid Kill 1.0CA（鱿鱼杀开发组）— curated set */
const SQUID_KILL: Task[] = [
  // 全模式
  t("g1", null, "杀献惜命", 1, "每条命击杀不能超过1人，助攻不算"),
  t("g2", null, "蓄势不发", 1, "满格保持60秒不使用大招"),
  t("g3", null, "我来支援", 2, "复活跳队友并且死于敌方蹲跳点击杀5次"),
  t("g4", null, "按兵不动", 2, "潜伏达25秒期间不可移动"),
  t("g5", null, "兼爱非攻", 2, "开局1分钟不可击杀、助攻以及死亡"),
  t("g6", null, "终场冲刺", 3, "剩余1分钟累计死亡6次（加时算在1分钟内）"),
  t("g7", null, "认准你了", 3, "本局只可以击杀同一个敌人，其他助攻不算"),
  t("g8", null, "副武器大师", 3, "仅使用副武器击杀5人以上，主武器和大招不可杀敌"),
  // zones
  t("z1", "zones", "养精蓄锐", 1, "开局30秒内不可以涂区域"),
  t("z2", "zones", "中立单位", 1, "区域僵持时不可对区域内进行涂地"),
  t("z3", "zones", "坚守阵地？", 1, "死在区域内4次"),
  t("z4", "zones", "点到为止", 1, "我方区域占领时不可击杀敌人"),
  t("z5", "zones", "副武器？主武器！", 2, "副武器击杀区域内敌人3次"),
  t("z6", "zones", "区域绞肉机", 3, "区域内累积鱿鱼滚行5次"),
  // rainmaker
  t("r1", "rainmaker", "艺术就是爆炸", 1, "死于鱼虎防护罩2次"),
  t("r2", "rainmaker", "一个顶俩", 1, "队友拿鱼虎时不可攻击敌方，直到鱼虎死亡或放置检查点"),
  t("r3", "rainmaker", "极致操作", 2, "鱼虎连续鱿鱼滚行2次"),
  t("r4", "rainmaker", "在劫难逃", 2, "死于敌方鱼炮击杀4次"),
  t("r5", "rainmaker", "极度专一", 3, "仅使用鱼虎杀敌，其他武器仅用于涂地"),
  t("r6", "rainmaker", "顶天立地", 3, "拿鱼不潜墨20秒"),
  // clams
  t("c1", "clams", "害怕关注", 1, "保存7个蛤蜊不合成，持续30秒"),
  t("c2", "clams", "顶级失误", 1, "篮筐下大蛤蜊投篮失误1次"),
  t("c3", "clams", "还你自由", 2, "连续丢出场外3个小蛤蜊"),
  t("c4", "clams", "纰点醒事", 2, "合成大蛤蜊后丢掉，让大蛤蜊自己消失完成3次"),
  t("c5", "clams", "吝啬鬼", 3, "整局不可以丢小蛤蜊"),
  t("c6", "clams", "你行你上", 3, "将大蛤蜊投给队友，队友成功捡起3次"),
  // tower
  t("t1", "tower", "害怕孤单", 1, "和队友2人一起站塔，持续10秒"),
  t("t2", "tower", "自己人别开枪", 1, "自己不在塔上的情况下，被塔楼上的敌人累积击杀5次"),
  t("t3", "tower", "仰卧起坐", 2, "站塔后1秒内下塔，累积完成4次"),
  t("t4", "tower", "人在塔在", 2, "在塔上死亡5次"),
  t("t5", "tower", "恐高症", 3, "站塔次数最多2次"),
  t("t6", "tower", "临阵脱逃", 3, "刚到达敌方任意检查点时下塔，累积完成3次"),
];

const m = (id: string, mode: ModeId, text: string): Task => ({ id, mode, title: null, stars: null, text, on: true });

/** Old tasks 34 and 36 used to list one rule per mode; now split into per-mode tasks. */
const LEGACY_SPLIT: Task[] = [
  // old-34
  m("old-34-t", "tower", "不能击杀塔上的人"),
  m("old-34-z", "zones", "区域被确保期间不能杀人"),
  m("old-34-r", "rainmaker", "不能击杀拿鱼虎的人"),
  m("old-34-c", "clams", "不能击杀身上有4个以上小蛤蜊的人"),
  // old-36
  m("old-36-t", "tower", "塔上有敌人时只能击杀塔上的人，塔上没有敌人时可以自由击杀"),
  m("old-36-z", "zones", "区域内有敌人时只能击杀区域内的人，区域内没有敌人时可以自由击杀"),
  m("old-36-r", "rainmaker", "敌人拿着鱼虎时只能击杀拿鱼虎的人，其他时候可以自由击杀"),
  m("old-36-c", "clams", "有敌人身上带着4个以上小蛤蜊时只能击杀这些人，没有时可以自由击杀"),
];

/**
 * The previous project's task list, numbered from 1 (ids old-1 … old-96).
 * Only the numbers in LEGACY_ON are switched on.
 */
const LEGACY_ON = new Set<number>([7, 8, 12, 19]);
/** Reworded old tasks */
const LEGACY_EDIT: Record<number, string> = {
  19: "每次死亡必须跳最前线的队友",
};
const EXTRA_PREFIX = "恭喜你踩到狗屎了：";
const LEGACY: Task[] = LEGACY_TEXTS.map((text, i) => ({
  id: `old-${i + 1}`,
  mode: null,
  title: null,
  stars: null,
  text: LEGACY_EDIT[i + 1] ?? text,
  on: LEGACY_ON.has(i + 1),
  extra: text.startsWith(EXTRA_PREFIX) || undefined,
}));

export const ALL_TASKS: Task[] = [...SQUID_KILL, ...LEGACY_SPLIT, ...LEGACY];
export const TASK_BY_ID = new Map(ALL_TASKS.map((x) => [x.id, x]));
/** Tasks that can be drawn in a round of `mode` */
export const tasksFor = (mode: ModeId | null): Task[] =>
  ALL_TASKS.filter((x) => x.on && (x.mode === null || x.mode === mode));
