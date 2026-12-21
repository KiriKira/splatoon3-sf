import { DurableObject } from "cloudflare:workers";
import { hashToken, statsStub } from "./stats";
import { MAP_BY_ID, MAPS, MODE_IDS, type ModeId } from "../shared/data";
import { TASK_BY_ID } from "../shared/tasks";
import {
  drawUndercover, emptyHistory, emptyMapPool, generateRound, pushHistory, pushUndercovers, rollTasks, toggleMap,
  type History, type HistoryEntry,
} from "../shared/rules";
import {
  DEFAULT_SETTINGS, MAX_MEMBERS, NAME_MAX,
  type ClientEnvelope, type ClientMsg, type MapPool, type PublicRoom, type PublicRound, type ServerMsg,
  type Settings, type TaskRef, type YouInfo,
} from "../shared/types";

interface Member {
  id: string;
  token: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
}

interface Secret { member: string; team: 0 | 1; task: TaskRef | null }

interface RoomState {
  code: string;
  createdAt: number;
  v: number;
  pendingHostToken: string | null;
  hostId: string | null;
  members: Member[];
  banned: string[];
  /** Tokens whose member was taken over by another device (same nickname) */
  replaced?: string[];
  settings: Settings;
  round: (Omit<PublicRound, "reveal" | "ucCount" | "voted" | "tally" | "votes"> & { secret: Secret[] | null; votes?: Record<string, string[]> }) | null;
  /** History as it was before the current round, so a reroll can replace it */
  prevHistory: History;
  history: History;
  recent: PublicRoom["recent"];
  mapPool: MapPool;
  /** Map pool as it was before the current round, so a reroll can put the map back */
  prevMapPool: MapPool;
}

interface Attachment { token: string; memberId: string | null; at: number }

/** Rooms are deleted this long after creation, whatever their activity */
export const ROOM_LIFETIME_MS = 7 * 24 * 3600 * 1000;
/** A member counts as online for this long after their last sign of life */
const ONLINE_GRACE_MS = 45_000;
/** Host can be taken over after being away this long */
const TAKEOVER_MS = 60_000;

const rng = () => {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] / 2 ** 32;
};

const randomId = (n = 8) => {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  for (const x of b) s += abc[x % abc.length];
  return s;
};

class ActionError extends Error {}
const fail = (msg: string): never => {
  throw new ActionError(msg);
};

export function cleanName(raw: unknown): string {
  const s = String(raw ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, NAME_MAX).join("");
}

function validSettings(cur: Settings, patch: Partial<Settings>): Settings {
  const s = { ...cur };
  const pick = <K extends keyof Settings>(k: K, allowed: readonly Settings[K][]) => {
    if (patch[k] !== undefined && allowed.includes(patch[k] as Settings[K])) s[k] = patch[k] as Settings[K];
  };
  pick("weapon", ["none", "random", "special", "sub", "main"]);
  pick("mode", ["random", "fixed"]);
  pick("fixedMode", MODE_IDS as unknown as ModeId[]);
  pick("map", ["none", "random", "norepeat"]);
  pick("task", ["none", "all", "undercover"]);
  pick("undercover", ["none", "one", "each"]);
  pick("spectate", ["hidden", "visible"]);
  pick("teamSize", [0, 1, 2, 3, 4]);
  // "Task: undercover only" needs an undercover; keep the two groups consistent.
  if (s.task === "undercover" && s.undercover === "none") {
    if (patch.undercover === "none") s.task = "none";
    else s.undercover = "one";
  }
  return s;
}

/** Nicknames are compared ignoring case and surrounding spaces. */
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Votes received per member */
function countVotes(votes: Record<string, string[]> | undefined): Record<string, number> {
  const n: Record<string, number> = {};
  for (const list of Object.values(votes ?? {})) for (const id of list) n[id] = (n[id] ?? 0) + 1;
  return n;
}

/** Does a settings change alter how the current round would be generated? */
function affectsRound(a: Settings, b: Settings): boolean {
  // Spectator visibility only changes who sees what, not the round itself.
  const norm = (x: Settings) => ({ ...x, fixedMode: x.mode === "fixed" ? x.fixedMode : null, spectate: null });
  return JSON.stringify(norm(a)) !== JSON.stringify(norm(b));
}

