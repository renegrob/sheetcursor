<!-- Everything the app uses, with the licence texts and notes in their original wording. The parent renders it in a window. -->
<script lang="ts">
  import {addressOf} from "../scanner/scanner.ts";
  import {t} from "../text/i18n.svelte.ts";
  import {credits} from "./credits.ts";
  import LicenceText from "./LicenceText.svelte";

  /** The texts that the app was built with; there are none without a built scanner. */
  const present = (files: string[] = []) => files.filter(name => addressOf(`licenses/${name}`));
</script>

{#snippet texts(files: string[])}
  {#each files as name (name)}
    <LicenceText file="licenses/{name}" title={files.length > 1 ? t("Licence text: {name}", {name}) : t("Licence text")} />
  {/each}
{/snippet}

<ul>
  {#each credits as {name, link, licence, text, files, about, notes = [], sources, contains} (name)}
    <li>
      <a href={link} target="_blank" rel="noreferrer">{name}</a>
      {#if about}<p>{t(about)}</p>{/if}
      <p class="licence">{t("Licence: {licence}", {licence: t(licence)})}</p>
      {#each notes as note (note)}<p lang="en">{note}</p>{/each}
      {#if sources}
        <ul class="sources" lang="en">
          {#each sources as source (source.name)}
            {const address = "link" in source ? source.link : addressOf(source.file)}
            {#if address}<li><a href={address} target="_blank" rel="noreferrer">{source.name}</a></li>{/if}
          {/each}
        </ul>
      {/if}
      {#if text}<LicenceText {text} title={t("Licence text")} />{/if}
      {@render texts(present(files))}
      {#if contains}
        <details>
          <summary>{t("What is built into it")}</summary>
          <ul class="parts">
            {#each contains as part (part.name)}
              <li>
                <span lang="en">{part.name}</span>
                {#if part.licence}<p class="licence">{t("Licence: {licence}", {licence: t(part.licence)})}</p>{/if}
                {@render texts(present(part.files))}
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul { margin: 0; padding: 0; list-style: none; }
  li + li { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  a { color: var(--right); }
  li > a:first-child { font-weight: 700; }
  p { margin: 4px 0 0; }
  .licence { color: var(--quiet); font-size: 14px; }
  .sources { margin: 6px 0; padding-left: 20px; list-style: disc; font-size: 14px; }
  .sources li { margin: 4px 0; padding: 0; border: 0; }
  .sources a { font-weight: 400; overflow-wrap: anywhere; }
  .parts { padding-left: 14px; border-left: 3px solid var(--line); }
</style>
