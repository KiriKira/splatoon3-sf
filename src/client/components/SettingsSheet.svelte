<script lang="ts">
  import { untrack } from "svelte";
  import { MODE_IDS, MODE_NAMES, img } from "../../shared/data";
  import type { Settings } from "../../shared/types";
  import { MAP_RULES, MODE_RULES, TASK_RULES, TEAM_SIZES, UNDERCOVER_RULES, WEAPON_RULES } from "../lib/labels";
  import Segmented from "./Segmented.svelte";
  import Sheet from "./Sheet.svelte";

  let {
    open = $bindable(false),
    settings,
    roundSettings,
    editable,
    onchange,
  }: {
    open: boolean;
    settings: Settings;
    roundSettings: Settings | null;
    editable: boolean;
    onchange: (patch: Partial<Settings>) => Promise<boolean>;
  } = $props();

  // Local copy so taps apply instantly; server state wins once it arrives.
  let draft = $state<Settings>(untrack(() => ({ ...settings })));
  let inflight = 0;
  $effect(() => {
    const s = settings;
    if (inflight === 0) draft = { ...s };
  });

  async function set(patch: Partial<Settings>) {
    const next = { ...draft, ...patch };
    if (next.task === "undercover" && next.undercover === "none") {
      if (patch.undercover === "none") next.task = "none";
      else next.undercover = "one";
    }
    draft = next;
    inflight++;
    const ok = await onchange(patch);
    inflight--;
    if (!ok || inflight === 0) draft = { ...settings };
  }

  const changed = $derived(
    !!roundSettings && (Object.keys(draft) as (keyof Settings)[]).some((k) => draft[k] !== roundSettings[k]),
  );
  const desc = (list: { v: string | number; desc?: string }[], v: string | number) => list.find((x) => x.v === v)?.desc;
</script>

<Sheet bind:open title="玩法规则">
  {#if !editable}<p class="note">只有房主可以修改规则。</p>{/if}

  <section class="group">
    <h2>武器</h2>
    <Segmented label="武器规则" options={WEAPON_RULES} value={draft.weapon} disabled={!editable} columns={3} onchange={(v) => set({ weapon: v })} />
    <p class="desc">{desc(WEAPON_RULES, draft.weapon)}{draft.weapon !== "none" && draft.weapon !== "random" ? "；两队可能相同也可能不同" : ""}</p>
  </section>

  <section class="group">
    <h2>模式</h2>
    <Segmented label="模式规则" options={MODE_RULES} value={draft.mode} disabled={!editable} onchange={(v) => set({ mode: v })} />
    {#if draft.mode === "fixed"}
      <div class="modes" role="radiogroup" aria-label="固定模式">
        {#each MODE_IDS as m}
          <label class={{ on: draft.fixedMode === m }}>
            <input type="radio" name="fixedMode" checked={draft.fixedMode === m} disabled={!editable} onchange={() => set({ fixedMode: m })} />
            <img src={img.mode(m)} alt="" width="36" height="36" />
            <span>{MODE_NAMES[m].replace("真格", "")}</span>
          </label>
        {/each}
      </div>
    {:else}
      <p class="desc">随机但不扎堆：上一局的模式很少连着出，绝不会连续三局相同。</p>
    {/if}
  </section>

  <section class="group">
    <h2>地图</h2>
    <Segmented label="地图规则" options={MAP_RULES} value={draft.map} disabled={!editable} onchange={(v) => set({ map: v })} />
    <p class="desc">{desc(MAP_RULES, draft.map)}</p>
  </section>

  <section class="group">
    <h2>任务</h2>
    <Segmented label="任务规则" options={TASK_RULES} value={draft.task} disabled={!editable} onchange={(v) => set({ task: v })} />
    {#if desc(TASK_RULES, draft.task)}<p class="desc">{desc(TASK_RULES, draft.task)}</p>{/if}
  </section>

  <section class="group">
    <h2>卧底</h2>
    <Segmented label="卧底规则" options={UNDERCOVER_RULES} value={draft.undercover} disabled={!editable} onchange={(v) => set({ undercover: v })} />
    {#if draft.undercover !== "none"}
      <p class="desc">{desc(UNDERCOVER_RULES, draft.undercover)}。武器确定后大家按游戏里的队伍和武器对号入座，坐满后系统自动抽卧底，只有卧底本人能看到。</p>
    {/if}
  </section>

  <section class="group">
    <h2>对战人数</h2>
    <Segmented label="对战人数" options={TEAM_SIZES} value={draft.teamSize} disabled={!editable} onchange={(v) => set({ teamSize: v })} />
    <p class="desc">{draft.teamSize === 0 ? "按在线人数自动分队，最多 4v4，多出来的人观战。" : "固定人数，多出来的人观战。"}</p>
  </section>

  {#if changed}<p class="pending">规则改动将在下一局（或重随本局）生效</p>{/if}
</Sheet>

<style>
  .group { display: grid; gap: 8px; }
  h2 { font-size: 0.85rem; font-weight: 750; color: var(--muted); letter-spacing: 0.04em; }
  .desc { font-size: 0.82rem; color: var(--muted); }
  .note { font-size: 0.85rem; color: var(--muted); padding: 10px 12px; border-radius: 12px; background: var(--surface-2); }
  .pending { font-size: 0.85rem; font-weight: 650; color: var(--primary); text-align: center; }
  .modes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .modes label {
    position: relative; display: grid; justify-items: center; gap: 2px; padding: 8px 4px;
    border-radius: 14px; border: 1.5px solid var(--line); cursor: pointer;
    font-size: 0.82rem; font-weight: 700; color: var(--muted);
    transition: border-color 0.15s, background-color 0.15s;
  }
  .modes label img { border-radius: 10px; background: light-dark(#1c1b22, #0d0c11); padding: 3px; }
  .modes label.on { border-color: var(--primary); color: var(--text); background: color-mix(in oklab, var(--primary) 8%, transparent); }
  .modes label:has(input:focus-visible) { outline: 3px solid var(--primary); outline-offset: 1px; }
  .modes input { position: absolute; opacity: 0; pointer-events: none; }
</style>
