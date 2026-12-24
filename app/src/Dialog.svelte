<!-- A window over the app. Escape closes it, and the browser gives the focus back to where it was. -->
<script lang="ts">
  import type {Snippet} from "svelte";
  import {t} from "./text/i18n.svelte.ts";

  interface Props {
    title: string;
    wide?: boolean;
    mayClose?: () => boolean;  // asked when the user closes it; a browser may close it without that
    onclose?: () => void;
    children: Snippet;
  }
  const {title, wide = false, mayClose = () => true, onclose, children}: Props = $props();

  const id = $props.id();
  let dialog: HTMLDialogElement;

  export const open = () => dialog.showModal();
  export const close = () => dialog.close();

  function tryToClose() {
    if (mayClose()) dialog.close();
  }
  /** The browser's own Escape closes a window without asking if it is pressed several times. */
  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.isComposing || (event.target as Element).closest("dialog") !== dialog) return;
    event.preventDefault();
    tryToClose();
  }
  function oncancel(event: Event) {
    if (event.target === dialog && !mayClose()) event.preventDefault();  // a file field inside has such an event too
  }
</script>

<dialog bind:this={dialog} class={{wide}} {onkeydown} {oncancel} {onclose} aria-labelledby={id}>
  <header>
    <h2 {id}>{title}</h2>
    <button aria-label={t("Close this window")} title={t("Close this window")} onclick={tryToClose}>×</button>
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
  .wide { width: 100vw; max-width: min(1100px, 100vw - 24px); max-height: calc(100dvh - 24px); }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: #18181b66; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 12px 12px 20px; border-bottom: 1px solid var(--line); }
  h2 { min-width: 0; margin: 0; font-size: 19px; line-height: 1.3; overflow-wrap: anywhere; }
  button { flex: none; width: 44px; padding: 0; font-size: 22px; line-height: 1; }
  div { overflow: auto; padding: 16px 20px; overflow-wrap: break-word; }
</style>
