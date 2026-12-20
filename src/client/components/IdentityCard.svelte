<script lang="ts">
  import { taskRefText, type ModeId } from "../../shared/data";
  import type { TaskRef, UndercoverRule } from "../../shared/types";

  /**
   * Every seated player gets the same-looking card and must press-and-hold to
   * peek, so nobody can tell the undercover apart by glancing at screens.
   */
  let { undercover, rule, mode }: { undercover: { task: TaskRef | null } | null; rule: UndercoverRule; mode: ModeId } = $props();
  let peek = $state(false);
  const task = $derived(taskRefText(undercover?.task, mode));

  function down(e: PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    peek = true;
    navigator.vibrate?.(12);
  }
  const up = () => (peek = false);
</script>

<button
  type="button"
  class={["id card", { peek, bad: peek && !!undercover }]}
  aria-pressed={peek}
  onpointerdown={down}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={(e) => (e.key === " " || e.key === "Enter") && (peek = true)}
  onkeyup={up}
  onblur={up}
  oncontextmenu={(e) => e.preventDefault()}
>
  <span class="face front" aria-hidden={peek}>
    <span class="eye display">?</span>
    <span class="txt"><b>你的身份</b><small>按住查看 · 松手隐藏，小心旁边的人偷看</small></span>
  </span>
  <span class="face back" aria-live="polite">
    {#if peek}
      {#if undercover}
        <b class="display role">你是卧底</b>
        {#if task}<span class="mission">秘密任务：{task}</span>
        {:else}<span class="mission">暗中让己方输掉，别被发现</span>{/if}
      {:else}
        <b class="display role">你是好人</b>
        <span class="mission">{rule === "each" ? "两队各藏着一名卧底，留意你的队友" : "场上藏着一名卧底，留意可疑的人"}</span>
      {/if}
    {/if}
  </span>
</button>

<style>
  .id {
    position: relative;
    display: grid; width: 100%; min-height: 84px; padding: 0;
    text-align: left; overflow: hidden;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none;
    border: 1.5px dashed var(--line-strong);
  }
  .face { grid-area: 1 / 1; display: flex; align-items: center; gap: 14px; padding: 14px 16px; transition: opacity 0.12s; }
  .back { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; opacity: 0; }
  .peek .front { opacity: 0; }
  .peek .back { opacity: 1; }
  .peek { border-style: solid; border-color: var(--ok); background: color-mix(in oklab, var(--ok) 10%, var(--surface)); }
  .peek.bad { border-color: var(--danger); background: color-mix(in oklab, var(--danger) 12%, var(--surface)); }
  .eye {
    display: grid; place-items: center; width: 48px; height: 48px; flex: none; border-radius: 14px;
    background: var(--text); color: var(--bg); font-size: 1.6rem;
  }
  .txt { display: grid; }
  .txt b { font-size: 1.05rem; }
  .txt small { color: var(--muted); font-size: 0.8rem; }
  .role { font-size: 1.5rem; }
  .bad .role { color: var(--danger); }
  .mission { font-size: 0.9rem; font-weight: 600; }
</style>
