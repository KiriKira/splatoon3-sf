<script lang="ts">
  import { renderedDark, toggleScheme, watchScheme } from "../lib/theme";
  import Icon from "./Icon.svelte";
  let dark = $state(renderedDark());
  watchScheme(() => (dark = renderedDark()));
</script>

<button class="btn btn-icon btn-ghost" type="button" aria-label={dark ? "切换到浅色模式" : "切换到深色模式"} onclick={() => (dark = toggleScheme())}>
  <Icon name={dark ? "sun" : "moon"} />
</button>
