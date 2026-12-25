<!-- One of several entries of a Menu of which one is chosen. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import Icon from "./practice/Icon.svelte";

  const {checked, onclick, children}: {checked: boolean; onclick: () => void; children: Snippet} = $props();
</script>

<button role="menuitemradio" aria-checked={checked} tabindex="-1" {onclick}>
  <span>{#if checked}<Icon name="tick" />{/if}</span>{@render children()}
</button>

<style>
  [aria-checked="true"] { font-weight: 700; }
  span { flex: none; width: 24px; height: 24px; }
</style>
