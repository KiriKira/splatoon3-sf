import { DurableObject } from "cloudflare:workers";

export interface StatsSummary {
  users: number;
  rooms: number;
  rounds: number;
}

/**
 * One global instance ("global") keeping lifetime usage counters.
 * Users are counted by a SHA-256 of their anonymous device token — no names stored.
 */
export class Stats extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.sql(`CREATE TABLE IF NOT EXISTS users (h TEXT PRIMARY KEY, first_seen INTEGER NOT NULL)`);
      this.sql(`CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, v INTEGER NOT NULL)`);
    });
  }

  private sql(q: string, ...args: (string | number)[]) {
    return this.ctx.storage.sql.exec(q, ...args);
  }

  private bump(k: string) {
    this.sql(`INSERT INTO counters (k, v) VALUES (?, 1) ON CONFLICT(k) DO UPDATE SET v = v + 1`, k);
  }

  async recordRoom() {
    this.bump("rooms");
  }

  async recordRound() {
    this.bump("rounds");
  }

  async recordUser(hash: string) {
    this.sql(`INSERT OR IGNORE INTO users (h, first_seen) VALUES (?, ?)`, hash, Date.now());
  }

  async summary(): Promise<StatsSummary> {
    const users = this.sql(`SELECT COUNT(*) AS n FROM users`).one().n as number;
    const get = (k: string) => (this.sql(`SELECT v FROM counters WHERE k = ?`, k).toArray()[0]?.v as number) ?? 0;
    return { users, rooms: get("rooms"), rounds: get("rounds") };
  }
}

export const statsStub = (env: Env) => env.STATS.get(env.STATS.idFromName("global"));

export async function hashToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`splat-room:${token}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
