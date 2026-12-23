<!-- The bar with all the controls. -->
<script lang="ts">
  import type {Player} from "../player/player.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import Icon from "./Icon.svelte";

  const {player}: {player: Player} = $props();
</script>

<div class="controls">
  <span class="group">
    <button aria-label={t("Step back")} title={t("Step back (left arrow)")} onclick={() => player.back()}><Icon name="back" /></button>
    <button class="play" aria-label={player.playing ? t("Pause") : t("Play")} title={t("Play or pause (space bar)")}
      onclick={() => player.playing ? player.pause() : player.play()}><Icon name={player.playing ? "pause" : "play"} /></button>
    <button aria-label={t("Step forward")} title={t("Step forward (right arrow)")} onclick={() => player.forward()}><Icon name="forward" /></button>
  </span>
</div>

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 20px;
    padding: 8px var(--side);
    background: var(--panel);
  }
  .group { display: flex; align-items: center; gap: 8px; }
  button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 48px; padding: 0 11px; }
  .play { min-width: 64px; border-color: var(--text); border-radius: 24px; background: var(--text); color: #fff; }

  @media (max-width: 640px) {
    .controls { padding-block: 6px; }
  }
</style>
