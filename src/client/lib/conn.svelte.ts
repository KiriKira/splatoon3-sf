/**
 * Room connection that stays usable on bad networks.
 *
 * - First paint comes from a plain HTTP GET (no waiting for the socket).
 * - WebSocket for live updates, with heartbeat + exponential-backoff reconnect.
 * - When the socket keeps failing (blocked proxies, captive Wi-Fi…), fall back
 *   to HTTP polling + HTTP actions until the socket comes back.
 * - Every state carries a version; stale snapshots are dropped.
 * - Seat claims are optimistic: they show instantly and roll back on refusal.
 */
import type { ClientMsg, PublicRoom, ServerMsg, YouInfo } from "../../shared/types";

export type ConnStatus = "connecting" | "open" | "reconnecting" | "polling" | "offline";
export type Fatal = "notfound" | "kicked" | "replaced" | null;

interface Pending {
  resolve: (r: { ok: boolean; err?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
  msg: ClientMsg;
}

const PING = '{"t":"ping"}';
const HEARTBEAT_MS = 15_000;
const DEAD_MS = 40_000;
const ACK_TIMEOUT_MS = 6_000;
const POLL_MS = 2_500;
/** Polling slows down when nothing has changed for a while, and further in the background. */
const POLL_IDLE_MS = 6_000;
const POLL_HIDDEN_MS = 15_000;
const POLL_FAST_WINDOW_MS = 30_000;
/** After waking up with an open socket, how long to wait for a pong before reconnecting. */
const PROBE_MS = 3_500;

export class RoomConn {
  status = $state<ConnStatus>("connecting");
  room = $state<PublicRoom | null>(null);
  you = $state<YouInfo | null>(null);
  fatal = $state<Fatal>(null);
  /** First state has arrived */
  ready = $state(false);
  /** Optimistic seat (null = no pending change; "none" = pending unclaim) */
  optimisticSeat = $state<{ team: 0 | 1; slot: number } | "none" | null>(null);

  readonly code: string;
  private token: string;
  private name: string | null = null;
  private ws: WebSocket | null = null;
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private lastMsgAt = 0;
  /** Last time the room changed or we sent something: polling stays fast around it. */
  private lastActivityAt = 0;
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private closed = false;
  private listeners: (() => void)[] = [];

  constructor(code: string, token: string) {
    this.code = code;
    this.token = token;
  }

  private get base() {
    return `/api/rooms/${this.code}`;
  }

  async start() {
    const onOnline = () => this.kick("online");
    const onVisible = () => document.visibilityState === "visible" && this.kick("visible");
    const onOffline = () => (this.status = "offline");
    addEventListener("online", onOnline);
    addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    this.listeners.push(
      () => removeEventListener("online", onOnline),
      () => removeEventListener("offline", onOffline),
      () => document.removeEventListener("visibilitychange", onVisible),
    );
    // Snapshot first, socket in parallel.
    void this.fetchState();
    this.connect();
  }

  stop() {
    this.closed = true;
    this.listeners.forEach((f) => f());
    this.clearTimers();
    this.ws?.close(1000);
    this.ws = null;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, err: "已断开" });
    }
  }

  /** After "logged in elsewhere": take the member back on this device and reconnect. */
  async reclaim(name: string) {
    this.fatal = null;
    this.closed = false;
    this.name = name;
    const r = await this.post({ t: "hello", token: this.token, name, force: true });
    if (r.ok) void this.start();
    else this.fatal = "replaced";
    return r;
  }

  /** Join (or re-join) with a nickname. */
  join(name: string) {
    this.name = name;
    return this.send({ t: "hello", token: this.token, name });
  }

  /** Send an action; resolves with the server's verdict. Never rejects. */
  send(msg: ClientMsg): Promise<{ ok: boolean; err?: string }> {
    this.lastActivityAt = Date.now();
    if (msg.t === "claim") this.optimisticSeat = { team: msg.team, slot: msg.slot };
    if (msg.t === "unclaim") this.optimisticSeat = "none";
    return new Promise((resolve) => {
      const done = (r: { ok: boolean; err?: string }) => {
        if (msg.t === "claim" || msg.t === "unclaim") this.optimisticSeat = null;
        resolve(r);
      };
      if (this.ws?.readyState === WebSocket.OPEN && (msg.t === "hello" || this.you)) {
        const id = ++this.seq;
        const timer = setTimeout(() => {
          // No ack in time: the socket may be half-dead. Retry over HTTP.
          this.pending.delete(id);
          this.post(msg).then(done);
          this.ws?.close(4000, "ack timeout");
        }, ACK_TIMEOUT_MS);
        this.pending.set(id, { resolve: done, timer, msg });
        this.ws.send(JSON.stringify({ ...msg, id }));
      } else {
        this.post(msg).then(done);
      }
    });
  }

  // ---------------------------------------------------------------- internals

  private apply(m: ServerMsg) {
    if (m.t === "state") {
      if (this.room && m.room.v < this.room.v) return; // stale
      if (!this.room || m.room.v !== this.room.v) this.lastActivityAt = Date.now();
      this.room = m.room;
      this.you = m.you;
      this.ready = true;
      if (m.you && this.name === null) {
        // Known member (e.g. after a reload): remember the name and identify this socket.
        this.name = m.room.members.find((x) => x.id === m.you!.id)?.name ?? null;
        if (this.name && this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ t: "hello", token: this.token, name: this.name, id: ++this.seq }));
        }
      }
    } else if (m.t === "kicked" || m.t === "replaced") {
      this.fatal = m.t;
      this.stop();
    }
  }

  private async fetchState() {
    try {
      const res = await fetch(`${this.base}/state?token=${this.token}`, { cache: "no-store" });
      if (res.status === 404) {
        this.fatal = "notfound";
        this.stop();
        return;
      }
      if (res.ok) this.apply(await res.json());
    } catch {
      /* network hiccup; socket or next poll will retry */
    }
  }

  private async post(msg: ClientMsg, tries = 3): Promise<{ ok: boolean; err?: string }> {
    for (let i = 0; i < tries; i++) {
      try {
        const res = await fetch(`${this.base}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: this.token, msg }),
        });
        if (res.status === 404) {
          this.fatal = "notfound";
          return { ok: false, err: "房间不存在" };
        }
        const data = await res.json();
        if (data.state) this.apply(data.state);
        return { ok: !!data.ok, err: data.err };
      } catch {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
    return { ok: false, err: "网络不太好，请稍后重试" };
  }

  private connect() {
    if (this.closed) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}://${location.host}${this.base}/ws`);
    } catch {
      return this.scheduleReconnect();
    }
    this.ws = ws;
    if (this.status !== "polling") this.status = this.attempts ? "reconnecting" : "connecting";

    ws.onopen = () => {
      this.attempts = 0;
      this.status = "open";
      this.lastMsgAt = Date.now();
      this.stopPolling();
      // Re-identify on every new socket.
      if (this.name) ws.send(JSON.stringify({ t: "hello", token: this.token, name: this.name, id: ++this.seq }));
      else void this.fetchState();
      this.heartbeat = setInterval(() => {
        if (Date.now() - this.lastMsgAt > DEAD_MS) return this.abandon(ws, "dead");
        try { ws.send(PING); } catch {}
      }, HEARTBEAT_MS);
    };

    ws.onmessage = (e) => {
      this.lastMsgAt = Date.now();
      let m: ServerMsg;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === "ack") {
        const p = this.pending.get(m.id);
        if (p) {
          clearTimeout(p.timer);
          this.pending.delete(m.id);
          p.resolve({ ok: m.ok, err: m.err });
        }
        return;
      }
      this.apply(m);
    };

    ws.onclose = () => this.socketGone(ws);
  }

  private socketGone(ws: WebSocket) {
    if (this.ws !== ws) return;
    this.ws = null;
    if (this.heartbeat) clearInterval(this.heartbeat);
    // In-flight actions move to HTTP.
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      this.pending.delete(id);
      this.post(p.msg).then(p.resolve);
    }
    if (!this.closed && !this.fatal) this.scheduleReconnect();
  }

  /** Give up on a socket that stopped answering, without waiting for a close handshake that may never come. */
  private abandon(ws: WebSocket, reason: string) {
    this.socketGone(ws);
    try { ws.close(4000, reason); } catch {}
  }

  private scheduleReconnect() {
    if (this.closed || this.reconnectTimer) return;
    this.attempts++;
    if (!navigator.onLine) this.status = "offline";
    else if (this.attempts >= 2) {
      this.status = "polling";
      this.startPolling();
    } else this.status = "reconnecting";
    // While polling keeps the page up to date, socket retries can back off further.
    const cap = this.status === "polling" ? 30_000 : 10_000;
    const delay = Math.min(cap, 400 * 2 ** Math.min(this.attempts, 7)) * (0.75 + Math.random() * 0.5);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  /** Something suggests the network is back: retry now instead of waiting out the backoff. */
  private kick(_why: string) {
    if (this.closed) return;
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      // The socket looks open, but after a sleep it may be dead: probe it, and reconnect
      // (which re-syncs) if nothing comes back. No extra HTTP request when it is alive.
      const sentAt = Date.now();
      try { ws.send(PING); } catch {}
      if (this.probeTimer) clearTimeout(this.probeTimer);
      this.probeTimer = setTimeout(() => {
        this.probeTimer = null;
        if (this.ws === ws && this.lastMsgAt < sentAt) this.abandon(ws, "probe");
      }, PROBE_MS);
      return;
    }
    // Re-sync now; in polling mode restart the loop so it doesn't wait out a slow (background) delay.
    if (this.pollTimer) {
      this.stopPolling();
      this.startPolling();
    } else void this.fetchState();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.attempts = Math.min(this.attempts, 1);
    this.ws?.close();
    this.connect();
  }

  private startPolling() {
    if (this.pollTimer || this.closed) return;
    const tick = async () => {
      await this.fetchState();
      if (!this.closed && this.status !== "open") this.pollTimer = setTimeout(tick, this.pollDelay());
      else this.pollTimer = null;
    };
    this.pollTimer = setTimeout(tick, 0);
  }

  private pollDelay() {
    if (document.visibilityState === "hidden") return POLL_HIDDEN_MS;
    return Date.now() - this.lastActivityAt < POLL_FAST_WINDOW_MS ? POLL_MS : POLL_IDLE_MS;
  }

  private stopPolling() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  private clearTimers() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.stopPolling();
  }
}

export async function createRoom(token: string): Promise<string> {
  let lastErr: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) return (await res.json()).code;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 500 * (i + 1)));
  }
  throw lastErr;
}
