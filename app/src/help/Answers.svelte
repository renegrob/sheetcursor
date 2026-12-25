<!-- What Help explains about one's own sheet music. Each question folds open. -->
<script lang="ts">
  import {sizeText} from "../library/size.ts";
  import {browser} from "../scanner/device.ts";
  import {trialSize, wholeSize} from "../scanner/scanner.ts";
  import {t} from "../text/i18n.svelte.ts";

  let size = $state(0), kept = $state(true);  // the scanner

  /** The size depends on whether it can use the GPU, and what its trial needs comes twice if nothing is kept. */
  async function measure() {
    kept = await browser.keeps();
    const gpu = await browser.gpu().catch(() => false);
    size = wholeSize(gpu ? "gpu" : "wasm") + (gpu && !kept ? trialSize() : 0);
  }
</script>

<details ontoggle={measure}>
  <summary>{t("What reading sheet music needs")}</summary>
  <ul>
    <li>{t("An up-to-date Chrome or Edge on a computer or an Android device.")}</li>
    {#if size && !kept}<li>{t("The scanner: about {size}.", {size: sizeText(size)})} {t("This browser doesn't let the app keep it, so it is downloaded again each time.")}</li>
    {:else if size}<li>{t("The scanner, which the app downloads only once on this device: about {size}.", {size: sizeText(size)})}</li>{/if}
  </ul>
</details>

<details>
  <summary>{t("How to take a good photo")}</summary>
  <ul>
    <li>{t("If you have the piece as a PDF, add that. It is usually read best.")}</li>
    <li>{t("Lay the sheet flat and hold the camera straight above it.")}</li>
    <li>{t("Take a picture of each page, with the whole page in it and little around it.")}</li>
    <li>{t("Use bright, even light, without hard shadows or shiny spots.")}</li>
    <li>{t("The app says if a picture is blurred, too small or too dark. Then take it again.")}</li>
  </ul>
</details>

<details>
  <summary>{t("What the marks on pieces and pages mean")}</summary>
  <dl>
    <dt>{t("Not checked yet")}</dt>
    <dd>{t("Nobody has compared this page with the paper yet, and some notes may be wrong. Once you have, press the tick above the sheet. On a piece, it means at least one page.")}</dd>
    <dt>{t("Probably not read well")}</dt>
    <dd>{t("Many bars on this page don't add up, or a staff seems to be missing. A sharper picture may help.")}</dd>
    <dt>{t("Not backed up")}</dt>
    <dd>{t("You have not exported this piece yet, or it has changed since then. If the app asks whether the exported file is there, it counts only once you answer “Yes, it's saved”.")}</dd>
  </dl>
</details>

<details>
  <summary>{t("Where your sheet music is, and how to back it up")}</summary>
  <p>{t("Your sheet music is only in this browser, on this device. If you clear the browser's data or lose the device, it is gone. In a private window it lasts only for the visit.")}</p>
  <p>{t("To back it up, choose “Export everything” in the library and keep the file in a safe place.")}</p>
  <p>{t("To move to another device, copy that file there, open SheetCursor and choose “Import”.")}</p>
</details>

<details>
  <summary>{t("What the two downloads are for")}</summary>
  <p>{t("You find them in the library, in the “⋯” menu of a piece.")}</p>
  <dl>
    <dt>MusicXML</dt>
    <dd>{t("For notation programs such as MuseScore, to change or print the notes.")}</dd>
    <dt>MIDI</dt>
    <dd>{t("For music programs and some digital pianos, to play the piece.")}</dd>
  </dl>
  <p>{t("Neither has the pictures, so neither is a backup.")}</p>
</details>

<details>
  <summary>{t("What it can't do yet")}</summary>
  <ul>
    <li>{t("Your own sheets are read with some mistakes, and you can't correct them here yet. Compare each page with the paper.")}</li>
    <li>{t("Only printed music is read, not handwritten music. Tablature is left out.")}</li>
    <li>{t("Pedal marks on your own sheets are not read. The pedal follows a rule that you can choose.")}</li>
    <li>{t("Jumps such as D.S., D.C. and coda aren't followed.")}</li>
    <li>{t("There are only two instruments so far: piano, and electric guitar in standard tuning. You choose with the arrow beside the instrument's button.")}</li>
    <li>{t("The places on the guitar's neck are worked out from the notes. They can differ from the tablature.")}</li>
  </ul>
  <p>{t("Planned for later: correcting notes, playing along with a MIDI keyboard, and more instruments.")}</p>
</details>

<style>
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px; padding-left: 20px; }
  li + li { margin-top: 4px; }
  dl { margin: 0 0 8px; }
  dt { font-weight: 700; }
  dd { margin: 0 0 8px; }
</style>
