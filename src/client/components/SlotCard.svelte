<script lang="ts">
  import { SPECIAL_NAMES, SUB_NAMES, WEAPON_BY_ID, img, type TaskView } from "../../shared/data";
  import Img from "./Img.svelte";
  import Icon from "./Icon.svelte";

  let {
    team,
    weaponId,
    task,
    memberName,
    isMe,
    pending = false,
    claimable,
    clearable,
    undercover = false,
    vote = "none",
    hasVoted = false,
    tally = null,
    index,
    onclaim,
    onclear,
    onvote = () => {},
  }: {
    team: 0 | 1;
    weaponId: string | null;
    task: TaskView | null;
    memberName: string | null;
    isMe: boolean;
    pending?: boolean;
    claimable: boolean;
    clearable: boolean;
    undercover?: boolean;
    /** Voting for the undercover: can I vote for this seat, and did I? */
    vote?: "none" | "can" | "mine";
    /** The person seated here has cast their vote */
    hasVoted?: boolean;
    /** Votes this seat got, shown after the reveal */
    tally?: number | null;
    index: number;
    onclaim: () => void;
    onclear: () => void;
    onvote?: () => void;
  } = $props();

  const w = $derived(weaponId ? WEAPON_BY_ID.get(weaponId) : null);
  let shaking = $state(false);
  export function shake() {
    shaking = false;
    requestAnimationFrame(() => (shaking = true));
  }
</script>

<div
  class={["slot", `t${team}`, { me: isMe, taken: !!memberName && !isMe, pending, uc: undercover, shaking, suspect: vote === "mine", votable: vote !== "none" }]}
  style:--i={index}
  onanimationend={(e) => e.animationName.includes("shake") && (shaking = false)}
