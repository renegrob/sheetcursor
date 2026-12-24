<!-- The question before something is deleted, or lost in another way that `action` names. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";

  const {title, action, ondelete, children}: {title: string; action?: string; ondelete: () => void; children: Snippet} = $props();

  let dialog: Dialog;

  export const open = () => dialog.open();
  export const close = () => dialog.close();

  function confirm() {
    dialog.close();
    ondelete();
  }
</script>

<Dialog bind:this={dialog} {title}>
  {@render children()}
  <div>
    <button onclick={() => dialog.close()}>{t("Cancel")}</button>
    <button class="danger" onclick={confirm}>{action ?? t("Delete")}</button>
  </div>
</Dialog>

<style>
  div { display: flex; flex-wrap: wrap; justify-content: end; gap: 10px; margin-top: 20px; }
</style>
