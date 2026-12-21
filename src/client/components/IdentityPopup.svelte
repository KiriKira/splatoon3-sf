<script lang="ts">
  import { taskLine, taskView, type ModeId } from "../../shared/data";
  import type { TaskRef, UndercoverRule } from "../../shared/types";
  import Icon from "./Icon.svelte";
  import Ink from "./Ink.svelte";
  import { buzz, openModal } from "../lib/compat";

  /** Pops up once on each seated player's screen right after the undercover draw. */
  let {
    undercover,
    task,
    mode,
    rule,
    team,
    onclose,
  }: {
    undercover: boolean;
    task: TaskRef | null;
    mode: ModeId;
    rule: UndercoverRule;
    team: 0 | 1;
    onclose: () => void;
  } = $props();

  const text = $derived(taskLine(taskView(task, mode)));
  let dlg = $state<HTMLDialogElement>();
  $effect(() => {
    if (dlg) openModal(dlg);
    buzz(undercover ? [40, 60, 40, 60, 80] : 25);
  });
</script>

<dialog
  bind:this={dlg}
  class={["idp", undercover ? "uc" : `ok t${team}`]}
  aria-labelledby="idp-title"
  oncancel={(e) => { e.preventDefault(); onclose(); }}
>
  <div class="wrap">
    <Ink class="splat" color={undercover ? "var(--danger)" : team === 0 ? "var(--alpha)" : "var(--bravo)"} />
    <div class="badge">
      <Icon name={undercover ? "eye-off" : "check"} size={34} />
    </div>
    <p class="title display" id="idp-title">{undercover ? "你是卧底" : "你不是卧底"}</p>
    {#if undercover}
      <p class="what">{text ? `秘密任务：${text}` : "暗中帮对面赢，别被发现"}</p>
      <p class="note">只有你能看到这条，别让旁边的人瞄到屏幕。</p>
    {:else}
      <p class="what">{rule === "each" ? "两边各藏着一个卧底" : "场上藏着一个卧底"}，认真打，顺便把卧底揪出来。</p>
    {/if}
    <!-- svelte-ignore a11y_autofocus -->
    <button class="btn btn-lg close" type="button" autofocus onclick={onclose}>知道了</button>
  </div>
</dialog>

<style>
  .idp {
    width: min(400px, calc(100vw - 32px)); max-width: none; margin: auto; padding: 0;
    border: 0; border-radius: 28px; overflow: hidden;
    color: #fff; background: #1a1720;
    box-shadow: 0 30px 80px rgb(0 0 0 / 0.5);
  }
  .idp::backdrop { background: rgb(12 10 18 / 0.75); backdrop-filter: blur(4px); }
  .idp.uc { background: linear-gradient(160deg, #e0284f, #8f1131); }
  .idp.ok.t0 { background: linear-gradient(160deg, #ffd23f, #f0a800); color: var(--alpha-ink); }
  .idp.ok.t1 { background: linear-gradient(160deg, #8064ff, #4a2ed6); }
  .wrap { position: relative; display: grid; justify-items: center; gap: 10px; padding: 34px 24px 24px; text-align: center; isolation: isolate; }
  .wrap :global(.splat) { position: absolute; z-index: -1; width: 260px; height: 260px; top: -90px; right: -90px; opacity: 0.25; filter: saturate(0) brightness(2); }
  .badge {
    display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%;
    background: rgb(255 255 255 / 0.22); box-shadow: inset 0 -4px 0 rgb(0 0 0 / 0.12);
  }
  .title { font-size: clamp(2.2rem, 11vw, 3rem); line-height: 1.05; text-shadow: 0 3px 0 rgb(0 0 0 / 0.2); }
  .what { font-weight: 700; font-size: 1rem; line-height: 1.5; }
  .note { font-size: 0.8rem; opacity: 0.8; }
  .close { --b-bg: #fff; --b-fg: #15131a; border: 0; min-width: 160px; margin-top: 8px; }

  @media (prefers-reduced-motion: no-preference) {
    .idp[open] { animation: slam 0.5s var(--ease-spring) both; }
    .idp[open]::backdrop { animation: fade 0.2s ease-out both; }
    .badge { animation: pop 0.5s var(--ease-spring) 0.2s both; }
  }
  @keyframes slam { from { opacity: 0; scale: 1.4; rotate: -6deg; } 50% { opacity: 1; } }
  @keyframes pop { from { scale: 0; } }
</style>
