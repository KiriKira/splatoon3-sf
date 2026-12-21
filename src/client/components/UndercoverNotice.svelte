<script lang="ts">
  import { taskLine, taskView, type ModeId } from "../../shared/data";
  import type { TaskRef } from "../../shared/types";

  /** Shown only on the undercover's own screen. */
  let { task, mode }: { task: TaskRef | null; mode: ModeId } = $props();
  const text = $derived(taskLine(taskView(task, mode)));
</script>

<section class="uc" role="alert">
  <p class="title display">你是卧底</p>
  <p class="what">{text ? `秘密任务：${text}` : "暗中帮对面赢，别被发现"}</p>
</section>

<style>
  .uc {
    display: grid; gap: 4px; padding: 14px 16px; border-radius: var(--radius);
    border: 2px solid var(--danger);
    background: color-mix(in oklab, var(--danger) 12%, var(--surface));
    @media (prefers-reduced-motion: no-preference) { animation: pop 0.5s var(--ease-spring) both; }
  }
  .title { font-size: 1.6rem; line-height: 1.15; color: var(--danger); }
  .what { font-weight: 650; }
  @keyframes pop { from { opacity: 0; scale: 0.92; } }
</style>
