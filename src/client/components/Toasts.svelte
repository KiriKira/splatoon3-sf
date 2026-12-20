<script lang="ts">
  import { toasts } from "../lib/toast.svelte";
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each toasts as t (t.id)}
    <div class="toast {t.kind}">{t.text}</div>
  {/each}
</div>

<style>
  .toasts {
    position: fixed; z-index: 100; left: 50%; top: calc(64px + var(--safe-t));
    translate: -50% 0; display: grid; gap: 8px; justify-items: center;
    width: min(92vw, 420px); pointer-events: none;
  }
  .toast {
    padding: 10px 16px; border-radius: 14px; font-size: 0.9rem; font-weight: 650;
    background: var(--text); color: var(--bg); box-shadow: var(--shadow-lg);
    word-break: break-all;
    @media (prefers-reduced-motion: no-preference) { animation: drop 0.35s var(--ease-spring) both; }
  }
  .toast.error { background: var(--danger); color: #fff; }
  .toast.ok { background: var(--ok); color: #04130b; }
  @keyframes drop { from { opacity: 0; translate: 0 -12px; scale: 0.96; } }
</style>
