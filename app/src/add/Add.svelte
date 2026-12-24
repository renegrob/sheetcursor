<!-- The window for adding sheet music: take or choose the pictures, check them, put them in order, and add them as one piece. -->
<script lang="ts">
  import {onMount, tick, untrack} from "svelte";
  import Dialog from "../Dialog.svelte";
  import {refocus} from "../focus.ts";
  import DeleteDialog from "../library/DeleteDialog.svelte";
  import type {Library} from "../library/library.svelte.ts";
  import Notices from "../library/Notices.svelte";
  import Problem from "../library/Problem.svelte";
  import {reasonFor} from "../library/problem.ts";
  import {isolate} from "../offline/isolate.ts";
  import Icon from "../practice/Icon.svelte";
  import {language, t} from "../text/i18n.svelte.ts";
  import {Adding, isPoor, type NewPage, type Problem as FileProblem} from "./adding.svelte.ts";
  import Camera from "./Camera.svelte";
  import {Draft} from "./draft.ts";
  import Pictures from "./Pictures.svelte";

  const PATIENCE = 5000;  // ms

  const {library, onadded}: {library: Library; onadded: (piece: string) => void} = $props();

  const adding = new Adding(), draft = new Draft(untrack(() => library));
  let dialog: Dialog, question: DeleteDialog, camera: Camera, content: HTMLElement, files: HTMLInputElement, photo: HTMLInputElement;
  let instead = "";  // the page that the next picture replaces
  let opening = 0;  // counts how often the window was opened and closed
  let isReady = Promise.resolve(true);  // for pictures; false if the window was closed before
  let starting = $state(false), saving = $state(false), problem = $state.raw<unknown>(null);
  const some = $derived(adding.pages.length > 0);
  const left = $derived(adding.pages.filter(page => !page.picture).length);
  const poor = $derived(adding.pages.flatMap((page, i) => isPoor(page) ? [i + 1] : []));

  /** With pages from an earlier visit, if `waiting` is their draft. Nothing opens if another tab has it by now. */
  export async function open(waiting = "") {
    const found = waiting ? await draft.open(waiting) : null;
    if (waiting && !found) return;
    if (found) adding.restore(found.title, found.pages);
    dialog.open();
    isReady = found ? Promise.resolve(true) : prepare(++opening);
    await isReady;
  }
  /** The page may be loaded again here, so until then no picture is taken, and none of the last draft may be left. */
  async function prepare(mine: number): Promise<boolean> {
    starting = true;
    const late = new Promise<string>(done => setTimeout(done, PATIENCE, "unknown"));  // the storage may never answer; no reload then
    if (!await Promise.race([draft.settled(), late])) await isolate(() => mine === opening);
    if (mine !== opening) return false;
    starting = false;
    return true;
  }
  $effect(() => { if (adding.pages) problem = null; });  // it was about the pages from before
  $effect(() => draft.save(adding.title, adding.pages.filter(page => page.picture)));

  // A phone or tablet has a camera app, which a file field opens. On a computer the app shows the camera itself, if there is one.
  const touch = matchMedia("(pointer: coarse)").matches;
  let hasCamera = $state(touch);
  onMount(() => {
    const devices = navigator.mediaDevices;  // missing where the address is not secure
    if (touch || !devices) return;
    const look = async () => { hasCamera = (await devices.enumerateDevices().catch(() => [])).some(({kind}) => kind === "videoinput"); };
    void look();
    devices.addEventListener("devicechange", look);
    return () => devices.removeEventListener("devicechange", look);
  });

  function takePicture(page = "") {
    instead = page;
    if (touch) photo.click();
    else void camera.open();
  }
  function chooseFiles(page = "") {
    instead = page;
    files.click();
  }
  const replace = ({id, camera}: NewPage) => camera && hasCamera ? takePicture(id) : chooseFiles(id);

  async function take(taken: Iterable<File>, camera: boolean) {
    const old = instead;
    if (!await isReady) return;
    const row = adding.pages.findIndex(({id}) => id === old) + 1;
    await adding.add(taken, {instead: old, camera});
    if (row) await refocus(content, `li:nth-child(${row}) .replace`);
  }
  function onchange({currentTarget}: Event) {
    const field = currentTarget as HTMLInputElement, chosen = [...field.files!];
    field.value = "";  // so that the same file can be chosen again
    void take(chosen, field === photo);
  }

  function mayClose() {
    if (some && !saving) question.open();
    return !some;
  }
  /** A phone's back button can close all windows without asking. */
  function onclose() {
    if (!some) {
      opening++;
      starting = false;
      return adding.clear();
    }
    question.close();
    dialog.open();
    if (!saving) question.open();
  }
  function discard() {
    problem = null;
    adding.clear();
    dialog.close();
  }

  async function save() {
    saving = true;
    problem = null;
    let piece = "";
    try {
      const pages = adding.pages.map(({id, picture}) => ({id, ...picture!}));
      piece = await library.add(adding.title.trim() || t("New piece"), pages, await draft.settled());
    } catch (error) {
      console.error(error);
      problem = error;
    }
    saving = false;
    await tick();
    if (!piece) return refocus(content, ".save");
    discard();
    onadded(piece);
  }

  const numbers = (all: number[]) => new Intl.ListFormat(language(), {type: "unit"}).format(all.map(String));
  function say({kind, name, missing = []}: FileProblem): string {
    if (kind === "picture") return t("“{name}” can't be opened. This browser doesn't know this kind of picture, or the file is damaged. Try a JPG or PNG.", {name});
    if (kind === "locked") return t("“{name}” is locked with a password. Save a copy without one and add that.", {name});
    if (kind === "damaged") return t("“{name}” can't be opened. It may be damaged.", {name});
    if (kind === "rest") return t("Some pages of “{name}” could not be opened: {pages}. The file may be damaged.", {name, pages: numbers(missing)});
    return t("“{name}” can't be opened, because the part of the app that opens PDFs could not be downloaded. Check the connection and try again.", {name});
  }
