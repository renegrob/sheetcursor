<!-- The line in the library about pages from an earlier visit that were neither added nor discarded. -->
<script lang="ts">
  import {onMount} from "svelte";
  import DeleteDialog from "../library/DeleteDialog.svelte";
  import type {Library} from "../library/library.svelte.ts";
  import Problem from "../library/Problem.svelte";
  import {reasonFor} from "../library/problem.ts";
  import type {DraftRecord} from "../library/types.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {discardDraft, waitingDraft} from "./draft.ts";

  const {library, goOn, ongone}: {library: Library; goOn: (draft: string) => Promise<void>; ongone: () => void} = $props();

  let draft = $state.raw<DraftRecord | null>(null), problem = $state.raw<unknown>(null);
  let question: DeleteDialog;

  async function look() { draft = await waitingDraft(library).catch(() => null); }
  onMount(look);

  async function attempt(work: () => Promise<void>) {
    problem = null;
    try {
      await work();
    } catch (error) {
      console.error(error);
      problem = error;
    }
    await look();
  }
  async function discard() {
    const {id} = draft!;
    await attempt(() => discardDraft(library, id));
    if (!draft) ongone();
  }
</script>

<svelte:document onvisibilitychange={() => { if (!document.hidden) void look(); }} />

{#if draft}
  {const {id, pages} = $derived(draft)}
  <section aria-label={t("Pages that were not added yet")}>
    <span>{pages.length === 1 ? t("1 page was not added yet") : t("{n} pages were not added yet", {n: pages.length})}</span>
    <div>
      <button onclick={() => question.open()}>{t("Discard")}</button>
      <button class="main" onclick={() => attempt(() => goOn(id))}>{t("Go on")}</button>
    </div>
  </section>
{/if}
<DeleteDialog bind:this={question} title={t("Discard these pages?")} action={t("Discard")} ondelete={discard}>
  {t("They are not in your library yet.")}
</DeleteDialog>
{#if problem}<Problem text={reasonFor(problem)} close={() => problem = null} />{/if}

<style>
  section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 8px 8px 18px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  span { flex: 1 1 130px; line-height: 1.25; }
  div { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
