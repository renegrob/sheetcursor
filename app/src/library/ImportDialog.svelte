<!-- Reads an export file and adds the pieces that are ticked. -->
<script lang="ts">
  import {SvelteSet} from "svelte/reactivity";
  import {busy as begin} from "../busy.ts";
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";
  import {BackupError, importPieces, readBackup, type Backup} from "./backup.ts";
  import type {Library} from "./library.svelte.ts";
  import {EXAMPLE, type WholePiece} from "./types.ts";
  import Problem from "./Problem.svelte";
  import {reasonFor} from "./problem.ts";

  const {library, onimported}: {library: Library; onimported: (count: number) => void} = $props();

  let dialog: Dialog, input: HTMLInputElement;
  let backup = $state.raw<Backup | null>(null), failure = $state.raw<unknown>(null);  // of reading the file
  let busy = $state(false), problem = $state.raw<unknown>(null);  // of adding the pieces
  let reading: File | undefined;  // the last one, if several were chosen quickly
  const chosen = new SvelteSet<string>();
  const isThere = (id: string) => library.pieces.some(piece => piece.id === id);

  /**
   * Every device has the example. Its own pages in the file are missing here if there is only the one that comes with the app,
   * and no copy from an earlier import.
   */
  const hasMore = ({piece, pages}: WholePiece) => piece.id === EXAMPLE && pages.some(({page}) => !page.example)
    && library.pieces.some(({id, pages}) => id === EXAMPLE && pages.length === 1)
    && !library.pieces.some(other => other.id !== EXAMPLE && other.title === piece.title && other.pages.length === pages.length);

  /** Asks for the file. */
  export const open = () => input.click();

  async function read() {
    const file = input.files?.[0];
    input.value = "";  // so that the same file can be chosen again
    if (!file) return;
    reading = file;
    backup = failure = problem = null;
    chosen.clear();
    dialog.open();
    try {
      const found = await readBackup(file);
      if (reading !== file) return;
      for (const whole of found.pieces) if (!isThere(whole.piece.id) || hasMore(whole)) chosen.add(whole.piece.id);
      backup = found;
    } catch (error) {
      if (!(error instanceof BackupError)) console.error(error);
      if (reading === file) failure = error;
    }
  }

  async function add() {
    const end = begin();
    problem = null;
    busy = true;
    try {
      await importPieces(library, backup!, [...chosen]);
      dialog.close();
      onimported(chosen.size);
    } catch (error) {
      console.error(error);
      problem = error;
    } finally {
      end();
      busy = false;
    }
  }

  const reason = $derived.by(() => {
    const kind = failure instanceof BackupError ? failure.kind : null;
    if (kind === "newer") return t("This file comes from a newer version of SheetCursor. Close its other tabs and reload this one to update the app, then try again. Nothing was changed.");
    if (kind === "other") return t("This is not a file that SheetCursor exported. Nothing was changed.");
    if (kind === "damaged") return t("This file is damaged. Nothing was changed.");
    return t("This file can't be opened. Nothing was changed.");
  });
</script>

<input bind:this={input} type="file" accept=".zip,application/zip" hidden onchange={read}>
<Dialog bind:this={dialog} title={failure ? t("Import") : t("Choose what to import")} mayClose={() => !busy}>
  {#if failure}
    <p role="alert">{reason}</p>
  {:else if !backup}
    <p role="status">{t("The file is being checked…")}</p>
  {:else}
    <ul>
      {#each backup.pieces as {piece: {id, title, pages}} (id)}
        <li>
          <label>
            <input type="checkbox" disabled={busy}
              bind:checked={() => chosen.has(id), on => { if (on) chosen.add(id); else chosen.delete(id); }}>
            <span>
              <b>{title}</b>
              <small>
                {pages.length === 1 ? t("1 page") : t("{n} pages", {n: pages.length})}
                {#if isThere(id)}· {t("Already in the library. Importing adds a second copy.")}{/if}
              </small>
            </span>
          </label>
        </li>
      {/each}
    </ul>
  {/if}
  <div>
    {#if backup}
      <button disabled={busy} onclick={() => dialog.close()}>{t("Cancel")}</button>
      <button class="main" disabled={busy || !chosen.size} onclick={add}>{chosen.size ? t("Import {n}", {n: chosen.size}) : t("Import")}</button>
    {:else}
      <button onclick={() => dialog.close()}>{failure ? t("Close") : t("Cancel")}</button>
    {/if}
  </div>
  {#if problem}<Problem text={reasonFor(problem)} close={() => problem = null} />{/if}
</Dialog>

<style>
  p { margin: 0; }
  ul { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
  label { display: flex; align-items: center; gap: 12px; min-height: 52px; cursor: pointer; }
  input { flex: none; width: 22px; height: 22px; margin: 0 0 0 2px; accent-color: var(--text); }
  span { display: grid; min-width: 0; overflow-wrap: anywhere; }
  small { color: var(--quiet); font-size: 14px; }
  div { display: flex; flex-wrap: wrap; justify-content: end; gap: 10px; margin-top: 20px; }
</style>
