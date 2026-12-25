<!-- What the app is, its licence and what it is built with. The parent renders it in a window. -->
<script lang="ts">
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";
  import Credits from "./Credits.svelte";
  import {parts, SOURCE} from "./credits.ts";
  import {HOMR_NOTICE, WEIGHTS_NOTICE} from "./scanner-credits.ts";
  import Version from "./Version.svelte";

  let credits: Dialog;
</script>

<p>{t("Reads your sheet music, shows which notes and keys to play, and helps you practise. Nothing you do here is sent anywhere.")}</p>
<Version />

<h3>{t("Licence")}</h3>
<p lang="en">© 2026 the SheetCursor contributors</p>
<p>{t("Free software under the GNU AGPL 3.0, without any warranty.")}</p>
<p>
  <a href={SOURCE} target="_blank" rel="noreferrer">{t("Source code")}</a>
  <a href="{SOURCE}/blob/main/LICENSE" target="_blank" rel="noreferrer">{t("Licence text")}</a>
</p>

<h3>{t("Built with")}</h3>
<p lang="en">{HOMR_NOTICE}</p>
<p lang="en">{WEIGHTS_NOTICE}</p>
<ul>
  {#each parts as {name, licence}}<li>{name} <small>{t(licence)}</small></li>{/each}
</ul>
<button onclick={() => credits.open()}>{t("All credits and licence texts")}</button>

<Dialog bind:this={credits} title={t("Credits and licences")}><Credits /></Dialog>

<style>
  p { margin: 0 0 8px; }
  h3 { margin: 18px 0 6px; font-size: 16px; }
  a { margin-right: 16px; color: var(--right); }
  ul { margin: 0 0 16px; padding-left: 20px; }
  small { color: var(--quiet); font-size: 14px; }
</style>
