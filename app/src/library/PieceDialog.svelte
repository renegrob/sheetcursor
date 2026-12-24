<!-- Renames and tags one piece, or adds tags to several. -->
<script lang="ts">
  import {tick} from "svelte";
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";
  import type {PieceRecord} from "./types.ts";

  interface Props {
    known: string[];  // the tags in use
    rename: (piece: PieceRecord, title: string, tags: string[]) => void;
    addTags: (tags: string[]) => void;
  }
  const {known, rename, addTags}: Props = $props();

  let dialog: Dialog, form: HTMLFormElement;
  let piece = $state.raw<PieceRecord | null>(null);  // null: tags for several
  let title = $state(""), words = $state("");
  const tags = $derived([...new Set(words.split(",").map(tag => tag.trim()).filter(Boolean))]);

  export async function open(chosen: PieceRecord | null) {
    piece = chosen;
    title = chosen?.title ?? "";
    words = chosen?.tags.join(", ") ?? "";
    await tick();
    dialog.open();
    form.querySelector("input")?.focus();
  }

  const toggle = (tag: string) => words = (tags.includes(tag) ? tags.filter(other => other !== tag) : [...tags, tag]).join(", ");

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    dialog.close();
    if (piece) rename(piece, title.trim() || piece.title, tags);
    else addTags(tags);
  }
</script>

<Dialog bind:this={dialog} title={piece ? t("Rename and tag") : t("Add tags")}>
  <form bind:this={form} {onsubmit}>
    {#if piece}
      <label>{t("Name")} <input bind:value={title} maxlength="120" autocomplete="off"></label>
    {/if}
    <label>{t("Tags")} <input bind:value={words} autocomplete="off" aria-describedby="tags-hint"></label>
    <small id="tags-hint">{t("Separate tags with commas.")}</small>
    {#if known.length}
      <div>
        {#each known as tag}<button type="button" class="tag" aria-pressed={tags.includes(tag)} onclick={() => toggle(tag)}>{tag}</button>{/each}
      </div>
    {/if}
    <div class="end">
      <button type="button" onclick={() => dialog.close()}>{t("Cancel")}</button>
      <button class="main">{t("Save")}</button>
    </div>
  </form>
</Dialog>

<style>
  form { display: grid; gap: 12px; }
  label { display: grid; gap: 4px; color: var(--quiet); font-size: 14px; }
  input { width: 100%; color: var(--text); font-size: 16px; }
  small { margin-top: -6px; color: var(--quiet); font-size: 14px; }
  div { display: flex; flex-wrap: wrap; gap: 8px; }
  .end { justify-content: end; gap: 10px; margin-top: 8px; }
</style>
