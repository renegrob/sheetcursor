<!-- A drawn note of some length, small enough to stand in a line of text. -->
<script lang="ts">
  import type {Value} from "./values.ts";

  const {value, dotted = false, triplet = false}: Partial<Value> & Pick<Value, "value"> = $props();
  const flags = $derived(Math.max(0, Math.log2(value) - 2));
</script>

<svg viewBox="0 0 {flags || triplet ? 20 : 16} 24" class={{wide: flags || triplet}} aria-hidden="true">
  <ellipse cx="4.8" cy="19" rx="4" ry="2.8" transform="rotate(-20 4.8 19)" fill={value < 4 ? "none" : "currentColor"} />
  {#if value > 1}<path d="M8.7 18V3" />{/if}
  {#each {length: flags}, flag}<path d="M8.7 {3 + flag * 4}q1 3 4.500 5" />{/each}
  {#if dotted}<circle cx="13.5" cy="18.5" r="1" fill="currentColor" />{/if}
  {#if triplet}<text x="13" y="23">3</text>{/if}
</svg>

<style>
  svg { flex: none; width: 16px; height: 24px; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  .wide { width: 20px; }
  path { fill: none; }
  text { font-size: 11px; font-weight: 700; fill: currentColor; stroke: none; }
</style>
