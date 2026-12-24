<!-- A licence text to fold open: one that the app has, or one that came with the scanner, which is fetched then. -->
<script lang="ts">
  import {textOf} from "../scanner/scanner.ts";
  import {t} from "../text/i18n.svelte.ts";

  const {title, text, file}: {title: string; text?: string; file?: string} = $props();

  let fetched = $state.raw<Promise<string>>();
</script>

<details ontoggle={event => { if (file && event.currentTarget.open) fetched = textOf(file); }}>
  <summary>{title}</summary>
  {#if text}<pre lang="en">{text}</pre>
  {:else}
    {#await fetched}<p>{t("Loading…")}</p>
    {:then text}<pre lang="en">{text}</pre>
    {:catch}<p role="alert">{t("This could not be loaded. Check the connection, then reload this page.")}</p>{/await}
  {/if}
</details>

<style>
  pre { margin: 0; padding: 12px; border-radius: 8px; background: var(--background); font-size: 12px; white-space: pre-wrap; }
  p { margin: 0 0 10px; }
</style>
