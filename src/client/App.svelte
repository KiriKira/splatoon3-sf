<script lang="ts">
  import Home from "./components/Home.svelte";
  import Room from "./components/Room.svelte";
  import Toasts from "./components/Toasts.svelte";

  let path = $state(location.pathname);
  const roomCode = $derived(/^\/r\/([A-Za-z0-9]{4,6})\/?$/.exec(path)?.[1]?.toUpperCase() ?? null);

  function go(to: string) {
    if (to === path) return;
    const swap = () => {
      history.pushState(null, "", to);
      path = to;
      scrollTo(0, 0);
    };
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(swap);
    else swap();
  }
  addEventListener("popstate", () => (path = location.pathname));

  $effect(() => {
    document.title = roomCode ? `房间 ${roomCode} · SPLAT ROOM` : "SPLAT ROOM · 斯普拉遁私房助手";
    if (roomCode && location.pathname !== `/r/${roomCode}`) history.replaceState(null, "", `/r/${roomCode}`);
  });
</script>

{#if roomCode}
  {#key roomCode}<Room code={roomCode} {go} />{/key}
{:else}
  <Home {go} />
{/if}
<Toasts />
