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
    <dt>{t("“!” on the sheet")}</dt>
    <dd>{t("A mistake is likely here: a bar whose lengths don't add up, or a very low or very high note. “Places to check” takes you to each of them. While you correct notes, “This is right” removes the mark.")}
      {t("The marks find only about half of the wrong lengths, and hardly any other wrong notes. Some marked places are right. So compare the whole page.")}</dd>
    <dt>{t("Not backed up")}</dt>
    <dd>{t("You have not exported this piece yet, or it has changed since then. If the app asks whether the exported file is there, it counts only once you answer “Yes, it's saved”.")}</dd>
  </dl>
</details>

<details>
  <summary>{t("How to correct notes")}</summary>
  <ul>
    <li>{t("Open the page and press the pencil above the sheet, or the E key. Go to the note, and tap its name if several sound together.")}</li>
    <li>{t("Press the right key of the piano or place on the neck, or change the note by steps with the arrow keys up and down.")}</li>
    <li>{t("The buttons below change its length, time and hand, tie it, delete it, or add another one. If you set a length, the notes after it move along.")}</li>
    <li>{t("“Undo” takes back one change after the other. “Back to the scan” beside it takes back all changes of the page.")}</li>
    <li>{t("The picture of the sheet stays as it is. Clefs, keys and time signatures can't be corrected yet.")}</li>
  </ul>
</details>

<details>
  <summary>{t("How to change a repeat")}</summary>
  <p>{t("Press the pencil and go to the bar where the repeat starts or ends. The button with the repeat sign sets a sign there, or takes it away. At the end of a passage you also choose how often it is played.")}</p>
  <p>{t("First and second endings can't be changed yet. Whether repeats are played at all is in the settings, under the playing order.")}</p>
</details>

<details>
  <summary>{t("How to practise with a MIDI keyboard")}</summary>
  <ul>
    <li>{t("Connect a keyboard or digital piano by USB, switch it on, and press the button with the round plug below the sheet, or the A key. Allow the access when the browser asks.")}</li>
    <li>{t("The band stays until all keys of a step are down. A wrong key turns red, and has to go up before it goes on. The step buttons or the arrow keys skip a place.")}</li>
    <li>{t("With one hand chosen, the app plays the other one with you. You can switch that off in the button's menu, and let your own keys sound in the app if your keyboard has no sound.")}</li>
    <li>{t("The button is there while the piano is shown. On a phone it opens a menu with the switch.")}</li>
    <li>{t("It works in Chrome, Edge and Firefox, but not in Safari, so not on an iPhone or iPad. The window has to be at least 360 pixels wide.")}</li>
    <li>{t("What you play is neither stored nor sent.")}</li>
  </ul>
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
    <li>{t("Your own sheets are read with some mistakes. Compare each page with the paper, and correct what is wrong.")}</li>
    <li>{t("Only printed music is read, not handwritten music.")}</li>
    <li>{t("Pedal marks on your own sheets are not read. The pedal follows a rule that you can choose.")}</li>
    <li>{t("Jumps such as D.S., D.C. and coda aren't followed.")}</li>
    <li>{t("There are only two instruments so far: piano, and electric guitar in standard tuning. You choose with the arrow beside the instrument's button.")}</li>
    <li>{t("In tablature, fret numbers with stems are read as a line of their own. The buttons 1, 2, 3 switch each line on and off, and one of them is on the neck. Without stems, they only tell where the notes above are played. Triplets aren't recognised, and bends, slides and other ways to play are left out.")}</li>
    <li>{t("Without tablature, the places on the guitar's neck are worked out from the notes.")}</li>
  </ul>
  <p>{t("Planned for later: playing along in tempo, and more instruments.")}</p>
</details>

<style>
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px; padding-left: 20px; }
  li + li { margin-top: 4px; }
  dl { margin: 0 0 8px; }
  dt { font-weight: 700; }
  dd { margin: 0 0 8px; }
</style>
