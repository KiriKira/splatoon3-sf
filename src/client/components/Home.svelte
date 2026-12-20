<script lang="ts">
  import { createRoom } from "../lib/conn.svelte";
  import { getLastRoom, getName, getToken, setName } from "../lib/identity";
  import { toast } from "../lib/toast.svelte";
  import { NAME_MAX } from "../../shared/types";
  import Icon from "./Icon.svelte";
  import Ink from "./Ink.svelte";
  import ThemeButton from "./ThemeButton.svelte";

  let { go }: { go: (path: string) => void } = $props();

  let name = $state(getName());
  let code = $state("");
  let busy = $state(false);
  const last = getLastRoom();

  /** Lifetime usage numbers; only shown once enough people have used the site. */
  const STATS_MIN_USERS = 100;
  const STATS_KEY = "sr.stats";
  type Stats = { users: number; rooms: number; rounds: number };
  const readCachedStats = (): Stats | null => {
    try {
      const v = JSON.parse(localStorage.getItem(STATS_KEY) ?? "null");
      return v && typeof v.users === "number" ? v : null;
    } catch {
      return null;
    }
  };
  let stats = $state<Stats | null>(readCachedStats());
  const fmt = new Intl.NumberFormat("zh-CN");

  $effect(() => {
    const ctl = new AbortController();
    fetch("/api/stats", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: Stats | null) => {
        if (!v || typeof v.users !== "number") return;
        stats = v;
        try { localStorage.setItem(STATS_KEY, JSON.stringify(v)); } catch {}
      })
      .catch(() => {});
    return () => ctl.abort();
  });

  async function create(e: SubmitEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return toast("先起个昵称吧", "error");
    busy = true;
    setName(n);
    try {
      const c = await createRoom(getToken());
      go(`/r/${c}`);
    } catch {
      toast("创建失败，网络好像不太稳定，再试一次？", "error");
    } finally {
      busy = false;
    }
  }

  function join(e: SubmitEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length < 4) return toast("房间码是 4 位字母数字", "error");
    if (name.trim()) setName(name.trim());
    go(`/r/${c}`);
  }
</script>

<main class="home">
  <div class="topright"><ThemeButton /></div>

  <header class="hero">
    <div class="mark">
      <Ink class="blob b1" color="var(--alpha)" />
      <Ink class="blob b2" color="var(--bravo)" variant={1} />
      <h1 class="display"><span>SPLAT</span><span>ROOM</span></h1>
    </div>
    <p class="tag display">斯普拉遁 3 私房助手</p>
    <ul class="feats" aria-label="功能">
      <li>随机武器</li>
      <li>模式不扎堆</li>
      <li>卧底玩法</li>
      <li>最多 10 人</li>
    </ul>
    {#if stats && stats.users >= STATS_MIN_USERS}
      <p class="stats">
        <span><b class="display">{fmt.format(stats.users)}</b> 人用过</span>
        <span><b class="display">{fmt.format(stats.rooms)}</b> 个房间</span>
        <span><b class="display">{fmt.format(stats.rounds)}</b> 局对战</span>
      </p>
    {/if}
  </header>

  <form class="card panel" onsubmit={create}>
    <div class="field">
      <label for="nick">你的昵称</label>
      <input id="nick" class="input" bind:value={name} maxlength={NAME_MAX} placeholder="比如：鱿鱼须" autocomplete="nickname" enterkeyhint="go" />
      <p class="hint">只在本网页显示，不是游戏内 ID。下次打开会自动沿用。</p>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="submit" aria-busy={busy} disabled={busy}>
      <span class="label">{busy ? "正在建房…" : "创建房间"}</span>
      <Icon name="arrow" />
    </button>
  </form>

  <form class="card panel join" onsubmit={join}>
    <div class="field">
      <label for="code">加入房间</label>
      <div class="row">
        <input id="code" class="input code display" bind:value={code} maxlength={6} placeholder="房间码" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go" />
        <button class="btn" type="submit">加入</button>
      </div>
      <p class="hint">收到房间链接的话，直接点开链接就行。</p>
    </div>
    {#if last}
      <button class="btn btn-ghost back" type="button" onclick={() => go(`/r/${last}`)}>
        回到上次的房间 <b class="display">{last}</b> <Icon name="arrow" size={16} />
      </button>
    {/if}
  </form>

  <footer class="foot">素材来自 Leanny/splat3 · 非任天堂官方工具</footer>
</main>

<style>
  .home {
    width: min(460px, 100%);
    margin: 0 auto;
    padding: calc(28px + var(--safe-t)) 18px calc(28px + var(--safe-b));
    display: grid;
    gap: 16px;
  }
  .topright { position: absolute; top: calc(10px + var(--safe-t)); right: 10px; }
  .hero { display: grid; justify-items: center; gap: 10px; padding: 26px 0 12px; text-align: center; }
  .mark { position: relative; display: grid; place-items: center; width: 240px; height: 150px; }
  .mark :global(.blob) { position: absolute; width: 120px; height: 120px; opacity: 0.95; }
  .mark :global(.b1) { left: 4px; top: 0; rotate: -12deg; }
  .mark :global(.b2) { right: 6px; bottom: -6px; rotate: 20deg; width: 104px; height: 104px; }
  h1 {
    position: relative;
    display: grid;
    line-height: 0.9;
    font-size: 3.4rem;
    rotate: -4deg;
    color: var(--text);
    text-shadow: 0 2px 0 var(--bg), 0 -2px 0 var(--bg), 2px 0 0 var(--bg), -2px 0 0 var(--bg), 3px 4px 0 var(--bg);
  }
  h1 span:last-child { padding-left: 0.8em; }
  @media (prefers-reduced-motion: no-preference) {
    .mark :global(.blob) { animation: pop 0.6s var(--ease-spring) both; }
    .mark :global(.b2) { animation-delay: 0.08s; }
    h1 { animation: rise 0.5s var(--ease-out) 0.1s both; }
  }
  @keyframes pop { from { scale: 0.3; opacity: 0; } }
  .tag { font-size: 1.15rem; color: var(--muted); }
  .feats { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; padding: 0; margin: 4px 0 0; list-style: none; }
  .feats li { font-size: 0.78rem; font-weight: 650; color: var(--muted); padding: 3px 10px; border: 1px solid var(--line-strong); border-radius: 999px; }
  .stats { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; margin: 2px 0 0; font-size: 0.8rem; color: var(--muted); }
  .stats b { font-weight: 400; font-size: 1.05rem; color: var(--text); margin-right: 2px; letter-spacing: 0.02em; }
  @media (prefers-reduced-motion: no-preference) { .stats { animation: rise 0.4s var(--ease-out) both; } }
  .panel { display: grid; gap: 14px; padding: 18px; }
  .row { display: flex; gap: 8px; }
  .row .btn { min-height: 50px; padding: 0 1.4em; }
  .code { text-transform: uppercase; letter-spacing: 0.25em; font-size: 1.25rem; }
  .code::placeholder { letter-spacing: 0.05em; font-size: 1rem; font-family: var(--font-body); }
  .back { justify-self: start; padding: 0 6px; color: var(--muted); font-weight: 600; }
  .back b { color: var(--text); letter-spacing: 0.08em; font-weight: 400; }
  .foot { text-align: center; font-size: 0.75rem; color: var(--faint); padding-top: 8px; }
</style>
