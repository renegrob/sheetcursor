<!-- What works without internet on this device. -->
<script lang="ts">
  import scanner from "virtual:scanner-files";
  import {downloadSize} from "../scanner/scanner.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {kept} from "./isolate.ts";

  let app = $state(false), reading = $state(false);

  /** Finds out anew. */
  export async function look() {
    app = await kept();
    // a device needs the files of one mode; without a built scanner there are none
    reading = scanner.total > 0 && Math.min(...await Promise.all([downloadSize("gpu"), downloadSize("wasm")])) === 0;
  }
</script>

{#if app}
  <p>{t("The app is stored on this device. It works without internet, with all your pieces.")}</p>
  {#if reading}<p>{t("Reading pages works without internet too.")}</p>{/if}
{:else}
  <p>{t("The app is not stored on this device yet, so it needs the internet.")}</p>
{/if}

<style>
  p { margin: 0 0 6px; }
</style>
