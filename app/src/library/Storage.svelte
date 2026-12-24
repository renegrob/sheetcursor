<!-- How much is stored on this device, and whether the browser keeps it. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import {sizeText} from "./size.ts";

  const {library}: {library: Library} = $props();  // not a temporary one
  const id = $props.id();

  let estimate = $state.raw<{usage: number; quota: number} | null>(null);
  $effect(() => {
    void library.pieces;  // new after every change
    let old = false;
    navigator.storage?.estimate().then(({usage, quota}) => {
      if (!old) estimate = usage !== undefined && quota ? {usage, quota} : null;
    }, () => {});  // then there is nothing to show
    return () => { old = true; };
  });
</script>

{#if estimate || library.persistent === false}
  <section aria-labelledby={id}>
    <h2 {id}>{t("Storage on this device")}</h2>
    {#if estimate}
      <div class="meter"><div style:width="{Math.min(100, estimate.usage / estimate.quota * 100)}%"></div></div>
      <p>{t("About {used} of about {all} is used. That includes your sheet music and the app.", {used: sizeText(estimate.usage), all: sizeText(estimate.quota)})}</p>
      <small>{t("Browsers only give an estimate.")}</small>
    {/if}
    {#if library.persistent === false}
      <p>{t("This browser doesn't promise to keep your sheet music. It may delete it when space runs low, so export a backup.")}</p>
    {/if}
  </section>
{/if}

<style>
  section { display: grid; gap: 8px; padding: 18px; border-radius: 12px; background: var(--panel); }
  h2 { margin: 0; font-size: 19px; line-height: 1.3; }
  p { max-width: 75ch; margin: 0; }
  small { color: var(--quiet); font-size: 14px; }
  .meter { height: 10px; border-radius: 5px; background: var(--line); overflow: hidden; }
  .meter div { min-width: 4px; height: 100%; background: var(--text); }
</style>
