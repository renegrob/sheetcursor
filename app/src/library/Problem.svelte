<!-- What went wrong, or with `good` what went well (inside a status), until it is closed: at the lower edge of the screen, also over a dialog that it is inside of, or `inline`, where it covers nothing. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";

  const {text, close, good = false, inline = false}: {text: string; close: () => void; good?: boolean; inline?: boolean} = $props();
</script>

<div role={good ? undefined : "alert"} class={{inline}}>
  <span>{text}</span>
  <button aria-label={t("Close")} title={t("Close")} onclick={close}>×</button>
</div>

<style>
  div {
    position: fixed;
    z-index: 4;
    bottom: 16px;
    left: 50%;
    translate: -50%;
    display: flex;
    align-items: center;
    gap: 8px;
    width: max-content;
    max-width: calc(100vw - 24px);
    padding: 6px 6px 6px 18px;
    border-radius: 12px;
    background: var(--text);
    color: #fff;
    box-shadow: 0 6px 24px #0004;
  }
  .inline { position: static; translate: none; justify-content: space-between; width: 100%; max-width: none; margin-bottom: 8px; box-shadow: none; }
  button { flex: none; width: 44px; padding: 0; border-color: transparent; background: none; font-size: 22px; line-height: 1; }
  button:hover, button:focus-visible { border-color: #fff; outline-color: #fff; }
</style>
