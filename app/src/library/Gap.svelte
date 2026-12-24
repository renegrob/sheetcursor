<!-- What stands on the practice screen in the place of a page that isn't ready. -->
<script lang="ts">
  import type {Queue} from "../scanner/queue.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import PageState from "./PageState.svelte";
  import {timeText} from "./time.ts";
  import type {PageRecord} from "./types.ts";

  const {queue, page, number}: {queue: Queue; page: PageRecord; number: number} = $props();

  const reading = $derived(queue.stateOf(page.id));
</script>

<div>
  {#if reading === "reading"}
    <b>{t("Page {page} is being read", {page: number})}</b>
    <small>{t("It appears here by itself.")} {queue.running && !queue.preparing ? timeText(queue.running) : ""}</small>
    {#if queue.screenMayGoOff}<small>{t("Please keep the screen on until it is done. Here the app can't do that itself.")}</small>{/if}
  {:else}
    <b>{t("Page {page}", {page: number})}</b>
    <PageState {queue} {page} />
    {#if !reading && page.state === "waiting" && queue.pausedAt !== page.id}
      {#if queue.elsewhere}<small>{t("Another tab is reading sheet music.")}</small>
      {:else}<button onclick={() => queue.start([page.id])}>{t("Read the notes")}</button>{/if}
    {/if}
  {/if}
</div>

<style>
  div { display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 180px; padding: 12px 16px; text-align: center; }
  small { color: var(--quiet); font-size: 14px; }
</style>
