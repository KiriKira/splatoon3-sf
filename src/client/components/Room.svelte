<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { MODE_NAMES, WEAPON_BY_ID, allImageUrls, taskLine, taskView } from "../../shared/data";
  import { MAX_MEMBERS, NAME_MAX, type ClientMsg, type Settings } from "../../shared/types";
  import { RoomConn } from "../lib/conn.svelte";
  import { getName, getToken, setLastRoom, setName } from "../lib/identity";
  import { rulesSummary } from "../lib/labels";
  import { toast } from "../lib/toast.svelte";
  import { buzz } from "../lib/compat";
  import Icon from "./Icon.svelte";
  import MapPool from "./MapPool.svelte";
  import MembersSheet from "./MembersSheet.svelte";
  import RevealOverlay from "./RevealOverlay.svelte";
  import RoundStage from "./RoundStage.svelte";
  import SettingsSheet from "./SettingsSheet.svelte";
  import type SlotCard from "./SlotCard.svelte";
  import TeamBoard from "./TeamBoard.svelte";
  import UndercoverNotice from "./UndercoverNotice.svelte";
  import IdentityPopup from "./IdentityPopup.svelte";
  import ThemeButton from "./ThemeButton.svelte";

  let { code, go }: { code: string; go: (path: string) => void } = $props();

  const conn = new RoomConn(untrack(() => code), getToken());
  conn.start();
  onDestroy(() => conn.stop());

  const room = $derived(conn.room);
  const you = $derived(conn.you);
  const round = $derived(room?.round ?? null);
  const isHost = $derived(!!you?.isHost);
  const myId = $derived(you?.id ?? null);

  // ---- joining: reuse the last nickname so returning players skip the form
  let joinName = $state(getName());
  let joining = $state(false);
  let autoTried = false;
  $effect(() => {
    if (!conn.ready || you || autoTried || conn.fatal) return;
    autoTried = true;
    const saved = getName().trim();
    if (saved) void join(saved);
  });

  async function join(name: string) {
    const n = name.trim();
    if (!n) return toast("先起个昵称吧", "error");
    joining = true;
    const r = await conn.join(n);
    joining = false;
    if (r.ok) {
      setName(n);
      setLastRoom(code);
    } else toast(r.err ?? "加入失败", "error");
  }

  // ---- warm the image cache once the room is up (service worker)
  let warmed = false;
  $effect(() => {
    if (!conn.ready || warmed) return;
    warmed = true;
    const send = () => navigator.serviceWorker?.controller?.postMessage({ type: "warm", urls: allImageUrls() });
    ("requestIdleCallback" in window ? requestIdleCallback : setTimeout)(send, { timeout: 4000 } as never);
  });

  // ---- actions
  let busy = $state<string | null>(null);
  async function act(msg: ClientMsg, opts: { quiet?: boolean } = {}) {
    busy = msg.t;
    const r = await conn.send(msg);
    busy = null;
    if (!r.ok && !opts.quiet) toast(r.err ?? "操作失败", "error");
    return r.ok;
  }

  async function claim(team: 0 | 1, slot: number, card: SlotCard | undefined) {
    if (!round || !myId) return;
    const mine = round.teams[team][slot].member === myId;
    buzz(8);
    const r = await conn.send(mine ? { t: "unclaim" } : { t: "claim", team, slot });
    if (!r.ok) {
      card?.shake();
      toast(r.err ?? "没坐上", "error");
    }
  }

  // ---- seat stats
  const slots = $derived(round ? round.teams.flat() : []);
  const seated = $derived(slots.filter((s) => s.member).length);
  const mySeat = $derived(!!myId && slots.some((s) => s.member === myId));
  const hasUndercover = $derived(!!round && round.settings.undercover !== "none");

  // ---- same round, new rules → the host changed settings and the round was re-rolled
  let lastRoundKey: { no: number; rules: string } | null = null;
  $effect(() => {
    if (!round) return;
    const rules = JSON.stringify(round.settings);
    if (lastRoundKey && lastRoundKey.no === round.no && lastRoundKey.rules !== rules) toast("规则已修改，本局重新随机", "info");
    lastRoundKey = { no: round.no, rules };
  });

  // ---- right after the draw, tell every seated player whether they are the undercover
  // (once per draw; remembered per tab so a reload doesn't pop it again).
  const ID_KEY = "sr.idSeen";
  const myTeam = $derived(round && myId ? (round.teams.findIndex((t) => t.some((s) => s.member === myId)) as -1 | 0 | 1) : -1);
  let idPopup = $state(false);
  $effect(() => {
    if (!round || !hasUndercover) return;
    const key = `${code}:${round.no}`;
    // Back to seating (re-roll) → the next draw is a new one.
    if (!round.drawn) {
      if (sessionStorage.getItem(ID_KEY) === key) sessionStorage.removeItem(ID_KEY);
      idPopup = false;
      return;
    }
    if (round.phase !== "playing" || myTeam < 0 || sessionStorage.getItem(ID_KEY) === key) return;
    sessionStorage.setItem(ID_KEY, key);
    idPopup = true;
  });
  $effect(() => {
    if (round?.phase !== "playing") idPopup = false;
  });

  // ---- voting for the undercover before the reveal (seated players only)
  // A local draft makes taps feel instant; the server's copy wins once it arrives.
  let voteDraft = $state<string[] | null>(null);
  const myVote = $derived(you?.vote ? (voteDraft ?? you.vote) : null);
  const canVote = $derived(!!myVote && mySeat);
  const voteMax = $derived(Math.max(1, round?.ucCount ?? 1));
  const votedCount = $derived(round?.voted.length ?? 0);
  async function vote(member: string) {
    if (!myVote) return;
    let next: string[];
    if (myVote.includes(member)) next = myVote.filter((x) => x !== member);
    else if (myVote.length < voteMax) next = [...myVote, member];
    else if (voteMax === 1) next = [member];
    else return toast(`最多投 ${voteMax} 人，先取消一个`, "info");
    buzz(8);
    voteDraft = next;
    const r = await conn.send({ t: "vote", targets: next });
    voteDraft = null;
    if (!r.ok) toast(r.err ?? "投票失败", "error");
  }

  // ---- spectators the host lets peek
  const peek = $derived(
    round && you?.spectate
      ? you.spectate.map((x) => {
          const slot = round.teams[x.team].find((s) => s.member === x.member);
          return {
            ...x,
            name: room?.members.find((m) => m.id === x.member)?.name ?? "已离开",
            weapon: slot?.weapon ? (WEAPON_BY_ID.get(slot.weapon)?.name ?? null) : null,
            task: taskLine(taskView(x.task, round.mode)),
          };
        })
      : null,
  );

  // ---- reveal overlay: show once per round
  // Snapshot the revealed round so the overlay stays correct even if the host moves on.
  let revealSeen = 0;
  let reveal = $state<{ round: NonNullable<typeof round>; members: NonNullable<typeof room>["members"] } | null>(null);
  let firstState = true;
  $effect(() => {
    if (!round || !room) return;
    if (round.phase === "revealed" && revealSeen !== round.no) {
      revealSeen = round.no;
      // Don't replay the animation for a round that was already revealed when we opened the page.
      if (!firstState && round.reveal?.length) reveal = $state.snapshot({ round, members: room.members });
    }
    if (reveal && reveal.round.no !== round.no) reveal = null;
    firstState = false;
  });

  // ---- sheets
  let settingsOpen = $state(false);
  let membersOpen = $state(false);

  async function changeSettings(patch: Partial<Settings>) {
    return act({ t: "settings", settings: patch });
  }

  async function share() {
    const url = `${location.origin}/r/${code}`;
    const text = `来斯普拉遁私房！房间 ${code}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "SPLAT ROOM", text, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("房间链接已复制，发给小伙伴吧", "ok");
    } catch (e) {
      if ((e as DOMException)?.name !== "AbortError") toast(url, "info", 6000);
    }
  }

  async function leave() {
    await act({ t: "leave" }, { quiet: true });
    setLastRoom(null);
    go("/");
  }

  // ---- primary host action, by phase
  const primary = $derived.by(() => {
    if (!round) return { label: "开始第一局", msg: { t: "next" } as ClientMsg, disabled: false };
    if (round.phase === "seating") return { label: `等待入座 ${seated}/${slots.length}`, msg: null, disabled: true };
    if (hasUndercover && round.drawn && round.phase === "playing")
      return { label: `公布卧底 · 已投 ${votedCount}/${seated}`, msg: { t: "reveal" } as ClientMsg, disabled: false };
    return { label: "下一局", msg: { t: "next" } as ClientMsg, disabled: false };
  });

  const status = $derived.by(() => {
    if (!round) return "等房主开始第一局";
    if (round.phase === "seating") return mySeat ? `已入座，等其他人 ${seated}/${slots.length}` : "看好游戏里的队伍和武器，点对应的位置入座";
    if (round.phase === "revealed") return "等房主开始下一局";
    if (hasUndercover) return mySeat ? (myVote?.length ? "已投票，公布前都可以改" : "打完点卡片投卧底") : "卧底已就位，开打！";
    return "对局中，等房主开始下一局";
  });

  const connLabel = $derived(
    { connecting: "连接中", open: "已连接", reconnecting: "重连中", polling: "弱网模式", offline: "已离线" }[conn.status],
  );
</script>

{#if conn.fatal === "replaced"}
  <main class="center">
    <div class="card gone">
      <p class="display big">已在其他设备登录</p>
      <p class="hint">有人用同一个昵称在另一台设备进了房间 {code}，座位和身份都转到那边了。</p>
      <button class="btn btn-primary" type="button" disabled={joining} onclick={async () => {
        joining = true;
        const r = await conn.reclaim(getName().trim() || joinName);
        joining = false;
        if (!r.ok) toast(r.err ?? "没能切回来", "error");
      }}>在这台设备继续</button>
      <button class="btn btn-ghost" type="button" onclick={() => go("/")}>回首页</button>
    </div>
  </main>
{:else if conn.fatal}
  <main class="center">
    <div class="card gone">
      <p class="display big">{conn.fatal === "kicked" ? "你已被移出房间" : "房间不存在"}</p>
      <p class="hint">{conn.fatal === "kicked" ? "如有误会，找房主聊聊吧。" : `房间码 ${code} 不存在或已过期（房间创建一周后会自动清理）。`}</p>
      <button class="btn btn-primary" type="button" onclick={() => { setLastRoom(null); go("/"); }}>回首页</button>
    </div>
  </main>
{:else}
  <header class="bar">
    <button class="code" type="button" onclick={share} aria-label="分享房间链接，房间码 {code}">
      <span class="lbl">房间</span>
      <span class="display">{code}</span>
      <Icon name="share" size={16} />
    </button>
    <span class="grow"></span>
    <span class={["conn", { bad: conn.status !== "open" }]} title={connLabel}>
      {#if conn.status === "offline"}<Icon name="wifi-off" size={16} />{:else}<span class={["dot", { on: conn.status === "open" }]}></span>{/if}
      <span class="conn-t">{connLabel}</span>
    </span>
    {#if room}
      <button class="btn members" type="button" onclick={() => (membersOpen = true)} aria-label="成员 {room.members.length} 人">
        <Icon name="users" size={18} /><span>{room.members.filter((m) => m.online).length}<small>/{room.members.length}</small></span>
      </button>
    {/if}
    <ThemeButton />
  </header>

  <main class="room">
    {#if !conn.ready}
      <div class="skeleton card" aria-busy="true" aria-label="加载中"></div>
      <div class="skeleton-row"><div class="skeleton card"></div><div class="skeleton card"></div></div>
    {:else if room && !you}
      <form class="card join" onsubmit={(e) => { e.preventDefault(); void join(joinName); }}>
        <h1 class="display">加入房间 {code}</h1>
        <p class="hint">房间里已有 {room.members.length} 人{room.members.length >= MAX_MEMBERS ? "（已满，离线成员会被替换）" : ""}</p>
        <div class="field">
          <label for="jn">你的昵称</label>
          <!-- svelte-ignore a11y_autofocus -->
          <input id="jn" class="input" bind:value={joinName} maxlength={NAME_MAX} placeholder="比如：鱿鱼须" autocomplete="nickname" autofocus={!joinName} enterkeyhint="go" />
          <p class="hint">只在本网页显示，不是游戏内 ID。下次打开链接会直接进入；和房间里已有的昵称相同会顶替那个人（换设备时用）。</p>
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit" disabled={joining} aria-busy={joining}>
          <span class="label">{joining ? "加入中…" : "加入"}</span><Icon name="arrow" />
        </button>
      </form>
    {:else if room}
      {#if round}
        {#key round.no + ":" + round.map}
          <RoundStage {round} recent={room.recent} />
        {/key}

        {#if hasUndercover && round.phase === "seating"}
          <div class="banner">
            <p><b>对号入座</b>进游戏后看自己被分到哪队、用哪把武器，点下面对应的位置。坐满 {slots.length} 人后自动抽卧底。</p>
            <div class="prog" style:--p={slots.length ? seated / slots.length : 0} aria-label="已入座 {seated}/{slots.length}"><span></span></div>
            {#if isHost && seated > 0 && seated < slots.length}
              <button class="btn small" type="button" disabled={busy === "draw"} onclick={() => act({ t: "draw" })}>人到不齐？按已入座的 {seated} 人抽卧底</button>
            {/if}
          </div>
        {:else if hasUndercover && round.drawn && round.phase === "playing"}
          {#if you?.undercover}
            <UndercoverNotice task={you.undercover.task} mode={round.mode} />
          {:else if mySeat}
            <p class="clean t{myTeam}"><Icon name="check" size={18} /><span><b>你不是卧底</b>{round.settings.undercover === "each" ? "两边各藏着一个卧底" : "场上藏着一个卧底"}，找出来！</span></p>
          {:else if peek}
            <section class="banner peek">
              <p><b>观战视角</b>房主允许观战的人提前看卧底，别剧透哦。</p>
              <ul>
                {#each peek as u (u.member)}
                  <li class="t{u.team}">
                    <span class="who-n">{u.name}</span>
                    <span class="who-s">{u.team === 0 ? "ALPHA" : "BRAVO"}{u.weapon ? ` · ${u.weapon}` : ""}</span>
                    {#if u.task}<span class="who-t">秘密任务：{u.task}</span>{/if}
                  </li>
                {/each}
              </ul>
            </section>
          {:else}
            <p class="banner muted">本局你在观战。卧底已经抽好了，看看你能不能猜出来。</p>
          {/if}
          {#if canVote}
            <div class="banner vote">
              <p>
                <b>投票猜卧底</b>点你怀疑的人的卡片{voteMax > 1 ? `，最多投 ${voteMax} 人` : ""}，公布前都可以改。票数实时公开，投给谁不公开。
                {myVote?.length ? "" : "还没投。"}
              </p>
              <div class="prog" style:--p={seated ? votedCount / seated : 0} aria-label="已投票 {votedCount}/{seated}"><span></span></div>
              <p class="vote-n">已投 {votedCount}/{seated}</p>
            </div>
          {/if}
        {/if}

        {#key round.no + ":" + round.teams.flat().map((s) => s.weapon).join()}
          <TeamBoard
            {round}
            members={room.members}
            {myId}
            pendingSeat={conn.optimisticSeat}
            {isHost}
            peek={you?.spectate?.map((x) => x.member) ?? []}
            myVote={canVote ? myVote : null}
            onvote={vote}
            onclaim={claim}
            onclear={(team, slot) => act({ t: "clearSeat", team, slot })}
          />
        {/key}
        {#if !hasUndercover && round.phase === "playing"}
          <p class="tip">可选：点你在游戏里用的那把武器入座，方便大家对照。</p>
        {/if}
      {:else}
        <section class="lobby card">
          <p class="display big">{isHost ? "人齐了就开始吧" : "等房主开始"}</p>
          <p class="hint">把房间链接发给要一起玩的人（最多 {MAX_MEMBERS} 人，每局最多 8 人对战）。</p>
          <button class="btn" type="button" onclick={share}><Icon name="link" size={18} />复制 / 分享房间链接</button>
          <ul class="who">
            {#each room.members as m (m.id)}
              <li class={{ off: !m.online }}><span class={["dot", { on: m.online }]}></span>{m.name}{#if m.id === room.hostId}<Icon name="crown" size={14} />{/if}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if room.settings.map === "norepeat"}
        <MapPool
          pool={room.mapPool}
          current={round?.map ?? null}
          {isHost}
          ontoggle={(id) => act({ t: "mapToggle", map: id })}
          onreset={() => act({ t: "mapReset" })}
        />
      {/if}
    {/if}
  </main>

  {#if room && you}
    <footer class="dock">
      <div class="dock-in">
        <button class="rules" type="button" onclick={() => (settingsOpen = true)} aria-label="玩法规则">
          <Icon name="sliders" size={18} />
          <span class="chips">{rulesSummary(room.settings, (m) => MODE_NAMES[m].replace("真格", "")).join(" · ")}</span>
        </button>
        {#if isHost}
          <div class="host">
            {#if round && round.phase !== "revealed"}
              <button class="btn btn-icon" type="button" aria-label="重随本局" title="重随本局" disabled={busy === "reroll"} onclick={() => act({ t: "reroll" })}>
                <Icon name="dice" />
              </button>
            {/if}
            <button
              class="btn btn-primary btn-lg go"
              type="button"
              disabled={primary.disabled || !!busy}
              aria-busy={!!busy && busy === primary.msg?.t}
              onclick={() => primary.msg && act(primary.msg)}
            >
              <span class="label">{primary.label}</span>
              {#if !primary.disabled}<Icon name="arrow" />{/if}
            </button>
          </div>
        {:else}
          <p class="status">{status}</p>
        {/if}
      </div>
    </footer>

    <SettingsSheet bind:open={settingsOpen} settings={room.settings} editable={isHost} onchange={changeSettings} />
    <MembersSheet
      bind:open={membersOpen}
      {room}
      {myId}
      onrename={(n) => act({ t: "rename", name: n }).then((ok) => { if (ok) setName(n); return ok; })}
      onkick={(id) => act({ t: "kick", member: id })}
      ontransfer={(id) => act({ t: "transfer", member: id })}
      ontakeover={() => act({ t: "takeover" })}
      onleave={leave}
    />
  {/if}

  {#if idPopup && round && myTeam >= 0}
    <IdentityPopup
      undercover={!!you?.undercover}
      task={you?.undercover?.task ?? null}
      mode={round.mode}
      rule={round.settings.undercover}
      team={myTeam as 0 | 1}
      onclose={() => (idPopup = false)}
    />
  {/if}

  {#if reveal}
    <RevealOverlay round={reveal.round} members={reveal.members} {myId} onclose={() => (reveal = null)} />
  {/if}
{/if}

<style>
  .bar {
    position: sticky; top: 0; z-index: 10;
    display: flex; align-items: center; gap: 6px;
    padding: calc(8px + var(--safe-t)) 10px 8px 12px;
    background: color-mix(in oklab, var(--bg) 82%, transparent);
    backdrop-filter: blur(14px) saturate(1.4);
    -webkit-backdrop-filter: blur(14px) saturate(1.4);
    border-bottom: 1px solid var(--line);
  }
  .grow { flex: 1; }
  .code {
    display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px 0 10px;
    border: 0; border-radius: 12px; background: var(--text); color: var(--bg);
  }
  .code .lbl { font-size: 0.75rem; font-weight: 700; opacity: 0.7; }
  .code .display { font-size: 1.2rem; letter-spacing: 0.12em; }
  .conn { display: inline-flex; align-items: center; gap: 6px; font-size: 0.78rem; font-weight: 650; color: var(--muted); padding: 0 4px; }
  .conn.bad { color: var(--alpha-text); }
  @media (max-width: 380px) { .conn-t { display: none; } }
  .members { min-height: 40px; padding: 0 12px; gap: 6px; }
  .members small { color: var(--muted); font-weight: 600; }

  .room {
    width: min(760px, 100%);
    margin: 0 auto;
    padding: 14px 12px calc(110px + var(--safe-b));
    display: grid; gap: 12px;
  }
  .center { min-height: 100dvh; display: grid; place-items: center; padding: 20px; }
  .gone { display: grid; gap: 12px; justify-items: center; padding: 28px 22px; text-align: center; max-width: 380px; }
  .big { font-size: 1.6rem; }

  .skeleton { height: 210px; background: linear-gradient(90deg, transparent, var(--line), transparent) 0 0 / 200% 100%, var(--surface); }
  .skeleton-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .skeleton-row .skeleton { height: 340px; }
  @media (prefers-reduced-motion: no-preference) { .skeleton { animation: shimmer 1.4s linear infinite; } }

  .join { display: grid; gap: 14px; padding: 20px; width: min(460px, 100%); margin: 6vh auto 0; }
  .join h1 { font-size: 1.5rem; }

  .lobby { display: grid; gap: 12px; justify-items: start; padding: 20px; }
  .who { display: flex; flex-wrap: wrap; gap: 6px; padding: 0; margin: 4px 0 0; list-style: none; }
  .who li { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; background: var(--surface-2); font-weight: 650; font-size: 0.9rem; color: var(--text); }
  .who li.off { color: var(--faint); }
  .who li :global(svg) { color: var(--alpha-text); }

  .banner {
    display: grid; gap: 10px; padding: 12px 14px; border-radius: 16px;
    background: var(--surface); border: 1px solid var(--line); font-size: 0.88rem;
  }
  .banner b { margin-right: 8px; font-family: var(--font-display); font-weight: 400; font-size: 1rem; }
  .banner.muted { color: var(--muted); }
  .clean {
    display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 16px; font-size: 0.88rem;
    background: var(--alpha-soft); border: 1px solid color-mix(in oklab, var(--alpha) 40%, transparent);
  }
  .clean.t1 { background: var(--bravo-soft); border-color: color-mix(in oklab, var(--bravo) 40%, transparent); }
  .clean :global(svg) { flex: none; color: var(--ok); }
  .clean b { margin-right: 8px; font-family: var(--font-display); font-weight: 400; font-size: 1.05rem; }
  .vote { border-color: color-mix(in oklab, var(--danger) 35%, transparent); }
  .vote .prog span { background: var(--danger); }
  .vote-n { font-size: 0.78rem; font-weight: 700; color: var(--muted); margin-top: -4px; }
  .peek { border-color: color-mix(in oklab, var(--danger) 45%, transparent); }
  .peek ul { display: grid; gap: 6px; padding: 0; margin: 0; list-style: none; }
  .peek li {
    display: grid; grid-template-columns: auto 1fr; align-items: baseline; gap: 2px 10px;
    padding: 8px 12px; border-radius: 12px; background: var(--alpha-soft);
  }
  .peek li.t1 { background: var(--bravo-soft); }
  .who-n { font-family: var(--font-display); font-size: 1.1rem; color: var(--danger); }
  .who-s { font-size: 0.78rem; font-weight: 700; color: var(--muted); }
  .who-t { grid-column: 1 / -1; font-size: 0.82rem; }
  .prog { height: 6px; border-radius: 9px; background: var(--surface-2); overflow: hidden; }
  .prog span { display: block; height: 100%; width: calc(var(--p) * 100%); background: linear-gradient(90deg, var(--alpha), var(--primary), var(--bravo)); border-radius: inherit; transition: width 0.4s var(--ease-out); }
  .btn.small { min-height: 36px; font-size: 0.82rem; justify-self: start; }
  .tip { text-align: center; font-size: 0.8rem; color: var(--faint); }

  .dock {
    position: fixed; inset: auto 0 0; z-index: 20;
    padding: 10px 12px calc(10px + var(--safe-b));
    background: color-mix(in oklab, var(--bg) 86%, transparent);
    backdrop-filter: blur(16px) saturate(1.4);
    -webkit-backdrop-filter: blur(16px) saturate(1.4);
    border-top: 1px solid var(--line);
  }
  .dock-in { width: min(760px, 100%); margin: 0 auto; display: flex; align-items: center; gap: 10px; }
  .rules {
    display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;
    min-height: 48px; padding: 0 12px; border-radius: 14px;
    border: 1px solid var(--line); background: var(--surface); color: var(--text); text-align: left;
  }
  .rules :global(svg) { flex: none; color: var(--muted); }
  .chips { font-size: 0.8rem; font-weight: 650; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .host { display: flex; gap: 8px; flex: none; }
  .host .btn-icon { width: 54px; min-height: 54px; }
  .go { min-width: 150px; }
  .status { flex: 1.3; font-size: 0.85rem; font-weight: 650; color: var(--muted); text-align: right; }
  @media (max-width: 400px) {
    .go { min-width: 0; padding: 0 1.1em; }
    .chips { font-size: 0.74rem; }
  }
</style>
