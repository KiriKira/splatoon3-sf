import type { ModeId } from "./data";

export type WeaponRule = "none" | "random" | "special" | "sub" | "main";
export type ModeRule = "random" | "fixed";
/** none = pick in game; random = independent draws; norepeat = bag without replacement */
export type MapRule = "none" | "random" | "norepeat";
export type TaskRule = "none" | "all" | "undercover";
export type UndercoverRule = "none" | "one" | "each";
/** Whether members who aren't playing this round can see who the undercover is */
export type SpectateRule = "hidden" | "visible";
/** Players per team; 0 = auto (follows online member count) */
export type TeamSize = 0 | 1 | 2 | 3 | 4;

export interface Settings {
  weapon: WeaponRule;
  mode: ModeRule;
  fixedMode: ModeId;
  map: MapRule;
  task: TaskRule;
  undercover: UndercoverRule;
  spectate: SpectateRule;
  teamSize: TeamSize;
}

export const DEFAULT_SETTINGS: Settings = {
  weapon: "random",
  mode: "random",
  fixedMode: "zones",
  map: "norepeat",
  task: "none",
  undercover: "none",
  spectate: "visible",
  teamSize: 4,
};

export const MAX_MEMBERS = 10;
export const MAX_PLAYERS = 8;
export const NAME_MAX = 12;

/** A task is a list of task ids (see tasks.ts): normally one, an "extra" task carries two more. */
export type TaskRef = string[];

export interface Slot {
  /** null when weapon rule is "none" (players bring their own) */
  weapon: string | null;
  /** Public task (task rule "all") */
  task: TaskRef | null;
  /** Member id seated here */
  member: string | null;
}

/** What the team shares under the unified rules, for the header chip */
export interface TeamTheme {
  kind: "special" | "sub" | "main";
  id: string;
}

export type Phase = "seating" | "playing" | "revealed";

export interface PublicRound {
  no: number;
  mode: ModeId;
  /** null when the map rule is "none" */
  map: string | null;
  settings: Settings;
  teams: [Slot[], Slot[]];
  themes: [TeamTheme | null, TeamTheme | null];
  phase: Phase;
  /** Undercover has been drawn (identity still hidden until reveal) */
  drawn: boolean;
  /** Filled only after reveal */
  reveal: { member: string; team: 0 | 1; task: TaskRef | null }[] | null;
  /** How many undercovers were drawn (0 before the draw) */
  ucCount: number;
  /** Members who have cast a vote for the undercover (not whom they voted for) */
  voted: string[];
  /** Votes each member has received so far (public while voting) */
  tally: Record<string, number>;
  /** Everyone's votes (voter → suspects), filled only after reveal */
  votes: Record<string, string[]> | null;
}

export interface MapPool {
  played: string[];
  banned: string[];
}

export interface PublicMember {
  id: string;
  name: string;
  online: boolean;
  joinedAt: number;
}

export interface PublicRoom {
  code: string;
  v: number;
  hostId: string;
  members: PublicMember[];
  settings: Settings;
  round: PublicRound | null;
  /** Recent rounds, newest first (mode + map), for the history strip */
  recent: { no: number; mode: ModeId; map: string | null }[];
  /** No-repeat map pool: maps already drawn this cycle, and maps the host struck out */
  mapPool: MapPool;
}

export interface YouInfo {
  id: string;
  isHost: boolean;
  /** Only set while the round is drawn and you are an undercover */
  undercover: { task: TaskRef | null } | null;
  /** Spectators, when the host allows it: who the undercovers are this round */
  spectate: { member: string; team: 0 | 1; task: TaskRef | null }[] | null;
  /** My own vote this round (only while voting is open) */
  vote: string[] | null;
}

export type ClientMsg =
  | { t: "hello"; token: string; name: string; force?: boolean }
  | { t: "rename"; name: string }
  | { t: "settings"; settings: Partial<Settings> }
  | { t: "next" }
  | { t: "reroll" }
  | { t: "claim"; team: 0 | 1; slot: number }
  | { t: "unclaim" }
  | { t: "clearSeat"; team: 0 | 1; slot: number }
  | { t: "draw" }
  | { t: "mapToggle"; map: string }
  | { t: "mapReset" }
  | { t: "reveal" }
  | { t: "vote"; targets: string[] }
  | { t: "kick"; member: string }
  | { t: "transfer"; member: string }
  | { t: "takeover" }
  | { t: "leave" }
  | { t: "ping" };

export type ClientEnvelope = ClientMsg & { id?: number };

export type ServerMsg =
  | { t: "state"; room: PublicRoom; you: YouInfo | null }
  | { t: "ack"; id: number; ok: boolean; err?: string }
  | { t: "kicked" }
  /** This device's member was taken over by a login with the same nickname elsewhere */
  | { t: "replaced" }
  | { t: "pong" };
