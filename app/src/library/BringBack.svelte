<!-- The button that brings the deleted example back. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import type {Library} from "./library.svelte.ts";
  import Problem from "./Problem.svelte";
  import {reasonFor} from "./problem.ts";
  import {StorageError} from "./types.ts";

  const {library, onback}: {library: Library; onback?: () => void} = $props();

  let problem = $state.raw<unknown>(null);

  async function bringBack() {
    problem = null;
    try {
      await library.addExample();
      onback?.();
    } catch (error) {
      console.error(error);
      problem = error;
    }
  }
</script>

<button class="main" onclick={bringBack}>{t("Bring the example back")}</button>
{#if problem}
  <Problem close={() => problem = null} text={problem instanceof StorageError ? reasonFor(problem) :
    t("The example could not be downloaded. Check the connection and try again.")} />
{/if}
