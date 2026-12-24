<!-- The two notes for the user: where the data is, and copyright. `adding` is the shorter form in the window for adding sheet music. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";

  const {temporary, adding = false}: {temporary: boolean; adding?: boolean} = $props();
  const id = $props.id();
</script>

<section class={{adding}} aria-labelledby="{id}-data">
  <h2 id="{id}-data">{t("Your data stays with you")}</h2>
  {#if adding && temporary}
    <p>{t("Your pictures are opened and checked on this device, and stay on it for this visit only. They are never uploaded.")}</p>
  {:else if adding}
    <p>{t("Your pictures are opened and checked on this device, and stored in this browser. They are never uploaded.")}</p>
  {:else if temporary}
    <p>{t("Your sheet music stays on this device. It is never uploaded.")}</p>
  {:else}
    <p>{t("Your sheet music is stored in this browser, on this device. It is never uploaded.")}</p>
  {/if}
  {#if !adding}<p>{t("Only the app and its scanner are downloaded from the website. Its host, GitHub, sees that as with any website, but none of your sheet music.")}</p>{/if}
  {#if !temporary && !adding}<p>{t("Your sheet music leaves this device only if you export or share it yourself. Clearing the browser's data deletes it, so export a backup.")}</p>{/if}
</section>
<section class={{adding}} aria-labelledby="{id}-copyright">
  <h2 id="{id}-copyright">{t("Please respect copyright")}</h2>
  <p>{t("Most sheet music is protected by copyright. Please use only sheets you are allowed to use, for your own practice, and don't pass them on without permission.")}</p>
</section>

<style>
  section { padding: 18px; border-radius: 12px; background: var(--panel); }
  h2 { margin: 0 0 8px; font-size: 19px; line-height: 1.3; }
  .adding { padding: 12px 14px; font-size: 14px; }
  .adding h2 { margin-bottom: 2px; font-size: 15px; }
  p { max-width: 75ch; margin: 0; }
  p + p { margin-top: 8px; }
</style>
