<!-- Which version of the app this is, and whether the site has a newer one. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";

  const version = import.meta.env.VERSION;

  /** It isn't among the files that are kept for offline use, so the answer comes from the site. */
  async function online(): Promise<string> {
    const response = await fetch("version.json", {cache: "no-cache"});
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()).version;
  }
</script>

<p>
  <b>{t("Version {version}", {version})}</b><br>
  {#await online()}
    {t("Looking for a newer version…")}
  {:then latest}
    {#if latest === version}{t("This is the latest version.")}
    {:else}{t("Version {version} is online. To get it, close the app's other tabs and reload this page.", {version: latest})}{/if}
  {:catch}
    {t("Without a connection the app can't tell whether there is a newer one.")}
  {/await}
</p>

<style>
  p { margin: 0 0 8px; }
</style>
