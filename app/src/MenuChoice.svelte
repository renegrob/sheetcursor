<!-- One of the entries of a Menu of which one is chosen, or with `several` one that is on or off by itself. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import Icon from "./practice/Icon.svelte";

  const {checked, several = false, onclick, children}: {checked: boolean; several?: boolean; onclick: () => void; children: Snippet} = $props();
</script>

<button role={several ? "menuitemcheckbox" : "menuitemradio"} aria-checked={checked} tabindex="-1" {onclick}>
  <span>{#if checked}<Icon name="tick" />{/if}</span>{@render children()}
</button>

<style>
  [aria-checked="true"] { font-weight: 700; }
  span { flex: none; width: 24px; height: 24px; }
</style>
