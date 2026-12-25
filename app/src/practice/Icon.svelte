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
    guitar: {lines: "M20.500 3.500L11 13M12.600 9.300c-1.700-1.200-3.800-.700-4.500 1-.400 1-1 1.400-2 1.700-3 .700-4 3.900-2 6.200s5.700 1.700 6.700-1.100c.4-1 .8-1.600 1.800-2 1.700-.8 2.100-2.700.9-4.200"},
    pedal: {lines: "M10 3h4v7c0 2.5 3 4 3 7.5a5 3.5 0 0 1-10 0C7 14 10 12.5 10 10z"},
    midi: {filled: "M7 11a1.200 1.200 0 1 0 0 2.400a1.200 1.200 0 1 0 0-2.400M8.900 7.200a1.200 1.200 0 1 0 0 2.400a1.200 1.200 0 1 0 0-2.400M12 5.600a1.200 1.200 0 1 0 0 2.400a1.200 1.200 0 1 0 0-2.400M15.100 7.200a1.200 1.200 0 1 0 0 2.400a1.200 1.200 0 1 0 0-2.400M17 11a1.200 1.200 0 1 0 0 2.400a1.200 1.200 0 1 0 0-2.400", lines: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M10 20.500v-3h4v3"},
    sound: {filled: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z", lines: "M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"},
    mute: {filled: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z", lines: "M16 9.5l5 5M21 9.5l-5 5"},
    more: {lines: "M6 15l6-6 6 6"},
    down: {lines: "M12 5v14M6 13l6 6 6-6"},
    up: {lines: "M12 19V5M6 11l6-6 6 6"},
    library: {lines: "M14.5 5.5L8 12l6.5 6.5"},
    delete: {lines: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.400L17.5 7M10.200 11v5M13.800 11v5"},
    grip: {filled: "M8 5h2.5v2.5H8zM13.5 5H16v2.5h-2.5zM8 10.750h2.5v2.5H8zM13.5 10.750H16v2.5h-2.5zM8 16.5h2.5V19H8zM13.5 16.5H16V19h-2.5z"},
    camera: {lines: "M4 7.5h3.5L9.5 5h5l2 2.5H20a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18V9A1.5 1.5 0 0 1 4 7.5zM12 9.5a3.7 3.7 0 1 0 0 7.4a3.7 3.7 0 1 0 0-7.4"},
    pencil: {lines: "M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19zM14 6.500l3.500 3.500"},
    earlier: {lines: "M20 5v14M16 12H4M9 7l-5 5 5 5"},
    later: {lines: "M4 5v14M8 12h12M15 7l5 5-5 5"},
    tie: {lines: "M3.500 9c3.500 7 13.500 7 17 0"},
    add: {lines: "M12 5v14M5 12h14"},
    repeat: {filled: "M17 4h3.500v16H17zM7 8.500a1.600 1.600 0 1 0 0 .01zM7 15.500a1.600 1.600 0 1 0 0 .01z", lines: "M13 4.500v15"},
    undo: {lines: "M8 4.500L3.500 9 8 13.500M4 9h10a5.500 5.500 0 0 1 0 11H9"},
    file: {lines: "M6 3h8l4.5 4.5V21H6zM14 3v4.5h4.5M12 17.5v-6.5M9 13.5l3-3 3 3"},
    zoom: {lines: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M15.5 15.5L20.5 20.5M10.5 8v5M8 10.5h5"},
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
