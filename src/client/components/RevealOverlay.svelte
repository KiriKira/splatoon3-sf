<script lang="ts">
  import { WEAPON_BY_ID, img, taskLine, taskView, type ModeId } from "../../shared/data";
  import type { PublicMember, PublicRound } from "../../shared/types";
  import Ink from "./Ink.svelte";
  import { buzz, openModal } from "../lib/compat";

  let { round, members, myId, onclose }: { round: PublicRound; members: PublicMember[]; myId: string | null; onclose: () => void } = $props();

  let dlg = $state<HTMLDialogElement>();
  $effect(() => {
    if (dlg) openModal(dlg);
    buzz([20, 60, 40]);
  });

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? "已离开";
  // Votes: an undercover is "caught" when nobody got more votes than them.
  const votes = $derived(Object.entries(round.votes ?? {}));
  const tally = $derived.by(() => {
    const n = new Map<string, number>();
    for (const [, list] of votes) for (const id of list) n.set(id, (n.get(id) ?? 0) + 1);
    return n;
  });
  const top = $derived(Math.max(0, ...tally.values()));
  const list = $derived(
    (round.reveal ?? []).map((r) => {
      const slot = round.teams[r.team].find((s) => s.member === r.member);
      const got = tally.get(r.member) ?? 0;
      return {
        ...r,
        name: nameOf(r.member),
        weapon: slot?.weapon ? WEAPON_BY_ID.get(slot.weapon) : null,
        taskText: taskLine(taskView(r.task, round.mode as ModeId)),
        got,
        verdict: votes.length ? (got > 0 && got >= top ? "被揪出来了！" : "成功潜伏！") : null,
        guessers: votes.filter(([voter, l]) => voter !== r.member && l.includes(r.member)).map(([voter]) => nameOf(voter)),
      };
    }),
  );
</script>

<dialog bind:this={dlg} class="reveal" aria-labelledby="reveal-title" oncancel={(e) => { e.preventDefault(); onclose(); }}>
  <div class="wrap">
    <Ink class="splat s1" color="var(--primary)" />
    <Ink class="splat s2" color="var(--alpha)" variant={1} />
    <Ink class="splat s3" color="var(--bravo)" />
    <p class="kicker display" id="reveal-title">卧底是……</p>
    <div class="cards">
      {#each list as u, i (u.member)}
        <div class="who t{u.team}" style:--i={i}>
          {#if u.weapon}<img src={img.weapon(u.weapon.id)} alt="" width="72" height="72" />{/if}
          <div>
            <p class="nm display">{u.name}{u.member === myId ? "（你）" : ""}</p>
            <p class="sub">{u.team === 0 ? "ALPHA" : "BRAVO"}{u.weapon ? ` · ${u.weapon.name}` : ""}</p>
            {#if u.taskText}<p class="tsk">任务：{u.taskText}</p>{/if}
            {#if u.verdict}
              <p class="vt"><b>{u.verdict}</b>{u.got} 票{u.guessers.length ? ` · 猜中：${u.guessers.join("、")}` : ""}</p>
            {/if}
          </div>
        </div>
      {/each}
    </div>
    <!-- svelte-ignore a11y_autofocus -->
    <button class="btn btn-lg close" type="button" autofocus onclick={onclose}>知道了</button>
  </div>
</dialog>

<style>
  .reveal {
    width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0;
    border: 0; background: transparent; color: #fff; overflow: hidden;
  }
  .reveal::backdrop { background: rgb(12 10 18 / 0.9); }
  .wrap { position: relative; display: grid; place-content: center; justify-items: center; gap: 22px; height: 100%; padding: 24px; }
  .wrap :global(.splat) { position: absolute; width: 60vmin; height: 60vmin; opacity: 0.9; z-index: -1; }
  .wrap :global(.s1) { top: 8%; left: -12vmin; }
  .wrap :global(.s2) { bottom: 4%; right: -14vmin; width: 48vmin; height: 48vmin; }
  .wrap :global(.s3) { top: -18vmin; right: 6%; width: 34vmin; height: 34vmin; }
  .kicker { font-size: clamp(1.6rem, 7vw, 2.6rem); text-shadow: 0 3px 0 rgb(0 0 0 / 0.35); }
  .cards { display: grid; gap: 14px; width: min(420px, 88vw); }
  .who {
    display: flex; align-items: center; gap: 14px; padding: 14px 18px; border-radius: 20px;
    background: var(--alpha); color: var(--alpha-ink);
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.4), inset 0 -4px 0 rgb(0 0 0 / 0.15);
    rotate: -2deg;
  }
  .who.t1 { background: var(--bravo); color: var(--bravo-ink); rotate: 2deg; }
  .who img { flex: none; filter: drop-shadow(0 3px 0 rgb(0 0 0 / 0.25)); }
  .nm { font-size: clamp(1.6rem, 8vw, 2.3rem); line-height: 1.1; word-break: break-all; }
  .sub { font-weight: 700; opacity: 0.8; font-size: 0.85rem; }
  .tsk { margin-top: 4px; font-size: 0.85rem; font-weight: 600; }
  .vt { margin-top: 6px; font-size: 0.85rem; font-weight: 650; }
  .vt b { display: inline-block; margin-right: 6px; padding: 1px 8px; border-radius: 8px; background: rgb(0 0 0 / 0.22); color: #fff; font-weight: 800; }
  .close { --b-bg: #fff; --b-fg: #15131a; border: 0; min-width: 160px; }

  @media (prefers-reduced-motion: no-preference) {
    .reveal[open]::backdrop { animation: fade 0.25s ease-out both; }
    .wrap :global(.splat) { animation: splat 0.7s var(--ease-spring) both; }
    .wrap :global(.s2) { animation-delay: 0.08s; }
    .wrap :global(.s3) { animation-delay: 0.16s; }
    .kicker { animation: rise 0.4s var(--ease-out) 0.15s both; }
    .who { animation: slam 0.55s var(--ease-spring) both; animation-delay: calc(0.75s + var(--i) * 0.22s); }
    .close { animation: fade 0.3s ease-out 1.3s both; }
  }
  @media (prefers-reduced-motion: reduce) {
    .who, .kicker { animation: fade 0.3s ease-out both; }
  }
  @keyframes splat { from { scale: 0; rotate: -30deg; } }
  @keyframes slam { from { opacity: 0; scale: 1.8; rotate: -12deg; } 40% { opacity: 1; } }
</style>
