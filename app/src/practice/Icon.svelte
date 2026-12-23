<!-- The drawings on the buttons. The button has the name. -->
<script lang="ts" module>
  const ICONS = {
    play: {filled: "M7 4.5v15l12.5-7.5z"},
    pause: {filled: "M6.5 5h4v14h-4zM13.5 5h4v14h-4z"},
    back: {filled: "M18 5.5v13L8.5 12z", lines: "M6 5.5v13"},
    forward: {filled: "M6 5.5v13l9.5-6.5z", lines: "M18 5.5v13"},
  } satisfies Record<string, {filled?: string; lines?: string}>;
</script>

<script lang="ts">
  const {name}: {name: keyof typeof ICONS} = $props();
  const {filled, lines}: {filled?: string; lines?: string} = $derived(ICONS[name]);
</script>

<svg viewBox="0 0 24 24" aria-hidden="true">
  {#if filled}<path d={filled} fill="currentColor" />{/if}
  {#if lines}<path d={lines} />{/if}
</svg>

<style>
  svg {
    flex: none;
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
