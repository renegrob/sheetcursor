<!-- The drawings on the buttons. The button has the name. -->
<script lang="ts" module>
  const ICONS = {
    play: {filled: "M7 4.5v15l12.5-7.5z"},
    pause: {filled: "M6.5 5h4v14h-4zM13.5 5h4v14h-4z"},
    back: {filled: "M18 5.5v13L8.5 12z", lines: "M6 5.5v13"},
    forward: {filled: "M6 5.5v13l9.5-6.5z", lines: "M18 5.5v13"},
    metronome: {lines: "M9 3.5h6l3.5 17h-13zM7 15h10M12 15l6-9"},
    loop: {lines: "M17 3l3.5 3.5L17 10M20 6.5H8A4.5 4.5 0 0 0 3.5 11v1M7 21l-3.5-3.5L7 14M4 17.5h12a4.5 4.5 0 0 0 4.5-4.5v-1"},
    voice: {
      filled: "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M2.5 20c0-4 2.8-6.5 6.5-6.5s6.5 2.5 6.5 6.5z",
      lines: "M16 5.5a4 4 0 0 1 0 5M19 3.5a8 8 0 0 1 0 9",
    },
    piano: {filled: "M7.5 5h3v7h-3zM13.5 5h3v7h-3z", lines: "M4.5 5h15a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5h-15a1.5 1.5 0 0 1-1.5-1.5v-11a1.5 1.5 0 0 1 1.5-1.5zM9 12v7M15 12v7"},
    pedal: {lines: "M10 3h4v7c0 2.5 3 4 3 7.5a5 3.5 0 0 1-10 0C7 14 10 12.5 10 10z"},
    sound: {filled: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z", lines: "M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"},
    mute: {filled: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z", lines: "M16 9.5l5 5M21 9.5l-5 5"},
    more: {lines: "M6 15l6-6 6 6"},
    tick: {lines: "M5 12.5l4.5 4.5L19 7.5"},
    settings: {lines: "M12 8.8a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 1 0 0-6.4M10.3 3h3.4l.5 2.6 1.6.9 2.5-.9 1.7 3-2 1.7v1.4l2 1.7-1.7 3-2.5-.9-1.6.9-.5 2.6h-3.4l-.5-2.6-1.6-.9-2.5.9-1.7-3 2-1.7v-1.4l-2-1.7 1.7-3 2.5.9 1.6-.9z"},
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
