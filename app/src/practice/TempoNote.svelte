<!-- The note the tempo is given in, small enough to stand in a line of text. -->
<script lang="ts">
  const {note}: {note: "half" | "quarter" | "dotted-quarter"} = $props();
</script>

<svg viewBox="0 0 16 24" aria-hidden="true">
  <ellipse cx="4.8" cy="19" rx="4" ry="2.8" transform="rotate(-20 4.8 19)" fill={note === "half" ? "none" : "currentColor"} />
  <path d="M8.7 18V3" />
  {#if note === "dotted-quarter"}<circle cx="13.5" cy="18.5" r="1" fill="currentColor" />{/if}
</svg>

<style>
  svg { width: 16px; height: 24px; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
</style>
