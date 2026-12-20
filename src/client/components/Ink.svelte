<script lang="ts">
  /** Decorative ink splat. */
  let { color = "var(--primary)", variant = 0, class: cls = "" }: { color?: string; variant?: number; class?: string } = $props();
  const paths = [
    "M61 8c12-6 22 6 27 15 6 10 18 6 24 16 6 11-6 18-4 28 2 11 14 17 7 28-7 10-19 3-28 9-9 7-9 22-22 22S49 112 40 107c-10-5-24 1-30-10-5-10 6-17 4-27C12 59 0 54 4 43c4-12 18-9 26-16C38 20 49 14 61 8zm60 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM8 113a5 5 0 1 1 0 10 5 5 0 0 1 0-10z",
    "M70 6c16 1 19 18 30 23 12 6 26 2 28 16 2 15-14 18-16 30-2 13 9 26-2 35-11 10-23-1-35 3-12 3-17 17-31 14-13-3-11-18-19-27C17 92 2 92 1 79c-1-14 14-16 18-27 4-12-4-25 7-33 10-8 21 2 32-2 4-2 7-11 12-11zm52 106a7 7 0 1 1 0 14 7 7 0 0 1 0-14z",
  ];
</script>

<svg class={cls} viewBox="0 0 130 130" aria-hidden="true"><path d={paths[variant % paths.length]} fill={color} /></svg>
