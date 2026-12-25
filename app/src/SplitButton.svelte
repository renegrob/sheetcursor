<!-- A switch with an arrow that opens a menu: one button to the eye. With nothing to switch, all of it opens the menu; without `on` it is no switch but does something. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import Icon from "./practice/Icon.svelte";

  interface Props {
    on?: boolean;
    label: string;  // of the switch
    title: string;
    tour: string;  // its data-tour name
    menu: string;  // the id of the Menu
    menuLabel: string;
    disabled?: boolean;
    onclick?: () => void;
    children: Snippet;
  }
  const {on, label, title, tour, menu, menuLabel, disabled, onclick, children}: Props = $props();
</script>

<span class={["split", on !== false && !disabled && "on"]} data-tour={tour}>
  {#if onclick}
    <button aria-label={label} aria-pressed={on} {title} {disabled} {onclick}>{@render children()}</button>
  {:else}
    <button aria-label={label} title={menuLabel} aria-haspopup="menu" popovertarget={menu}>{@render children()}</button>
  {/if}
  <button class="arrow" aria-label={menuLabel} title={menuLabel} aria-haspopup="menu" popovertarget={menu} {disabled}><Icon name="more" /></button>
</span>

<style>
  /* what it looks like belongs to both parts */
  .split { display: inline-flex; border: 1px dashed var(--line); border-radius: 10px; color: var(--quiet); }
  .split.on { border: 1px solid var(--text); background: var(--surface); color: var(--text); }
  .split:hover { border-color: var(--text); }
  button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 46px; padding: 0 10px; border: 0; background: none; }
  button:disabled { border: 0; }
  .arrow { width: 28px; min-width: 0; padding: 0; border-left: 1px solid var(--line); border-radius: 0 9px 9px 0; }
  .arrow :global(svg) { width: 16px; }
  @media (any-pointer: coarse) {
    .arrow { width: 44px; }
  }
  @media (width < 400px) {
    button:not(.arrow) { min-width: 44px; }
  }
</style>
