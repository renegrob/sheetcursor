<!-- Makes an export file, says what is in it, and saves or shares it. Pieces count as backed up only once the file is there. -->
<script module lang="ts">
  /** Not in every browser, so TypeScript doesn't know it. */
  type AskPlace = (options: {suggestedName: string; types: {accept: Record<string, string[]>}[]}) => Promise<FileSystemFileHandle>;
</script>

<script lang="ts">
  import {tick} from "svelte";
  import {busy as begin} from "../busy.ts";
  import Dialog from "../Dialog.svelte";
  import {fileName, save as startDownload} from "../download/file.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {makeBackup} from "./backup.ts";
  import type {Library} from "./library.svelte.ts";
  import {sizeText} from "./size.ts";
  import type {PieceRecord} from "./types.ts";
  import {ZipError} from "./zip.ts";

  interface Props {
    library: Library;
    onexported: (pieces: PieceRecord[], message: string) => void;  // the pieces as they are in the file
  }
  const {library, onexported}: Props = $props();

  let dialog: Dialog, saveButton = $state<HTMLElement>(), question = $state<HTMLElement>();
  let asked: PieceRecord[] = [];  // to export, the last time
  let pieces = $state.raw<PieceRecord[]>([]), file = $state.raw<File | null>(null);  // what is in the file
  let leftOut = $state.raw<string[]>([]);  // which pieces are not in the file, and why
  let problem = $state(""), busy = $state(false), downloading = $state(false), draftsLeft = $state(false);
  // A computer saves files; its browser may say that it can share them, too.
  const canShare = $derived(file && matchMedia("(pointer: coarse)").matches && navigator.canShare?.({files: [file]}));

  /** `everything`: the person may expect that pages not added yet are in the file, too. */
  export async function open(chosen: PieceRecord[], everything = false) {
    const mine = asked = [...chosen];  // from before the file is made: a change meanwhile makes a piece "not backed up" again
    pieces = mine;
    file = null;
    problem = "";
    leftOut = [];
    busy = downloading = draftsLeft = false;
    dialog.open();
    try {
      const [{file: data, left, gone}, drafts] = await Promise.all([makeBackup(library, mine.map(piece => piece.id)), everything ? library.drafts() : []]);
      if (asked !== mine) return;
      draftsLeft = drafts.length > 0;
      pieces = mine.filter(piece => ![...left, ...gone].includes(piece.id));
      if (data) file = new File([data], nameOf(pieces), {type: data.type});
      const namesOf = (ids: string[]) => mine.filter(piece => ids.includes(piece.id)).map(piece => piece.title).join(", ");
      const damaged = {names: namesOf(left)}, deleted = {names: namesOf(gone)};
      leftOut = [
        ...left.length ? [data ? t("This can't be exported, because what is stored of it is damaged: {names}. The file has the others.", damaged)
          : t("This can't be exported, because what is stored of it is damaged: {names}", damaged)] : [],
        ...gone.length ? [t("Not in the file, because it was deleted meanwhile: {names}", deleted)] : [],
      ];
    } catch (error) {
      console.error(error);
      if (asked === mine) problem = error instanceof ZipError ? t("This is too much for one file. Select fewer pieces and export them one after the other.")
        : t("The export did not work. Nothing was changed.");
    }
  }

  function nameOf(pieces: PieceRecord[]): string {
    return fileName(pieces.length === 1 ? pieces[0].title : `sheetcursor-${new Date().toLocaleDateString("sv")}`, "zip");  // like 2026-12-31
  }

  function finish(exported: PieceRecord[], message: string, notes = leftOut) {
    onexported(exported, [message, ...notes].join(" "));
  }

  /** The person closed the browser's window. Later, an AbortError has another reason. */
  const cancelled = Symbol();
  const unlessCancelled = (error: unknown) => { throw (error as Error).name === "AbortError" ? cancelled : error; };

  /** The window may be closed, or used for the next export, while the browser is still at it. */
  async function handOver(work: (file: File) => Promise<string>, failed: string) {
    const mine = asked, exported = pieces, notes = leftOut, end = begin();
    problem = "";
    busy = true;
    try {
      const message = await work(file!);
      if (asked === mine) dialog.close();
      finish(exported, message, notes);
    } catch (error) {
      if (error === cancelled) return;
      console.error(error);
      if (asked === mine) problem = failed;
    } finally {
      end();
      if (asked === mine) busy = false;
    }
  }

  function save() {
    const askPlace = (window as {showSaveFilePicker?: AskPlace}).showSaveFilePicker;
    if (!askPlace) return download();
    void handOver(async file => {
      const place = await askPlace.call(window, {suggestedName: file.name, types: [{accept: {"application/zip": [".zip"]}}]})
        .catch(unlessCancelled);
      const writable = await place.createWritable();
      try {
        await writable.write(file);
        await writable.close();  // only now the file is there
      } catch (error) {
        await writable.abort().catch(() => {});
        throw error;
      }
      return t("Saved as {file}", {file: place.name});
    }, t("The file could not be saved. Perhaps there is no space left. Try another place."));
  }
  const share = () => handOver(async file => {
    await navigator.share({files: [file]}).catch(unlessCancelled);
    return t("The file was shared.");
  }, t("This device can't share the file. Save it instead."));

  /** The browser doesn't tell whether a download is refused, cancelled or finds no space. So the person has to. */
  async function download() {
    startDownload(file!);
    problem = "";
    downloading = true;
    await tick();
    question?.focus();
  }
  function confirm() {
    dialog.close();
    finish(pieces, t("Saved as {file}", {file: file!.name}));
  }
  async function tryAgain() {
    downloading = false;
    await tick();
    saveButton?.focus();
  }
