<!-- The window before the first reading: how much is downloaded, or why this device can't read and what helps. -->
<script lang="ts">
  import Dialog from "../Dialog.svelte";
  import {spaceFor, type Device} from "../scanner/device.ts";
  import type {Queue} from "../scanner/queue.svelte.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {sizeText} from "./size.ts";

  const {queue}: {queue: Queue} = $props();

  let dialog: Dialog;
  let asked = $state.raw<Device | null>(null);  // stays while the window closes
  $effect(() => {
    if (queue.question) {
      asked = queue.question;
      dialog.open();
    } else dialog.close();
  });

  const reason = $derived.by(() => {
    if (asked?.reason === "browser") return t("This browser can't read the notes of a picture. An up-to-date Chrome or Edge on a computer or an Android device can.");
    if (asked?.reason === "storage") return t("There is too little space on this device. About {size} is needed. Free some, then try again.", {size: sizeText(spaceFor(asked.download))});
    if (asked?.reason === "memory") return t("This device probably has too little memory to read sheet music.");
    return t("Reading was cut off several times on this device, probably because it ran out of memory. It can help to close other tabs and apps.") + " " + t("“Try anyway” reads at full speed again.");
  });
</script>

<Dialog bind:this={dialog} title={asked?.reason ? t("Notes can't be read here") : t("Read the notes of your sheets?")}
  onclose={() => { if (queue.question) queue.decline(); }}>
  {#if asked?.reason}
    <p>{reason}</p>
    <p>{t("You can also read the piece on another device, export it there and import it here. Everything else works here too.")}</p>
    <div>
      {#if asked.reason !== "browser"}<button onclick={() => queue.tryAnyway()}>{t("Try anyway")}</button>{/if}
      <button class="main" onclick={() => queue.decline()}>{t("Practise without scanning")}</button>
    </div>
  {:else if asked}
    {#if !asked.kept}<p>{t("For this the app downloads its scanner: about {size}.", {size: sizeText(asked.download)})} {t("This browser doesn't let the app keep it, so it is downloaded again each time.")}</p>
    {:else if asked.tight}<p>{t("For this the app downloads its scanner: about {size}. There is too little free space here to keep it, so it is downloaded again each time.", {size: sizeText(asked.download)})}</p>
    {:else}<p>{t("For this the app downloads its scanner: about {size}, only once on this device. It needs about {space} of free space.", {size: sizeText(asked.download), space: sizeText(spaceFor(asked.download))})}</p>{/if}
    <p>{t("Your pictures are read on this device and never uploaded. You can practise pages that are ready while others are still being read.")}</p>
    <div>
      <button onclick={() => queue.decline()}>{t("Practise without scanning")}</button>
      <button class="main" onclick={() => queue.agree()}>{t("Start")}</button>
    </div>
  {/if}
</Dialog>

<style>
  p { margin: 0 0 12px; }
  div { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 18px; }
</style>
