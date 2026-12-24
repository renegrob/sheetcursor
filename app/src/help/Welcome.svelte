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
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 8px 8px 8px 18px;
    border-radius: 12px;
    background: var(--panel);
  }
  div { display: flex; gap: 8px; }
  span { flex: 1 1 130px; line-height: 1.25; }  /* where the buttons are wide, they go below the text */
  .close { width: 44px; padding: 0; border-color: transparent; background: none; font-size: 22px; line-height: 1; }

  @media (width < 500px) {
    div { flex: 1 1 100%; justify-content: space-between; }
  }
</style>
