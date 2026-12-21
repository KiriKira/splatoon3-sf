<script lang="ts">
  import { SPECIAL_NAMES, SUB_NAMES, familyName, img, taskView } from "../../shared/data";
  import type { PublicMember, PublicRound, TeamTheme } from "../../shared/types";
  import SlotCard from "./SlotCard.svelte";

  let {
    round,
    members,
    myId,
    pendingSeat,
    isHost,
    peek = [],
    myVote = null,
    onclaim,
    onclear,
    onvote = () => {},
  }: {
    round: PublicRound;
    members: PublicMember[];
    myId: string | null;
    pendingSeat: { team: 0 | 1; slot: number } | "none" | null;
    isHost: boolean;
    /** Undercovers a spectator is allowed to see before the reveal */
    peek?: string[];
    /** My current vote while voting is open (null = I can't vote) */
    myVote?: string[] | null;
    onvote?: (member: string) => void;
    onclaim: (team: 0 | 1, slot: number, card: SlotCard | undefined) => void;
    onclear: (team: 0 | 1, slot: number) => void;
  } = $props();

  const nameOf = (id: string | null) => (id ? (members.find((m) => m.id === id)?.name ?? "已离开") : null);
  const seatsLocked = $derived(round.drawn || round.phase === "revealed");
  const undercovers = $derived(new Set([...(round.reveal?.map((r) => r.member) ?? []), ...peek]));
  const cards: Record<string, SlotCard | undefined> = $state({});
  const voted = $derived(new Set(round.voted));
  const tally = $derived.by(() => {
    const n = new Map<string, number>();
    for (const list of Object.values(round.votes ?? {})) for (const id of list) n.set(id, (n.get(id) ?? 0) + 1);
    return n;
  });
  const voteState = (id: string | null): "none" | "can" | "mine" =>
    !myVote || !id || id === myId ? "none" : myVote.includes(id) ? "mine" : "can";

  function themeLabel(t: TeamTheme) {
    if (t.kind === "special") return { name: SPECIAL_NAMES[t.id], icon: img.sp(t.id) };
    if (t.kind === "sub") return { name: SUB_NAMES[t.id], icon: img.sub(t.id) };
    return { name: familyName(t.id), icon: null };
  }

  /** Apply the optimistic seat so taps feel instant. */
  function memberAt(team: 0 | 1, i: number): { id: string | null; pending: boolean } {
    const real = round.teams[team][i].member;
    if (!myId || pendingSeat === null) return { id: real, pending: false };
    if (pendingSeat === "none") return real === myId ? { id: null, pending: true } : { id: real, pending: false };
    if (pendingSeat.team === team && pendingSeat.slot === i) return { id: real && real !== myId ? real : myId, pending: real !== myId };
    return real === myId ? { id: null, pending: true } : { id: real, pending: false };
  }
</script>

<div class="board">
  {#each [0, 1] as const as t}
    {const theme = $derived(round.themes[t])}
    <section class="team t{t}" aria-label={t === 0 ? "Alpha 队" : "Bravo 队"}>
      <header>
        <h2 class="display">{t === 0 ? "ALPHA" : "BRAVO"}</h2>
        {#if theme}
          {const lab = $derived(themeLabel(theme))}
          <span class="theme" title={lab.name}>
            {#if lab.icon}<img src={lab.icon} alt="" width="18" height="18" />{/if}
            <span>{lab.name}</span>
          </span>
        {/if}
      </header>
      <div class="slots">
        {#each round.teams[t] as slot, i (i)}
          {const m = $derived(memberAt(t, i))}
          <SlotCard
            bind:this={cards[`${t}-${i}`]}
            team={t}
            index={i}
            weaponId={slot.weapon}
            task={taskView(slot.task, round.mode)}
            memberName={nameOf(m.id)}
            isMe={!!myId && m.id === myId}
            pending={m.pending}
            claimable={!!myId && !seatsLocked && (!m.id || m.id === myId)}
            clearable={isHost && !seatsLocked}
            undercover={!!m.id && undercovers.has(m.id)}
            vote={voteState(m.id)}
            hasVoted={!!m.id && round.phase === "playing" && voted.has(m.id)}
            tally={m.id && round.votes ? (tally.get(m.id) ?? 0) : null}
            onvote={() => m.id && onvote(m.id)}
            onclaim={() => onclaim(t, i, cards[`${t}-${i}`])}
            onclear={() => onclear(t, i)}
          />
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .board { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .team { display: grid; gap: 8px; align-content: start; min-width: 0; }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    min-height: 34px; padding: 4px 6px 4px 12px; border-radius: 12px;
    background: var(--alpha); color: var(--alpha-ink);
  }
  .t1 header { background: var(--bravo); color: var(--bravo-ink); }
  h2 { font-size: 1.05rem; letter-spacing: 0.06em; }
  .theme {
    display: inline-flex; align-items: center; gap: 4px; min-width: 0;
    height: 24px; padding: 0 8px 0 4px; border-radius: 999px;
    background: rgb(0 0 0 / 0.18); font-size: 0.75rem; font-weight: 700;
  }
  .theme span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .theme img { flex: none; width: 20px; height: 20px; padding: 1px; border-radius: 50%; background: #8f8d9b; }
  .slots { display: grid; gap: 8px; }
  @media (min-width: 760px) {
    .board { gap: 16px; }
  }
</style>
