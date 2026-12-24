<!-- What became of reading a page, and what can be done about it. Nothing for one that went well. -->
<script lang="ts">
  import {save} from "../download/file.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {troubleOf} from "./trouble.ts";
  import {hasNotes, type PageRecord} from "./types.ts";

  // explained: a problem of the queue is told elsewhere on the screen
  const {queue, page, explained = false}: {queue: Queue; page: PageRecord; explained?: boolean} = $props();

  const reading = $derived(queue.stateOf(page.id));
  const trouble = $derived(!explained && queue.pausedAt === page.id ? troubleOf(queue) : null);
  const reason = $derived.by(() => {
    if (page.reason === "memory") return t("This device had too little memory for this page. Close other tabs and apps, then try again.");
    if (page.reason === "time") return t("This page took too long to read. The next try gets more time.");
    if (page.reason === "unreadable") return t("The notes on this page could not be made out.");
    return t("Something went wrong while this page was read.");
  });

  /** For a bug report, so its name doesn't tell the piece. */
  function saveRaw() {
    save(new File([JSON.stringify(page.unusable)], "sheetcursor-reading.json", {type: "application/json"}));
  }
</script>

{#if reading === "reading"}
  <small>{queue.preparing ? t("Getting ready to read…") : t("Being read…")}</small>
{:else if reading === "queued"}
  <small>{t("Will be read soon")}</small>
{:else if trouble}
  <small class="failed" role="alert">{trouble.text}</small>
  <span class="buttons"><button onclick={trouble.action.run}>{trouble.action.text}</button></span>
{:else if page.state === "waiting" && !hasNotes(page)}
  <small>{t("Not read yet")}</small>
{:else if page.state === "failed" || page.state === "empty"}
  <small class={{failed: page.state === "failed"}}>{page.state === "failed" ? reason : t("No sheet music was found on this page.")}</small>
  {#if hasNotes(page)}<small>{t("The notes from before are kept.")}</small>{/if}
  <span class="buttons">
    <button onclick={() => queue.retry(page.id)}>{t("Try again")}</button>
    {#if page.unusable}<button onclick={saveRaw}>{t("Save the raw reading")}</button>{/if}
  </span>
  {#if page.unusable}<small>{t("The raw reading helps to find the mistake. It contains the notes of the sheet.")}</small>{/if}
{/if}

<style>
  small { color: var(--quiet); font-size: 14px; line-height: 1.35; }
  .failed { color: var(--warning); }
  .buttons { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0; }
  button { padding: 4px 10px; font-size: 14px; line-height: 1.2; }
</style>
