<!-- The camera of a computer. A phone or tablet opens its own camera app instead. -->
<script lang="ts">
  import {onDestroy} from "svelte";
  import Dialog from "../Dialog.svelte";
  import {t} from "../text/i18n.svelte.ts";

  const {ontaken}: {ontaken: (picture: File) => void} = $props();

  let dialog: Dialog, view = $state<HTMLVideoElement>();
  let phase = $state<"starting" | "running" | "failed" | "closed">("closed");
  let taking = $state(false), missed = $state(false);  // missed: the last picture could not be made
  let stream: MediaStream | null = null;

  export async function open() {
    phase = "starting";
    missed = false;
    dialog.open();
    let started: MediaStream | null = null;
    try {
      started = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment", width: {ideal: 3840}, height: {ideal: 2160}}});
      if (phase !== "starting" || stream) return halt(started);  // closed meanwhile
      stream = started;
      started.getVideoTracks()[0].onended = () => { phase = "failed"; };  // unplugged
      view!.srcObject = started;
      await view!.play();
      phase = "running";
    } catch (error) {
      console.warn(error);
      halt(started);
      if (stream !== started) return;  // closed meanwhile
      stream = null;
      if (phase === "starting") phase = "failed";
    }
  }

  const halt = (stream: MediaStream | null) => stream?.getTracks().forEach(track => track.stop());

  function close() {
    phase = "closed";
    halt(stream);
    stream = null;
    if (view) view.srcObject = null;
  }
  onDestroy(close);

  async function take() {
    taking = true;
    missed = false;
    try {
      const canvas = new OffscreenCanvas(view!.videoWidth, view!.videoHeight);
      canvas.getContext("2d")!.drawImage(view!, 0, 0);
      const picture = await canvas.convertToBlob({type: "image/jpeg", quality: 0.95});
      if (phase === "closed") return;
      dialog.close();
      ontaken(new File([picture], "camera.jpg", {type: "image/jpeg"}));
    } catch (error) {
      console.warn(error);
      missed = true;
    } finally {
      taking = false;
    }
  }
</script>

<Dialog bind:this={dialog} title={t("Take a picture")} onclose={close}>
  {#if phase === "failed"}
    <p role="alert">{t("The camera could not be opened. Allow it in the browser, or choose pictures instead.")}</p>
  {:else}
    <!-- svelte-ignore a11y_media_has_caption (it has no sound) -->
    <video bind:this={view} playsinline muted></video>
    {#if missed}<p role="alert">{t("The picture could not be taken. Try again.")}</p>{/if}
    <button class="main" disabled={phase !== "running" || taking} onclick={take}>{t("Take the picture")}</button>
  {/if}
</Dialog>

<style>
  video { display: block; width: 100%; max-height: 60dvh; border-radius: 8px; background: #000; }
  button { width: 100%; margin-top: 14px; }
  p { margin: 0; }
  video + p { margin-top: 14px; color: var(--warning); }
</style>