</script>

<svelte:window onbeforeunload={event => { if (some) event.preventDefault(); }} />

<Dialog bind:this={dialog} title={t("Add sheet music")} {mayClose} {onclose}>
  <div class="content" bind:this={content} inert={starting || saving}>
    {#if starting}<p role="status">{t("Getting ready…")}</p>{/if}
    {#if adding.problems.length}
      <div class="problems" role="alert">{#each adding.problems as problem, i (i)}<p>{say(problem)}</p>{/each}
        <button aria-label={t("Close")} title={t("Close")} onclick={() => adding.problems = []}>×</button></div>
    {/if}
    {#if !some}
      <p>{t("Take or choose a picture of every page (JPG or PNG), or choose a PDF. You can check the pages and put them in order before you add them.")}</p>
    {:else}
      <Pictures {adding} {replace} />
    {/if}
    <div class="choose">
      {#if hasCamera}
        <button class={{main: !some}} onclick={() => takePicture()}><Icon name="camera" />{some ? t("Take the next page") : t("From camera")}</button>
      {/if}
      <button class={{main: !some}} onclick={() => chooseFiles()}><Icon name="file" />{some ? t("Add more pictures or PDF") : t("Choose pictures or PDF")}</button>
    </div>
    {#if some}
      <form onsubmit={event => { event.preventDefault(); void save(); }}>
        {#if problem}<Problem inline text={reasonFor(problem)} close={() => problem = null} />{/if}
        <p role="status">
          {#if saving}{t("Adding…")}
          {:else if left}{t("{n} still to check", {n: left})}
          {:else if poor.length}{t("Pages to look at again: {pages}", {pages: numbers(poor)})}{/if}
        </p>
        <label>{t("Name")} <input bind:value={adding.title} maxlength="120" autocomplete="off" placeholder={t("New piece")}></label>
        <button class="main save" disabled={adding.busy || saving}>{t("Add to library")}</button>
      </form>
    {:else}
      <p class="tip">{t("Photos work best from straight above, in even light, with the whole page in view and sharp notes.")}</p>
      <Notices temporary={library.temporary} adding />
    {/if}
    <input type="file" hidden bind:this={files} accept="image/*,application/pdf,.pdf" multiple {onchange}>
    <input type="file" hidden bind:this={photo} accept="image/*" capture="environment" {onchange}>
  </div>

  <Camera bind:this={camera} ontaken={picture => take([picture], true)} />
  <DeleteDialog bind:this={question} title={t("Discard these pages?")} action={t("Discard")} ondelete={discard}>
    {t("They are not in your library yet.")}
  </DeleteDialog>
</Dialog>

<style>
  .content { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
  p { margin: 0; }
  .choose { display: flex; flex-wrap: wrap; gap: 10px; }
  .choose button { flex: 1 1 220px; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 52px; line-height: 1.2; }
  .tip { color: var(--quiet); font-size: 14px; }
  .problems { position: relative; display: grid; gap: 8px; min-height: 52px; padding: 12px 56px 12px 14px; border: 1px solid var(--warning); border-radius: 10px; color: var(--warning); }
  .problems button { position: absolute; top: 3px; right: 3px; width: 44px; padding: 0; border-color: transparent; font-size: 22px; line-height: 1; }
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 4px 10px;
    margin: 2px -20px -16px;
    padding: 12px 20px 16px;
    border-top: 1px solid var(--line);
    background: var(--surface);
  }
  form p { flex-basis: 100%; font-size: 14px; }
  form p:empty { display: none; }
  .save { flex: 1 0 auto; }
  label { flex: 8 1 200px; min-width: 0; display: grid; gap: 4px; color: var(--quiet); font-size: 14px; }
  input { width: 100%; color: var(--text); font-size: 16px; }

  @media (height >= 600px) {
    form { position: sticky; bottom: -16px; }  /* below the padding of the window */
  }
</style>
