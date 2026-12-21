<script lang="ts">
  import { buzz } from "../lib/compat";
  import { MAPS, img } from "../../shared/data";
  import type { MapPool } from "../../shared/types";
  import Icon from "./Icon.svelte";

  let {
    pool,
    current,
    isHost,
    ontoggle,
    onreset,
  }: {
    pool: MapPool;
    current: string | null;
    isHost: boolean;
    ontoggle: (id: string) => Promise<boolean>;
    onreset: () => void;
  } = $props();

  // Optimistic: taps grey/un-grey immediately; the server's answer replaces it.
  let pending = $state<Record<string, "played" | "banned" | "free">>({});
  // Clear only when the pool itself changes, not on unrelated room updates.
  const poolKey = $derived(pool.played.join() + "|" + pool.banned.join());
  $effect(() => {
    poolKey;
    pending = {};
  });

  function stateOf(id: string): "played" | "banned" | "free" {
    if (pending[id]) return pending[id];
    if (pool.banned.includes(id)) return "banned";
    if (pool.played.includes(id)) return "played";
    return "free";
  }

  async function tap(id: string) {
    const st = stateOf(id);
    pending[id] = st === "free" ? "banned" : "free";
    buzz(8);
    if (!(await ontoggle(id))) delete pending[id];
  }

  const left = $derived(MAPS.filter((m) => stateOf(m.id) === "free").length);
</script>

<section class="pool card" aria-labelledby="pool-title">
  <header>
    <div>
      <h2 id="pool-title" class="display">地图池</h2>
      <p class="hint">
        {left === 0 ? "全部抽完，下一局开始新一轮" : `本轮还剩 ${left} / ${MAPS.length} 张`}
        {#if isHost} · 点地图可划掉或恢复{/if}
      </p>
    </div>
    {#if isHost}
      <button class="btn" type="button" onclick={onreset} disabled={!pool.played.length && !pool.banned.length}>
        <Icon name="refresh" size={16} />重置
      </button>
    {/if}
  </header>

  <ul class="grid">
    {#each MAPS as m (m.id)}
      {const st = $derived(stateOf(m.id))}
      <li class={["tile", st, { now: m.id === current }]}>
        {#if isHost}
          <button
            type="button"
            aria-pressed={st !== "free"}
            aria-label="{m.name}，{st === 'free' ? '可抽到，点击划掉' : st === 'banned' ? '已划掉，点击恢复' : '已抽过，点击放回'}"
            onclick={() => tap(m.id)}
          ></button>
        {/if}
        <span class="thumb">
          <img src={img.map(m.id)} alt="" loading="lazy" decoding="async" width="160" height="90" />
          {#if m.id === current}<span class="tag now-tag">本局</span>
          {:else if st === "banned"}<span class="tag">划掉</span>
          {:else if st === "played"}<span class="tag">已抽</span>{/if}
        </span>
        <span class="nm">{m.name}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .pool { display: grid; gap: 12px; padding: 14px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h2 { font-size: 1.2rem; }
  header .btn { min-height: 38px; font-size: 0.85rem; }
  .grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px;
    padding: 0; margin: 0; list-style: none;
  }
  .tile { position: relative; display: grid; gap: 4px; min-width: 0; }
  .tile button { position: absolute; inset: -2px; z-index: 1; border: 0; background: transparent; border-radius: 12px; padding: 0; }
  .thumb {
    position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 10px;
    background: var(--surface-2);
    transition: filter 0.25s, opacity 0.25s;
  }
  .thumb img { width: 100%; height: 100%; object-fit: cover; }
  .nm { font-size: 0.72rem; font-weight: 650; line-height: 1.25; color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: color 0.25s; }
  .played .thumb, .banned .thumb { filter: grayscale(1); opacity: 0.38; }
  .played .nm, .banned .nm { color: var(--faint); }
  .banned .nm { text-decoration: line-through; }
  .now .thumb { filter: none; opacity: 1; box-shadow: 0 0 0 2.5px var(--primary); }
  .now .nm { color: var(--text); text-decoration: none; }
  .tag {
    position: absolute; right: 4px; bottom: 4px; padding: 0 6px; border-radius: 6px;
    font-size: 0.66rem; font-weight: 750; line-height: 1.6;
    background: rgb(0 0 0 / 0.72); color: #fff;
  }
  .now-tag { background: var(--primary); }
  .tile:has(button:focus-visible) .thumb { outline: 3px solid var(--primary); outline-offset: 2px; }
  @media (hover: hover) {
    .tile:has(button:hover) .thumb { opacity: 0.85; }
  }
</style>
