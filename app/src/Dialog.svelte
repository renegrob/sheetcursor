<!-- A window over the app. Escape closes it, and the browser gives the focus back to where it was. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import {t} from "./text/i18n.svelte.ts";

  const {title, children}: {title: string; children: Snippet} = $props();

  const id = $props.id();
  let dialog: HTMLDialogElement;

  export const open = () => dialog.showModal();
  export const close = () => dialog.close();
</script>

<dialog bind:this={dialog} aria-labelledby={id}>
  <header>
    <h2 {id}>{title}</h2>
    <button aria-label={t("Close this window")} title={t("Close this window")} onclick={close}>×</button>
  </header>
  <div>{@render children()}</div>
</dialog>

<style>
  dialog {
    width: min(620px, 100vw - 24px);
    max-height: min(760px, 100dvh - 24px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    color: var(--text);
  }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: #18181b66; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 12px 12px 20px; border-bottom: 1px solid var(--line); }
  h2 { margin: 0; font-size: 19px; line-height: 1.3; }
  button { flex: none; width: 44px; padding: 0; font-size: 22px; line-height: 1; }
  div { overflow: auto; padding: 16px 20px; overflow-wrap: break-word; }
</style>