export class Room extends DurableObject<Env> {
  private s: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get<RoomState>("s")) ?? null;
      if (this.s) {
        // Rooms stored by an older version lack these fields.
        this.s.settings = { ...DEFAULT_SETTINGS, ...this.s.settings };
        // Drop map ids that are no longer in the data (e.g. the removed Salmon Run–only stage).
        const known = (p: MapPool | undefined): MapPool => ({
          played: (p?.played ?? []).filter((id) => MAP_BY_ID.has(id)),
          banned: (p?.banned ?? []).filter((id) => MAP_BY_ID.has(id)),
        });
        this.s.mapPool = known(this.s.mapPool);
        this.s.prevMapPool = known(this.s.prevMapPool);
        // Tasks used to be numeric indices; anything that isn't a known id is dropped.
        const ref = (x: unknown): TaskRef | null =>
          Array.isArray(x) && x.length && x.every((id) => typeof id === "string" && TASK_BY_ID.has(id)) ? (x as TaskRef) : null;
        for (const h of [this.s.history, this.s.prevHistory]) h.tasks = h.tasks.map((r) => (ref(r) ? r : []));
        const r = this.s.round;
        if (r) {
          for (const slot of r.teams.flat()) slot.task = ref(slot.task);
          if (r.secret) r.secret = r.secret.map((x) => ({ ...x, task: ref(x.task) }));
        }
      }
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ------------------------------------------------------------------ HTTP entry

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.split("/").pop();

    if (path === "init" && req.method === "POST") {
      if (this.s) return new Response("exists", { status: 409 });
      const { code, token } = await req.json<{ code: string; token: string }>();
      this.s = {
        code, createdAt: Date.now(), v: 1, pendingHostToken: String(token), hostId: null,
        members: [], banned: [], settings: { ...DEFAULT_SETTINGS }, round: null,
        prevHistory: emptyHistory(), history: emptyHistory(), recent: [],
        mapPool: emptyMapPool(), prevMapPool: emptyMapPool(),
      };
      await this.persist();
      return Response.json({ code });
    }

    if (!this.s) return Response.json({ error: "notfound" }, { status: 404 });

    if (path === "ws") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ token: "", memberId: null, at: Date.now() } satisfies Attachment);
      return new Response(null, { status: 101, webSocket: client });
    }

    // Polling fallback for networks where WebSockets are blocked or flaky.
    if (path === "state") {
      const token = url.searchParams.get("token") ?? "";
      const m = this.memberByToken(token);
      if (m) {
        const wasOnline = this.isOnline(m);
        m.lastSeen = Date.now();
        if (!wasOnline) this.broadcast();
      }
      return Response.json(this.stateFor(token));
    }

    if (path === "action" && req.method === "POST") {
      const { token, msg } = await req.json<{ token: string; msg: ClientMsg }>();
      const res = await this.apply(String(token), msg, null);
      return Response.json({ ...res, state: this.stateFor(String(token)) });
    }

    return new Response("not found", { status: 404 });
  }

  // ------------------------------------------------------------------ WebSocket

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > 4096) return;
    let msg: ClientEnvelope;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment() as Attachment;
    if (msg.t === "ping") return this.send(ws, { t: "pong" });
    const token = msg.t === "hello" ? String(msg.token) : att.token;
    if (!token) return this.send(ws, { t: "ack", id: msg.id ?? 0, ok: false, err: "请先加入房间" });
    const res = await this.apply(token, msg, ws);
    if (msg.id) this.send(ws, { t: "ack", id: msg.id, ok: res.ok, err: res.err });
  }

  async webSocketClose(ws: WebSocket) {
    const att = ws.deserializeAttachment() as Attachment | null;
    const m = att?.memberId ? this.s?.members.find((x) => x.id === att.memberId) : null;
    if (m) m.lastSeen = Date.now() - ONLINE_GRACE_MS; // closed cleanly → offline right away
    try {
      ws.close();
    } catch {}
    this.broadcast(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    if (!this.s) return;
    const expiresAt = this.s.createdAt + ROOM_LIFETIME_MS;
    if (Date.now() < expiresAt) {
      await this.ctx.storage.setAlarm(expiresAt);
      return;
    }
    // Expired: wipe storage and drop connections; clients then see "room not found".
    this.s = null;
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.close(4004, "expired"); } catch {}
    }
  }

  // ------------------------------------------------------------------ core

  private async apply(token: string, msg: ClientMsg, ws: WebSocket | null): Promise<{ ok: boolean; err?: string }> {
    const s = this.s!;
    try {
      if (s.banned.includes(token)) {
        if (ws) this.send(ws, { t: "kicked" });
        fail("你已被房主移出房间");
      }
      if (s.replaced?.includes(token) && !(msg.t === "hello" && msg.force)) {
        if (ws) this.send(ws, { t: "replaced" });
        fail("你的昵称已在另一台设备登录");
      }
      if (msg.t === "hello") {
        const change = this.hello(token, msg.name, ws);
        if (change !== "data") {
          // A known member re-identifying (reconnect, tab back in front): no storage write.
          // Tell everyone only if they now show as online; otherwise just this socket.
          if (change === "presence") this.broadcast();
          else if (ws) this.send(ws, this.stateFor(token));
          return { ok: true };
        }
      } else {
        const me = this.memberByToken(token) ?? fail("请先加入房间");
        me.lastSeen = Date.now();
        this.act(me, msg);
      }
      s.v++;
      await this.persist();
      this.broadcast();
      return { ok: true };
    } catch (e) {
      if (e instanceof ActionError) return { ok: false, err: e.message };
      console.error(e);
      return { ok: false, err: "服务器出错了，请重试" };
    }
  }

  /** Returns what changed: "data" (needs saving), "presence" (came online), or "none". */
  private hello(token: string, rawName: string, ws: WebSocket | null): "data" | "presence" | "none" {
    const s = this.s!;
    const name = cleanName(rawName) || fail("请输入昵称");
    let me = this.memberByToken(token);
    let change: "data" | "presence" | "none" = me ? (this.isOnline(me) ? "none" : "presence") : "data";
    // Same nickname from another device: take that member over (seat, host role and all),
    // and send the old device to a "logged in elsewhere" screen.
    const twin = me ? null : s.members.find((m) => sameName(m.name, name));
    if (twin) {
      s.replaced = [...(s.replaced ?? []).filter((t) => t !== token), twin.token].slice(-50);
      for (const w of this.ctx.getWebSockets()) {
        const a = w.deserializeAttachment() as Attachment | null;
        if (a?.memberId === twin.id && w !== ws) {
          this.send(w, { t: "replaced" });
          try { w.close(4002, "replaced"); } catch {}
        }
      }
      twin.token = token;
      me = twin;
      change = "data";
    }
    if (s.replaced?.includes(token)) s.replaced = s.replaced.filter((t) => t !== token);
    if (!me) {
      if (s.members.length >= MAX_MEMBERS) this.pruneOne() || fail(`房间已满（最多 ${MAX_MEMBERS} 人）`);
      me = { id: randomId(6), token, name, joinedAt: Date.now(), lastSeen: Date.now() };
      s.members.push(me);
      this.track(async (st) => st.recordUser(await hashToken(token)));
      if (s.pendingHostToken === token || !s.hostId) {
        s.hostId = me.id;
        s.pendingHostToken = null;
      }
    }
    if (me.name !== name) change = "data";
    me.name = name;
    me.lastSeen = Date.now();
    if (ws) ws.serializeAttachment({ token, memberId: me.id, at: Date.now() } satisfies Attachment);
    return change;
  }

  /** Make room for a newcomer by dropping the longest-offline member who isn't seated. */
  private pruneOne(): boolean {
    const s = this.s!;
    const seated = new Set(s.round?.teams.flat().map((x) => x.member));
    const cands = s.members
      .filter((m) => m.id !== s.hostId && !this.isOnline(m) && !seated.has(m.id))
      .sort((a, b) => a.lastSeen - b.lastSeen);
    if (!cands.length) return false;
    s.members = s.members.filter((m) => m !== cands[0]);
    return true;
  }

  private act(me: Member, msg: ClientMsg) {
    const s = this.s!;
    const isHost = s.hostId === me.id;
    const hostOnly = () => isHost || fail("只有房主可以操作");
    const r = s.round;

    switch (msg.t) {
      case "rename": {
        const name = cleanName(msg.name) || fail("请输入昵称");
        if (s.members.some((m) => m !== me && sameName(m.name, name))) fail("这个昵称已经有人用了");
        me.name = name;
        return;
      }

      case "settings": {
        hostOnly();
        const before = s.settings;
        s.settings = validSettings(s.settings, msg.settings ?? {});
        // Changing the rules voids the current round: re-roll it under the new rules.
        // The voided round's map goes back into the pool (it doesn't count as drawn).
        if (r && r.phase !== "revealed" && affectsRound(before, s.settings)) this.roll(true);
        return;
      }

      case "next":
      case "reroll":
        hostOnly();
        if (msg.t === "reroll" && !r) fail("还没有开始对局");
        if (msg.t === "reroll" && r?.phase === "revealed") fail("本局已公布，请开始下一局");
        this.roll(msg.t === "reroll");
        if (msg.t === "next") this.track((st) => st.recordRound());
        return;

      case "claim": {
        if (!r) fail("还没有开始对局");
        if (r!.phase === "revealed") fail("本局已结束");
        if (r!.drawn) fail("卧底已指派，座位已锁定");
        const slot = r!.teams[msg.team === 1 ? 1 : 0]?.[msg.slot] ?? fail("没有这个位置");
        if (slot.member && slot.member !== me.id) fail("这个位置已经有人了");
        for (const t of r!.teams) for (const x of t) if (x.member === me.id) x.member = null;
        slot.member = me.id;
        if (r!.settings.undercover !== "none" && r!.teams.flat().every((x) => x.member)) this.draw();
        return;
      }

      case "unclaim":
        if (!r || r.drawn) fail("座位已锁定");
        for (const t of r!.teams) for (const x of t) if (x.member === me.id) x.member = null;
        return;

      case "clearSeat": {
        hostOnly();
        if (!r || r.drawn) fail("座位已锁定");
        const slot = r!.teams[msg.team === 1 ? 1 : 0]?.[msg.slot] ?? fail("没有这个位置");
        slot.member = null;
        return;
      }

      case "draw":
        hostOnly();
        if (!r || r.settings.undercover === "none") fail("当前不是卧底模式");
        if (r!.drawn) fail("已经指派过了");
        if (!r!.teams.flat().some((x) => x.member)) fail("还没有人入座");
        this.draw();
        return;

      case "mapToggle": {
        hostOnly();
        if (!MAP_BY_ID.has(msg.map)) fail("没有这张地图");
        const next = toggleMap(s.mapPool, msg.map);
        if (next.banned.length >= MAPS.length) fail("至少要留一张地图");
        s.mapPool = next;
        return;
      }

      case "mapReset":
        hostOnly();
        s.mapPool = emptyMapPool();
        s.prevMapPool = emptyMapPool();
        return;

      case "vote": {
        if (!r || r.settings.undercover === "none" || !r.drawn || r.phase !== "playing") fail("现在不能投票");
        const seated = new Set(r!.teams.flat().map((x) => x.member).filter((x): x is string => !!x));
        if (!seated.has(me.id)) fail("只有本局入座的玩家能投票");
        const max = r!.secret?.length || 1;
        const targets = [...new Set((Array.isArray(msg.targets) ? msg.targets : []).map(String))];
        if (targets.some((id) => id === me.id || !seated.has(id))) fail("只能投本局的其他玩家");
        if (targets.length > max) fail(`最多投 ${max} 人`);
        r!.votes ??= {};
        if (targets.length) r!.votes[me.id] = targets;
        else delete r!.votes[me.id];
        return;
      }

      case "reveal":
        hostOnly();
        if (!r?.drawn) fail("卧底还没有指派");
        r!.phase = "revealed";
        return;

      case "kick": {
        hostOnly();
        if (msg.member === me.id) fail("不能移出自己");
        const target = s.members.find((m) => m.id === msg.member) ?? fail("成员不存在");
        s.members = s.members.filter((m) => m !== target);
        s.banned = [...s.banned, target.token].slice(-50);
        if (r && !r.drawn) for (const t of r.teams) for (const x of t) if (x.member === target.id) x.member = null;
        for (const ws of this.ctx.getWebSockets()) {
          const a = ws.deserializeAttachment() as Attachment;
          if (a.memberId === target.id) {
            this.send(ws, { t: "kicked" });
            ws.close(4001, "kicked");
          }
        }
        return;
      }

      case "transfer": {
        hostOnly();
        const target = s.members.find((m) => m.id === msg.member) ?? fail("成员不存在");
        s.hostId = target.id;
        return;
      }

      case "takeover": {
        const host = s.members.find((m) => m.id === s.hostId);
        if (host && (this.isOnline(host) || Date.now() - host.lastSeen < TAKEOVER_MS)) fail("房主还在线");
        s.hostId = me.id;
        return;
      }

      case "leave": {
        s.members = s.members.filter((m) => m !== me);
        if (r && !r.drawn) for (const t of r.teams) for (const x of t) if (x.member === me.id) x.member = null;
        if (isHost) {
          const next = s.members.filter((m) => this.isOnline(m)).sort((a, b) => a.joinedAt - b.joinedAt)[0]
            ?? s.members[0];
          s.hostId = next?.id ?? null;
        }
        return;
      }

      default:
        fail("未知操作");
    }
  }

  /** Generate a new round, or replace the current one (reroll) as if it never happened. */
  private roll(reroll: boolean) {
    const s = this.s!;
    const r = s.round;
    // A reroll starts from the state before the current round, so its map, weapons,
    // tasks and undercover draw are all forgotten.
    const base = reroll ? s.prevHistory : s.history;
    const poolBase = reroll ? s.prevMapPool : s.mapPool;
    const g = generateRound(s.settings, base, s.members.length, rng, poolBase, reroll ? (r?.map ?? null) : null);
    const no = reroll ? r!.no : (r?.no ?? 0) + 1;
    s.prevHistory = base;
    s.prevMapPool = poolBase;
    s.history = pushHistory(base, g.entry as HistoryEntry);
    s.mapPool = g.mapPool;
    s.round = {
      no, mode: g.mode, map: g.map, settings: { ...s.settings }, teams: g.teams, themes: g.themes,
      phase: s.settings.undercover === "none" ? "playing" : "seating", drawn: false, secret: null,
    };
    s.recent = [{ no, mode: g.mode, map: g.map }, ...s.recent.filter((x) => x.no !== no)].slice(0, 8);
  }

  private draw() {
    const s = this.s!;
    const r = s.round!;
    const picks = drawUndercover(r.settings.undercover, r.teams, s.history, rng);
    const publicTasks = new Set(r.teams.flat().flatMap((x) => x.task ?? []));
    const tasks = r.settings.task === "undercover" ? rollTasks(picks.length, r.mode, s.history, rng, publicTasks) : [];
    r.secret = picks.map((p, i) => ({ ...p, task: tasks[i] ?? null }));
    r.drawn = true;
    r.phase = "playing";
    s.history = pushUndercovers(s.history, picks.map((p) => p.member));
  }

  // ------------------------------------------------------------------ views

  private memberByToken(token: string) {
    return token ? this.s?.members.find((m) => m.token === token) ?? null : null;
  }

  private onlineIds(): Set<string> {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() as Attachment | null;
      if (a?.memberId) ids.add(a.memberId);
    }
    return ids;
  }

  private isOnline(m: Member, sockets = this.onlineIds()) {
    return sockets.has(m.id) || Date.now() - m.lastSeen < ONLINE_GRACE_MS;
  }

  private publicRoom(): PublicRoom {
    const s = this.s!;
    const sockets = this.onlineIds();
    const r = s.round;
    let round: PublicRound | null = null;
    if (r) {
      const { secret, votes, ...rest } = r;
      const revealed = r.phase === "revealed";
      round = {
        ...rest,
        reveal: revealed ? secret : null,
        ucCount: r.drawn ? (secret?.length ?? 0) : 0,
        voted: Object.keys(votes ?? {}),
        tally: countVotes(votes),
        votes: revealed ? (votes ?? {}) : null,
      };
    }
    return {
      code: s.code,
      v: s.v,
      hostId: s.hostId ?? "",
      members: s.members.map((m) => ({ id: m.id, name: m.name, online: this.isOnline(m, sockets), joinedAt: m.joinedAt })),
      settings: s.settings,
      round,
      recent: s.recent,
      mapPool: s.mapPool,
    };
  }

  private youFor(token: string): YouInfo | null {
    const m = this.memberByToken(token);
    if (!m) return null;
    const r = this.s!.round;
    const live = r?.drawn && r.phase !== "revealed" ? r : null;
    const mine = live?.secret?.find((x) => x.member === m.id) ?? null;
    // Only members without a seat this round count as spectators.
    const watching =
      live && this.s!.settings.spectate === "visible" && !live.teams.some((t) => t.some((x) => x.member === m.id));
    return {
      id: m.id,
      isHost: this.s!.hostId === m.id,
      undercover: mine ? { task: mine.task } : null,
      spectate: watching ? (live.secret ?? []).map((x) => ({ ...x })) : null,
      vote: live ? (live.votes?.[m.id] ?? []) : null,
    };
  }

  private stateFor(token: string): ServerMsg {
    if (this.s!.replaced?.includes(token)) return { t: "replaced" };
    return { t: "state", room: this.publicRoom(), you: this.youFor(token) };
  }

  private broadcast(skip?: WebSocket) {
    if (!this.s) return;
    const room = this.publicRoom();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip) continue;
      const a = ws.deserializeAttachment() as Attachment | null;
      if (!a?.token) continue;
      this.send(ws, { t: "state", room, you: this.youFor(a.token) });
    }
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {}
  }

  private async persist() {
    await this.ctx.storage.put("s", this.s);
    const expiresAt = this.s!.createdAt + ROOM_LIFETIME_MS;
    if ((await this.ctx.storage.getAlarm()) !== expiresAt) await this.ctx.storage.setAlarm(expiresAt);
  }

  /** Usage counters live in a separate global object; never let them slow down or break a room. */
  private track(fn: (stats: ReturnType<typeof statsStub>) => Promise<unknown>) {
    this.ctx.waitUntil(fn(statsStub(this.env)).catch((e) => console.error("stats", e)));
  }
}
