<script lang="ts" generics="T extends string | number">
  let {
    options,
    value,
    onchange,
    disabled = false,
    label,
    columns = 0,
  }: {
    options: { v: T; label: string }[];
    value: T;
    onchange: (v: T) => void;
    disabled?: boolean;
    label: string;
    columns?: number;
  } = $props();
  const name = `seg-${Math.random().toString(36).slice(2, 8)}`;
</script>

<div class={["seg", { disabled }]} role="radiogroup" aria-label={label} style:--cols={columns || options.length}>
  {#each options as o (o.v)}
    <label class={{ on: o.v === value }}>
      <input type="radio" {name} value={o.v} checked={o.v === value} {disabled} onchange={() => onchange(o.v)} />
      <span>{o.label}</span>
    </label>
  {/each}
</div>

<style>
  .seg {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    border-radius: 14px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  label {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 40px;
    padding: 4px 6px;
    border-radius: 10px;
    font-weight: 650;
    font-size: 0.9rem;
    color: var(--muted);
    text-align: center;
    line-height: 1.2;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s, box-shadow 0.15s;
  }
  label.on {
    background: var(--text);
    color: var(--bg);
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.18);
  }
  label:has(input:focus-visible) { outline: 3px solid var(--primary); outline-offset: 1px; }
  .disabled label { cursor: default; }
  input { position: absolute; opacity: 0; pointer-events: none; }
</style>