</script>

{#snippet missing()}
  {#each leftOut as note}<p class="problem" role="alert">{note}</p>{/each}
{/snippet}

<Dialog bind:this={dialog} title={t("Export")}>
  {#if downloading}
    <p class="question" bind:this={question} tabindex="-1">{t("The download of {file} has started. Is the file there?", {file: file!.name})}</p>
    <p class="quiet">{t("Only then do the pieces count as backed up.")}</p>
    {@render missing()}
    <div>
      <button onclick={tryAgain}>{t("Not yet")}</button>
      <button class="main" onclick={confirm}>{t("Yes, it's saved")}</button>
    </div>
  {:else}
    <p>{t("The file has the pictures and notes, names, tags and checked marks. With “Import” you get everything back, on another device too.")}</p>
    <p class="size" role="status">
      {#if pieces.length}{pieces.length === 1 ? t("1 piece") : t("{n} pieces", {n: pieces.length})}{/if}{#if file}{" "}· {sizeText(file.size)}{:else if !problem && !leftOut.length}{" "}· {t("The file is being made…")}{/if}
    </p>
    {#if draftsLeft}<p>{t("Pages that were not added yet are not in the file.")}</p>{/if}
    <p class="quiet">{t("Please respect copyright: don't pass the file on without permission.")}</p>
    {@render missing()}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <div>
      <button onclick={() => dialog.close()}>{t("Cancel")}</button>
      {#if canShare}<button disabled={busy} onclick={share}>{t("Share")}</button>{/if}
      <button class="main" bind:this={saveButton} disabled={!file || busy} onclick={save}>{t("Save")}</button>
    </div>
  {/if}
</Dialog>

<style>
  p { margin: 0 0 12px; overflow-wrap: anywhere; }
  .size, .question { font-weight: bold; }
  .question { outline: none; }
  .quiet { color: var(--quiet); font-size: 14px; }
  .problem { color: var(--warning); }
  div { display: flex; flex-wrap: wrap; justify-content: end; gap: 10px; margin-top: 20px; }
</style>
