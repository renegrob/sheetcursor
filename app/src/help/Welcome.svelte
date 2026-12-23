<!-- The line that offers the tour on the first visit. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";

  const {start, close}: {start: () => void; close: () => void} = $props();
</script>

<section aria-label={t("Introduction")}>
  <span>{t("New here? Take a short tour.")}</span>
  <div>
    <button onclick={start}>{t("Start the tour")}</button>
    <button class="close" aria-label={t("Close the introduction")} title={t("Close the introduction")} onclick={close}>×</button>
  </div>
</section>

<style>
  section {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px 12px;
    padding: 4px var(--side);
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }
  div { display: flex; gap: 12px; }
  span { line-height: 1.25; }
  button { flex: none; }
  .close { width: 44px; padding: 0; border-color: transparent; background: none; font-size: 22px; line-height: 1; }

  @media (max-width: 640px) {
    section { flex-wrap: wrap; }
    span { flex: 1 1 130px; }  /* where the buttons are wide, they go below the text */
  }
</style>
