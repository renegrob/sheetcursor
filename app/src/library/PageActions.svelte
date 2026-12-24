<!-- What moves a page in a list or takes it out. -->
<script lang="ts">
  import Icon from "../practice/Icon.svelte";
  import {t} from "../text/i18n.svelte.ts";

  interface Props {
    page: number;  // from 1
    of: number;
    removes: string;  // the name of the button that takes the page out
    move: (by: 1 | -1) => void;
    remove: () => void;
    grab: (event: PointerEvent) => void;
  }
  const {page, of, removes, move, remove, grab}: Props = $props();
</script>

<div>
  {#if of > 1}
    <button class="move" aria-label={t("Move page {page} up", {page})} title={t("Move page {page} up", {page})}
      disabled={page === 1} onclick={() => move(-1)}><Icon name="up" /></button>
    <button class="move" aria-label={t("Move page {page} down", {page})} title={t("Move page {page} down", {page})}
      disabled={page === of} onclick={() => move(1)}><Icon name="down" /></button>
  {/if}
  <button class="delete" aria-label={removes} title={removes} onclick={remove}><Icon name="delete" /></button>
  {#if of > 1}
    <!-- svelte-ignore a11y_no_static_element_interactions (the buttons beside it do the same) -->
    <span class="grip" title={t("Drag the page to its place")} onpointerdown={grab}><Icon name="grip" /></span>
  {/if}
</div>

<style>
  div { flex: none; display: flex; gap: 4px; }
  button, span { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; }
  button { border-color: transparent; background: none; }
  button:hover:enabled { background: var(--panel); }
  button:disabled { opacity: 0.4; }
  span { color: var(--quiet); cursor: grab; touch-action: none; }
  :global(.dragged) span { cursor: grabbing; }

  @media (width < 560px) {
    div { grid-column: 1 / -1; justify-content: space-between; }
  }
</style>
