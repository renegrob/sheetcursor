<!-- The line that says how reading goes, and what can be done: stop it, go on, or read what waits. With `piece` it is only about that one's pages, and else names the piece that has a problem. -->
<script lang="ts">
  import type {Queue} from "../scanner/queue.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import {sizeText} from "./size.ts";
  import {timeText} from "./time.ts";
  import {troubleOf, type Action} from "./trouble.ts";

  const {library, queue, piece}: {library: Library; queue: Queue; piece?: string} = $props();

  let waiting = $state.raw<string[]>([]);
  $effect(() => {
    const {pieces} = library;  // new after every change
    const own = piece === undefined ? null : pieces.find(({id}) => id === piece)?.pages ?? [];
    let old = false;
    library.waitingPages().then(pages => { if (!old) waiting = own ? pages.filter(page => own.includes(page)) : pages; }, () => {});  // the next change tells the problem
    return () => { old = true; };
  });

  const title = $derived(library.pieces.find(({id}) => id === queue.running?.piece)?.title ?? "");
  const paused = $derived(library.pieces.find(({pages}) => queue.pausedAt !== null && pages.includes(queue.pausedAt)));
  const trouble = $derived(queue.problem && (piece === undefined || paused?.id === piece) ? troubleOf(queue) : null);
  /** What the scanner does before the first page. */
  const preparation = $derived.by(() => {
    const {download} = queue;
    if (!download) return t("Getting ready…");
    return t("Downloading the scanner: {done} of {size}", {done: Math.floor(download.done / 1e6), size: sizeText(download.total)});
  });

  const stop: Action = $derived({text: t("Stop"), run: () => queue.stop()});
  const read: Action = $derived({text: t("Read the notes"), run: () => queue.start(piece === undefined ? undefined : waiting)});
  const goOn: Action = $derived({text: t("Go on"), run: () => queue.start()});
  const next = $derived(queue.crashed ? goOn : trouble?.action ?? read);
  const action = $derived(queue.running ? stop : queue.elsewhere ? null : next);
  const slowed = $derived(queue.slowed && !queue.running && !queue.elsewhere && queue.problem !== "outdated");

  function readFast() {
    queue.fullSpeed();
    next.run();
  }
</script>

{#if queue.running || queue.elsewhere || queue.crashed || trouble || waiting.length}
  <section class="reading" aria-label={t("Reading sheet music")}>
    <div>
      {#if queue.running}
        {const {number, of} = $derived(queue.running)}
        <b>{t("Reading page {page} of {of} of “{title}”", {page: number, of, title})}</b>
        <small>{queue.preparing ? preparation : timeText(queue.running)}</small>
        {#if queue.screenMayGoOff}<small class="screen">{t("Please keep the screen on until it is done. Here the app can't do that itself.")}</small>{/if}
      {:else if queue.elsewhere}
        <span>{t("Another tab is reading sheet music. Pages that you add here follow after that.")}</span>
      {:else if queue.crashed}
        <span>{t("Reading was cut off when the app was last open. Your pictures and the pages that are read are still there. Go on?")}</span>
      {:else if trouble}
        {#if piece === undefined && paused}<b>{t("Reading “{title}” has paused.", {title: paused.title})}</b>{/if}
        <span class="problem" role="alert">{trouble.text}</span>
      {:else}
        <span>{waiting.length === 1 ? t("The notes of 1 page are not read yet.") : t("The notes of {n} pages are not read yet.", {n: waiting.length})}</span>
      {/if}
      {#if slowed}<small>{t("Reading was cut off twice here, so it is slower now, but safer. “Try anyway” reads at full speed again.")}</small>{/if}
    </div>
    {#if slowed}<button onclick={readFast}>{t("Try anyway")}</button>{/if}
    {#if action}<button class={{main: action !== stop}} onclick={action.run}>{action.text}</button>{/if}
  </section>
{/if}

<style>
  section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    padding: 8px 8px 8px 18px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  div { flex: 1 1 200px; display: grid; min-width: 0; line-height: 1.35; overflow-wrap: anywhere; }
  small { color: var(--quiet); font-size: 14px; }
  .screen, .problem { color: var(--warning); }
</style>
