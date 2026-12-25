<!-- Lets what is inside be wider than the screen while `on`; else it is as if this weren't there. -->
<script lang="ts" module>
  /** Brings something inside of it into the middle, unless it can be seen. */
  export function show(element: HTMLElement) {
    const box = element.closest<HTMLElement>(".side-scroll")!, seen = box.getBoundingClientRect(), {left, right} = element.getBoundingClientRect();
    if (left < seen.left || right > seen.right) box.scrollLeft += (left + right - seen.left - seen.right) / 2;
  }
</script>

<script lang="ts">
  import type {Snippet} from "svelte";

  const {on, children}: {on: boolean; children: Snippet} = $props();
</script>

<div class={["side-scroll", on && "on"]}>{@render children()}</div>

<style>
  div { display: contents; }
  .on { display: block; overflow-x: auto; overscroll-behavior-x: contain; }
  @media (height < 500px) and (width >= 560px) {  /* beside the names */
    .on { flex: 0 1 var(--keyboard-width); min-width: 0; }
  }
</style>
