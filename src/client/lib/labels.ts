import type { Settings } from "../../shared/types";

export const WEAPON_RULES: { v: Settings["weapon"]; label: string; desc: string }[] = [
  { v: "none", label: "不随机", desc: "武器位只显示占位，各自用自己的武器" },
  { v: "random", label: "纯随机", desc: "每个位置从全部武器里独立随机，完全看脸" },
  { v: "special", label: "大招统一", desc: "同队武器的特殊武器相同" },
  { v: "sub", label: "副武器统一", desc: "同队武器的次要武器相同" },
  { v: "main", label: "主武器统一", desc: "同队使用同一款主武器（不同涂装）" },
];
export const MODE_RULES: { v: Settings["mode"]; label: string }[] = [
  { v: "random", label: "随机" },
  { v: "fixed", label: "固定" },
];
export const MAP_RULES: { v: Settings["map"]; label: string; desc: string }[] = [
  { v: "none", label: "不随机", desc: "不抽地图，大家在游戏里自己选" },
  { v: "random", label: "纯随机", desc: "每局从全部地图里独立随机，可能重复" },
  { v: "norepeat", label: "不重复", desc: "抽过的地图变灰，全部抽完才开始新一轮；房主可以在页面底部的地图池里提前划掉不想玩的图，也可以一键重置" },
];
export const TASK_RULES: { v: Settings["task"]; label: string; desc: string }[] = [
  { v: "none", label: "无任务", desc: "" },
  { v: "all", label: "所有人", desc: "每个位置附带一条公开任务" },
  { v: "undercover", label: "仅卧底", desc: "只有卧底拿到一条秘密任务" },
];
export const UNDERCOVER_RULES: { v: Settings["undercover"]; label: string; desc: string }[] = [
  { v: "none", label: "无卧底", desc: "" },
  { v: "one", label: "全场一个", desc: "所有对战玩家中抽一名卧底" },
  { v: "each", label: "两边各一", desc: "每队各抽一名卧底" },
];
export const SPECTATE_RULES: { v: Settings["spectate"]; label: string; desc: string }[] = [
  { v: "visible", label: "观战能看到", desc: "本局没入座的人能直接看到卧底是谁（以及秘密任务）" },
  { v: "hidden", label: "观战看不到", desc: "观战的人和大家一样，公布时才知道卧底" },
];
export const TEAM_SIZES: { v: Settings["teamSize"]; label: string }[] = [
  { v: 0, label: "自动" },
  { v: 1, label: "1v1" },
  { v: 2, label: "2v2" },
  { v: 3, label: "3v3" },
  { v: 4, label: "4v4" },
];

export function rulesSummary(s: Settings, modeName: (id: Settings["fixedMode"]) => string): string[] {
  const out = [WEAPON_RULES.find((x) => x.v === s.weapon)!.label];
  out.push(s.mode === "fixed" ? `固定${modeName(s.fixedMode)}` : "模式随机");
  out.push(s.map === "none" ? "自选地图" : s.map === "random" ? "地图纯随机" : "地图不重复");
  if (s.task !== "none") out.push(s.task === "all" ? "全员任务" : "卧底任务");
  if (s.undercover !== "none") out.push(s.undercover === "one" ? "卧底×1" : "卧底各1");
  if (s.undercover !== "none" && s.spectate === "hidden") out.push("观战不可见卧底");
  if (s.teamSize) out.push(`${s.teamSize}v${s.teamSize}`);
  return out;
}
