<!-- Which screen is shown: a piece at the address #piece/<id>, and the library at any other. -->
<script lang="ts">
  import {tick} from "svelte";
  import Add from "./add/Add.svelte";
  import LibraryScreen from "./library/Library.svelte";
  import {Library} from "./library/library.svelte.ts";
  import Opened from "./library/Opened.svelte";
  import ReadingQuestion from "./library/ReadingQuestion.svelte";
  import {EXAMPLE, StorageError} from "./library/types.ts";
  import {Queue} from "./scanner/queue.svelte.ts";
  import {createScanner} from "./scanner/scanner.ts";
  import {comesBack, keepOffline} from "./offline/isolate.ts";
  import {Settings} from "./settings/settings.svelte.ts";
  import {followLanguage, language, t} from "./text/i18n.svelte.ts";

  const settings = new Settings(), library = new Library(settings), queue = new Queue(library, createScanner());
  followLanguage(() => settings.language);
  $effect(() => { document.documentElement.lang = language(); });

  /** The id of the piece in the address, or "". */
  function pieceIn(hash: string): string {
    try {
      return decodeURIComponent(/^#piece\/(.+)$/.exec(hash)?.[1] ?? "");
    } catch {
      return "";  // damaged
    }
  }

  let add = $state<Add>();
  let id = $state(pieceIn(location.hash)), cameFrom = $state("");
  let topic = $state<string | null>(null);  // of the tour the next piece starts with
  let ready = $state(false), failure = $state.raw<unknown>(null);

  library.ready.then(async () => {
    ready = true;
    void queue.open();
    keepOffline();
    await tick();
    if (comesBack()) await add?.open();
  }, error => {
    console.error(error);
    failure = error;
  });

  function goTo(next: string) {
    if (id) cameFrom = id;
    if (!next) topic = null;
    id = next;
  }

  function startTour(first = "") {
    settings.welcomed = true;
    topic = first;
    location.hash = `#piece/${EXAMPLE}`;
  }

  function toLibrary() {
    history.replaceState(null, "", location.pathname + location.search);
    goTo("");
  }

  function showNew(piece: string) {
    toLibrary();
    cameFrom = piece;
    void queue.added(piece);
  }

  const reason = $derived.by(() => {
    const kind = failure instanceof StorageError ? failure.kind : "failed";
    if (kind === "blocked") return t("A newer version of SheetCursor is open in another tab. Reload this page to use it here too.");
    if (kind === "full") return t("Your library can't be opened, because this device has too little space. Free some, then reload this page.");
    return t("Your library can't be opened right now. Reload this page to try again.");
  });
</script>

<svelte:window onhashchange={() => goTo(pieceIn(location.hash))} />

{#if failure}
  <main>
    <h1>SheetCursor</h1>
    <p role="alert">{reason}</p>
    <button class="main" onclick={() => location.reload()}>{t("Reload")}</button>
  </main>
{:else if !ready}
  <main><h1>SheetCursor</h1></main>
{:else if id}
  {#key id}<Opened {library} {queue} {id} {settings} {topic} onunknown={toLibrary} />{/key}
{:else}
  <LibraryScreen {library} {queue} {settings} {startTour} {cameFrom} add={async draft => add?.open(draft)} />
{/if}
{#if ready}
  <Add bind:this={add} {library} onadded={showNew} />  <!-- over any screen, so that the browser's back button loses no picture -->
  <ReadingQuestion {queue} />
{/if}

<style>
  main { padding: 28px max(16px, 3%, 50% - 510px); }
  h1 { margin: 0; font-size: 34px; line-height: 48px; }
  p { margin: 24px 0 16px; }
</style>
