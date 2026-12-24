<!-- The small picture of a stored page. Whoever shows it gives it its size. -->
<script lang="ts">
  import type {Library} from "./library.svelte.ts";

  const {library, page}: {library: Library; page: string} = $props();

  const id = $derived(page);  // so that a new list of pieces with the same page loads nothing again
  let address = $state("");

  $effect(() => {
    let gone = false, own = "";
    library.thumbnail(id).then(picture => {
      if (!gone) address = own = URL.createObjectURL(picture);
    }, () => {});  // deleted meanwhile, also by another tab
    return () => {
      gone = true;
      URL.revokeObjectURL(own);
    };
  });
</script>

<span>{#if address}<img src={address} alt="" draggable="false">{/if}</span>

<style>
  span { display: block; overflow: hidden; background: var(--surface); }
  img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top; }
</style>
