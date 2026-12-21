<script lang="ts">
  import { MAP_BY_ID, MODE_NAMES, img } from "../../shared/data";
  import type { PublicRoom } from "../../shared/types";
  import Img from "./Img.svelte";

  let { round, recent }: { round: NonNullable<PublicRoom["round"]>; recent: PublicRoom["recent"] } = $props();
  const map = $derived(round.map ? MAP_BY_ID.get(round.map) : null);
  const past = $derived(recent.filter((r) => r.no !== round.no).slice(0, 5));
</script>

<section class="stage card" aria-label="第 {round.no} 局">
  <div class="banner">
    {#if round.map}
      <Img class="map" src={img.mapLarge(round.map)} alt="" eager />
    {:else}
      <div class="map free" aria-hidden="true"><span class="display">自选地图</span></div>
    {/if}
    <span class="no display" aria-hidden="true">R{round.no}</span>
  </div>
  <div class="info">
    <div class="mode">
      <Img class="micon" src={img.mode(round.mode)} alt="" eager />
      <div>
        <p class="mname display">{MODE_NAMES[round.mode]}</p>
        <p class="mapname">{map?.name ?? "地图在游戏里自己选"}</p>
      </div>
    </div>
    {#if past.length}
      <ol class="past" aria-label="最近几局">
        {#each past as p (p.no)}
          <li title="第 {p.no} 局 · {MODE_NAMES[p.mode]}{p.map ? ` · ${MAP_BY_ID.get(p.map)?.name}` : ""}">
            <img src={img.mode(p.mode)} alt={MODE_NAMES[p.mode]} width="20" height="20" />
          </li>
        {/each}
      </ol>
    {/if}
  </div>
</section>

<style>
  .stage { overflow: hidden; }
  .banner { position: relative; aspect-ratio: 16 / 7; max-height: 190px; width: 100%; background: var(--surface-2); }
  .banner :global(.map) { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .free {
    display: grid; place-items: center;
    background:
      repeating-linear-gradient(-45deg, transparent 0 14px, var(--line) 14px 28px),
      var(--surface-2);
    color: var(--faint); font-size: 1.6rem;
  }
  .free span { translate: 0 -14px; }
  .banner::after {
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(180deg, transparent 45%, light-dark(rgb(255 255 255 / 0.65), rgb(28 27 34 / 0.75)) 88%, var(--surface));
  }
  .no {
    position: absolute; z-index: 1; top: 10px; left: 12px;
    padding: 2px 12px 4px; border-radius: 10px;
    font-size: 1.35rem; line-height: 1.2;
    background: var(--text); color: var(--bg);
    rotate: -5deg;
  }
  .info {
    position: relative; z-index: 1;
    display: flex; align-items: flex-end; justify-content: space-between; gap: 12px;
    margin-top: -38px; padding: 0 14px 14px;
  }
  .mode { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .mode :global(.micon) {
    width: 56px; height: 56px; flex: none; border-radius: 16px; padding: 6px;
    background: light-dark(#1c1b22, #0d0c11);
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .mname { font-size: 1.6rem; line-height: 1.1; }
  .mapname { font-weight: 650; color: var(--muted); }
  .past { display: flex; gap: 4px; padding: 0; margin: 0 0 4px; list-style: none; opacity: 0.85; }
  .past li { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 8px; background: light-dark(#1c1b22, #0d0c11); }
  .past li:nth-child(n+2) { opacity: 0.7; }
  .past li:nth-child(n+4) { opacity: 0.45; }
  @media (prefers-reduced-motion: no-preference) {
    .stage { animation: rise 0.45s var(--ease-out) both; }
    .no { animation: tilt 0.6s var(--ease-spring) 0.15s both; }
  }
  @keyframes tilt { from { scale: 0.4; rotate: 10deg; opacity: 0; } }
</style>
