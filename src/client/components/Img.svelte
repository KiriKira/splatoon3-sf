<script lang="ts">
  /** Image that reserves its box, shows a soft shimmer while loading and fades in. */
  let { src, alt = "", class: cls = "", eager = false }: { src: string; alt?: string; class?: string; eager?: boolean } = $props();
  let loaded = $state(false);
  let failed = $state(false);
  let el = $state<HTMLImageElement>();
  $effect(() => {
    src;
    loaded = false;
    failed = false;
    // Already in memory cache → no flash.
    if (el?.complete && el.naturalWidth) loaded = true;
  });
</script>

<span class={["img", cls, { loaded, failed }]}>
  <img
    bind:this={el}
    {src}
    {alt}
    draggable="false"
    decoding="async"
    loading={eager ? "eager" : "lazy"}
    onload={() => (loaded = true)}
    onerror={() => (failed = true)}
  />
</span>

<style>
  .img {
    position: relative;
    display: block;
    overflow: hidden;
    background: linear-gradient(90deg, transparent 0%, var(--line) 50%, transparent 100%) 0 0 / 200% 100%, var(--surface-2);
    @media (prefers-reduced-motion: no-preference) {
      animation: shimmer 1.4s linear infinite;
    }
  }
  .img.loaded, .img.failed { background: none; animation: none; }
  img {
    width: 100%;
    height: 100%;
    object-fit: inherit;
    opacity: 0;
    transition: opacity 0.25s ease-out;
  }
  .loaded img { opacity: 1; }
</style>