>
  <button
    class="hit"
    type="button"
    disabled={!claimable && vote === "none"}
    aria-pressed={vote === "none" ? undefined : vote === "mine"}
    aria-label={vote !== "none"
      ? `${vote === "mine" ? "取消投票" : "投票给"} ${memberName}`
      : w ? `${w.name}${memberName ? `，${memberName}已入座` : "，点击入座"}` : `${index + 1} 号位`}
    onclick={() => (vote !== "none" ? onvote() : onclaim())}
  ></button>

  <div class="top">
    {#if w}
      <Img class="wimg" src={img.weapon(w.id)} alt="" />
    {:else}
      <div class="wimg ph" aria-hidden="true"><span class="display">?</span></div>
    {/if}
    <div class="meta">
      <p class="name display">{w ? w.name : "自选武器"}</p>
      {#if w}
        <p class="kit">
          <span class="kit-i" title={SUB_NAMES[w.sub]}><Img class="ki" src={img.sub(w.sub)} alt={SUB_NAMES[w.sub]} /></span>
          <span class="kit-i sp" title={SPECIAL_NAMES[w.sp]}><Img class="ki" src={img.sp(w.sp)} alt={SPECIAL_NAMES[w.sp]} /></span>
        </p>
      {/if}
    </div>
  </div>

  {#if task}
    <p class="task">
      <span class="tk" aria-hidden="true">任务</span>
      {#if task.title}<b class="tt">{task.title}</b>{/if}
      {#if task.stars}<span class="stars" role="img" aria-label="难度 {task.stars} 星">{"★".repeat(task.stars)}<i>{"★".repeat(3 - task.stars)}</i></span>{/if}
      <span class="tx">{task.text}</span>
    </p>
  {/if}

  <div class="seat">
    {#if memberName}
      <span class="who">{isMe ? `${memberName}（我）` : memberName}</span>
      {#if hasVoted}<span class="voted" title="已投票" aria-label="已投票"><Icon name="check" size={12} /></span>{/if}
      <span class="grow"></span>
      {#if vote === "mine"}<span class="ballot">我投的</span>{/if}
      {#if tally}<span class="tally">{tally} 票</span>{/if}
      {#if clearable && !isMe}
        <button class="clear" type="button" aria-label="清空 {memberName} 的座位" onclick={onclear}><Icon name="close" size={14} /></button>
      {/if}
    {:else if claimable}
      <span class="empty">点击入座</span>
    {:else}
      <span class="empty dim">空位</span>
    {/if}
  </div>

  {#if undercover}<span class="stamp display" aria-label="卧底">卧底</span>{/if}
</div>

<style>
  .slot {
    --tc: var(--alpha);
    --tc-text: var(--alpha-text);
    --tc-soft: var(--alpha-soft);
    --tc-ink: var(--alpha-ink);
    position: relative;
    display: grid;
    gap: 8px;
    padding: 10px 10px 9px;
    border-radius: 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    min-width: 0;
    transition: border-color 0.2s, background-color 0.2s;
    @media (prefers-reduced-motion: no-preference) {
      animation: rise 0.45s var(--ease-out) both;
      animation-delay: calc(var(--i) * 45ms + var(--team-delay, 0ms));
    }
  }
  .slot.t1 { --tc: var(--bravo); --tc-text: var(--bravo-text); --tc-soft: var(--bravo-soft); --tc-ink: var(--bravo-ink); --team-delay: 22ms; }
  .slot.me { border-color: var(--tc); background: linear-gradient(var(--tc-soft), var(--tc-soft)), var(--surface); box-shadow: 0 0 0 1.5px var(--tc), var(--shadow); }
  .slot.pending { opacity: 0.8; }
  .slot.shaking { animation: shake 0.4s both; }
  .hit { position: absolute; inset: 0; z-index: 1; border: 0; background: transparent; border-radius: inherit; padding: 0; }
  .hit:disabled { cursor: default; }
  .hit:not(:disabled):hover ~ .seat .empty { color: var(--tc-text); }
  .top { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 8px; align-items: center; }
  .slot :global(.wimg) {
    width: 52px; height: 52px; border-radius: 12px;
    background-color: var(--surface-2);
    object-fit: contain;
  }
  .slot :global(.wimg img) { padding: 3px; }
  .ph { display: grid; place-items: center; border: 2px dashed var(--line-strong); background: transparent !important; color: var(--faint); font-size: 1.5rem; }
  .meta { min-width: 0; display: grid; gap: 4px; }
  .name {
    font-size: 0.98rem; line-height: 1.2;
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    word-break: break-all;
  }
  .kit { display: flex; gap: 4px; }
  /* Mid grey: the icons are black-outlined white glyphs, so both parts stay visible in either theme. */
  .kit-i { width: 28px; height: 28px; padding: 2px; border-radius: 8px; background: #8f8d9b; }
  .kit-i :global(.ki) { width: 100%; height: 100%; background: none; }
  .task {
    position: relative;
    font-size: 0.8rem; line-height: 1.4; color: var(--text);
    padding: 6px 8px; border-radius: 10px;
    background: var(--surface-2);
  }
  .tt { font-weight: 750; margin-right: 4px; }
  .stars { font-size: 0.7rem; letter-spacing: -0.05em; color: var(--tc); vertical-align: 1px; }
  .stars i { font-style: normal; color: var(--line-strong); }
  .tx { display: block; margin-top: 2px; color: var(--muted); }
  .tk {
    display: inline-block; margin-right: 6px; padding: 0 5px; border-radius: 5px;
    font-size: 0.68rem; font-weight: 750; color: var(--tc-ink); background: var(--tc); vertical-align: 1px;
  }
  .seat { display: flex; align-items: center; gap: 6px; min-height: 26px; }
  .who {
    display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 999px;
    font-size: 0.8rem; font-weight: 700; max-width: 100%;
    background: var(--tc); color: var(--tc-ink);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .empty { font-size: 0.8rem; font-weight: 650; color: var(--muted); padding-left: 2px; transition: color 0.15s; }
  .empty.dim { color: var(--faint); }
  .clear {
    position: relative; z-index: 2;
    display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%;
    border: 1px solid var(--line); background: var(--surface-2); color: var(--muted);
  }
  .grow { flex: 1; }
  .voted {
    display: grid; place-items: center; flex: none; width: 18px; height: 18px; border-radius: 50%;
    background: var(--ok); color: #fff;
  }
  .ballot, .tally {
    flex: none; padding: 1px 7px; border-radius: 999px; font-size: 0.72rem; font-weight: 750;
    color: #fff; background: var(--danger);
  }
  .tally { color: var(--danger); background: color-mix(in oklab, var(--danger) 14%, var(--surface)); }
  .slot.votable .hit:hover { background: color-mix(in oklab, var(--danger) 6%, transparent); }
  .slot.suspect { border-color: var(--danger); box-shadow: 0 0 0 1.5px var(--danger), var(--shadow); }
  .stamp {
    position: absolute; z-index: 2; top: 8px; right: 8px;
    padding: 2px 8px; border: 2.5px solid var(--danger); border-radius: 8px;
    color: var(--danger); font-size: 0.95rem; rotate: 10deg; background: var(--surface);
    @media (prefers-reduced-motion: no-preference) { animation: stamp 0.45s var(--ease-spring) 0.2s both; }
  }
  .uc { border-color: color-mix(in oklab, var(--danger) 60%, transparent); }
  @keyframes stamp { from { scale: 2.2; opacity: 0; rotate: 0deg; } }
</style>
