<script lang="ts">
  import { MAX_MEMBERS, NAME_MAX, type PublicRoom } from "../../shared/types";
  import Icon from "./Icon.svelte";
  import Sheet from "./Sheet.svelte";

  let {
    open = $bindable(false),
    room,
    myId,
    onrename,
    onkick,
    ontransfer,
    ontakeover,
    onleave,
  }: {
    open: boolean;
    room: PublicRoom;
    myId: string | null;
    onrename: (name: string) => Promise<boolean>;
    onkick: (id: string) => void;
    ontransfer: (id: string) => void;
    ontakeover: () => void;
    onleave: () => void;
  } = $props();

  const isHost = $derived(room.hostId === myId);
  const host = $derived(room.members.find((m) => m.id === room.hostId));
  const seatOf = (id: string) => {
    const r = room.round;
    if (!r) return null;
    for (const t of [0, 1] as const) {
      const i = r.teams[t].findIndex((s) => s.member === id);
      if (i >= 0) return `${t === 0 ? "A" : "B"}${i + 1}`;
    }
    return null;
  };
  const sorted = $derived(
    [...room.members].sort((a, b) => Number(b.id === room.hostId) - Number(a.id === room.hostId) || Number(b.online) - Number(a.online) || a.joinedAt - b.joinedAt),
  );

  let editing = $state(false);
  let newName = $state("");
  let menuFor = $state<string | null>(null);

  async function saveName(e: SubmitEvent) {
    e.preventDefault();
    const n = newName.trim();
    if (!n) return;
    if (await onrename(n)) editing = false;
  }
</script>

<Sheet bind:open title="成员 {room.members.length}/{MAX_MEMBERS}">
  <ul class="list">
    {#each sorted as m (m.id)}
      {const seat = $derived(seatOf(m.id))}
      <li class={{ me: m.id === myId }}>
        <span class={["dot", { on: m.online }]} title={m.online ? "在线" : "离线"}></span>
        {#if editing && m.id === myId}
          <form class="rename" onsubmit={saveName}>
            <!-- svelte-ignore a11y_autofocus -->
            <input class="input" bind:value={newName} maxlength={NAME_MAX} autofocus aria-label="新昵称" />
            <button class="btn" type="submit">保存</button>
          </form>
        {:else}
          <span class="nm">{m.name}</span>
          {#if m.id === room.hostId}<span class="crown" title="房主"><Icon name="crown" size={16} /></span>{/if}
          {#if m.id === myId}<span class="you">我</span>{/if}
          <span class="grow"></span>
          {#if seat}<span class="chip">{seat}</span>{/if}
          {#if m.id === myId}
            <button class="btn btn-icon btn-ghost" type="button" aria-label="改昵称" onclick={() => { newName = m.name; editing = true; }}><Icon name="edit" size={18} /></button>
          {:else if isHost}
            <button class="btn btn-icon btn-ghost" type="button" aria-label="管理 {m.name}" aria-expanded={menuFor === m.id} onclick={() => (menuFor = menuFor === m.id ? null : m.id)}><Icon name="more" /></button>
          {/if}
        {/if}
        {#if menuFor === m.id && isHost}
          <div class="acts">
            <button class="btn" type="button" onclick={() => { ontransfer(m.id); menuFor = null; }}><Icon name="crown" size={16} />设为房主</button>
            <button class="btn danger" type="button" onclick={() => { onkick(m.id); menuFor = null; }}>移出房间</button>
          </div>
        {/if}
      </li>
    {/each}
  </ul>

  {#if !isHost && host && !host.online}
    <div class="takeover">
      <p>房主暂时不在线。离线超过 1 分钟后可以接管房主。</p>
      <button class="btn" type="button" onclick={ontakeover}><Icon name="crown" size={16} />接管房主</button>
    </div>
  {/if}

  <button class="btn btn-ghost leave" type="button" onclick={onleave}><Icon name="logout" size={18} />离开房间</button>
</Sheet>

<style>
  .list { display: grid; gap: 4px; padding: 0; margin: 0; list-style: none; }
  li {
    display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 52px; padding: 4px 4px 4px 12px;
    border-radius: 14px; background: var(--surface-2);
  }
  li.me { box-shadow: inset 0 0 0 1.5px var(--line-strong); }
  .nm { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 50%; }
  .crown { color: var(--alpha-text); display: inline-flex; }
  .you { font-size: 0.72rem; font-weight: 750; padding: 1px 7px; border-radius: 6px; background: var(--text); color: var(--bg); }
  .grow { flex: 1; }
  .rename { display: flex; gap: 6px; flex: 1; padding: 4px 4px 4px 0; }
  .rename .input { min-height: 42px; }
  .acts { display: flex; gap: 6px; width: 100%; padding: 0 0 6px 16px; }
  .acts .btn { min-height: 38px; font-size: 0.88rem; }
  .danger { color: var(--danger); }
  .takeover { display: grid; gap: 8px; padding: 12px; border-radius: 14px; border: 1px dashed var(--line-strong); font-size: 0.85rem; color: var(--muted); }
  .takeover .btn { justify-self: start; }
  .leave { justify-self: center; color: var(--muted); }
</style>
