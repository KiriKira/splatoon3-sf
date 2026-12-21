<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  import { closeModal, isModalOpen, openModal } from "../lib/compat";

  let { open = $bindable(false), title, children, footer }: {
    open: boolean;
    title: string;
    children: Snippet;
    footer?: Snippet;
  } = $props();

  let dlg = $state<HTMLDialogElement>();
  const titleId = `sheet-${Math.random().toString(36).slice(2, 8)}`;

  // Exit animation needs overlay + discrete display transitions; elsewhere animate via data-closing.
  function canAnimateExit() {
    return CSS.supports?.("overlay", "auto") ?? false;
  }

  async function animateClose() {
    if (!dlg || !isModalOpen(dlg)) return;
    if (!canAnimateExit() && typeof dlg.getAnimations === "function") {
      dlg.setAttribute("data-closing", "");
      const anims = dlg.getAnimations({ subtree: false });
      await Promise.race([
        Promise.allSettled(anims.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 300)),
      ]);
      dlg.removeAttribute("data-closing");
    }
    closeModal(dlg);
  }

  $effect(() => {
    if (!dlg) return;
    if (open && !isModalOpen(dlg)) openModal(dlg);
    else if (!open && isModalOpen(dlg)) void animateClose();
  });

  function onCancel(e: Event) {
    e.preventDefault();
    open = false;
  }

  // Light dismiss: press and release both outside the panel.
  let downOutside = false;
  const outside = (e: PointerEvent) => {
    const r = dlg!.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
</script>

<dialog
  bind:this={dlg}
  class="sheet"
  aria-labelledby={titleId}
  oncancel={onCancel}
  onclose={() => (open = false)}
  onpointerdown={(e) => (downOutside = outside(e))}
  onpointerup={(e) => { if (downOutside && outside(e)) open = false; }}
>
  <div class="sheet-inner">
    <div class="sheet-grip" aria-hidden="true"></div>
    <div class="sheet-head">
      <h1 id={titleId}>{title}</h1>
      <button class="btn btn-icon btn-ghost" type="button" aria-label="关闭" onclick={() => (open = false)}>
        <Icon name="close" />
      </button>
    </div>
    {@render children()}
    {#if footer}<div class="foot">{@render footer()}</div>{/if}
  </div>
</dialog>

<style>
  .foot {
    position: sticky;
    bottom: -22px;
    margin: 0 -20px -22px;
    padding: 12px 20px 22px;
    background: linear-gradient(transparent, var(--surface) 30%);
  }
</style>
