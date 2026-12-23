<script lang="ts">
  import Practice from "./practice/Practice.svelte";
  import {Practice as PracticeState, type Piece} from "./practice/practice.svelte.ts";
  import {ScoreError} from "./score/types.ts";
  import {Settings} from "./settings/settings.svelte.ts";
  import {t} from "./text/i18n.svelte.ts";

  class DownloadError extends Error {}

  const settings = new Settings();

  async function download(folder: string, file: string): Promise<Response> {
    const response = await fetch(folder + file).catch(() => null);
    if (!response?.ok) throw new DownloadError(t("{file} could not be downloaded", {file}));
    return response;
  }

  /** A piece that comes with the app, ready to practise. */
  async function open(id: string): Promise<PracticeState> {
    const folder = `pieces/${id}/`;
    const about: Omit<Piece, "id" | "pages"> & {pages: string[]} = await (await download(folder, "piece.json")).json();
    const pages = await Promise.all(about.pages.map(async page => {
      const [xml, layout] = await Promise.all([download(folder, `${page}.musicxml`), download(folder, `${page}.layout.json`)]);
      return {picture: `${folder}${page}.jpg`, xml: await xml.text(), layout: await layout.json()};
    }));
    return new PracticeState({...about, id, pages}, settings);
  }

  function reasonFor(error: unknown): string {
    if (error instanceof ScoreError || error instanceof DownloadError) return error.message;
    console.error(error);
    return t("its files are damaged");
  }
</script>

{#await open("fuer-elise") then practice}
  <Practice {practice} {settings} />
{:catch error}
  <p role="alert">{t("This piece can't be shown: {reason}", {reason: reasonFor(error)})}</p>
{/await}

<style>
  p { margin: 0; padding: 24px; }
</style>
