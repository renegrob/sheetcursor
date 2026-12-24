<!-- Suggests a backup after pieces were read, once: a closed suggestion comes back only after a later scan. -->
<script lang="ts">
  import type {Settings} from "../settings/settings.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import {isBackedUp, type PageRecord, type PieceRecord} from "./types.ts";

  interface Props {
    library: Library;
    settings: Settings;
    exportPieces: (pieces: PieceRecord[]) => void;
    onclosed: () => void;
  }
  const {library, settings, exportPieces, onclosed}: Props = $props();

  let read = $state.raw<PieceRecord[]>([]);  // since the last suggestion, and not backed up
  $effect(() => {
    const since = settings.backupSuggested, pieces = library.pieces.filter(piece => !isBackedUp(piece));
    const isRead = (pages: PageRecord[]) =>
      pages.some(({scan}) => scan && scan.at > since) && pages.every(({state}) => state !== "waiting");
    let old = false;
    Promise.all(pieces.map(({id}) => library.pagesOf(id))).then(pages => {
      if (!old) read = pieces.filter((_, i) => isRead(pages[i]));
    }, () => {});  // the next change tells the problem
    return () => { old = true; };
  });

  function close() {
    settings.backupSuggested = Date.now();
    read = [];
    onclosed();
  }
</script>

{#if read.length}
  <section aria-label={t("Backup")}>
    <span>{t("New sheet music isn't backed up yet. An export file keeps it safe.")}</span>
    <div>
      <button onclick={() => exportPieces(read)}>{t("Export")}</button>
      <button class="close" aria-label={t("Not now")} title={t("Not now")} onclick={close}>×</button>
    </div>
  </section>
{/if}

<style>
  section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 8px 8px 18px;
    border-radius: 12px;
    background: var(--panel);
  }
  span { flex: 1 1 130px; line-height: 1.25; }
  div { display: flex; gap: 8px; }
  .close { width: 44px; padding: 0; border-color: transparent; background: none; font-size: 22px; line-height: 1; }

  @media (width < 500px) {
    div { flex: 1 1 100%; justify-content: space-between; }
  }
</style>
