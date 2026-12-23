<!-- Everything the app uses, with the licence texts in their original wording. The parent renders it in a window. -->
<script lang="ts">
  import {t} from "../text/i18n.svelte.ts";
  import {credits} from "./credits.ts";
</script>

<ul>
  {#each credits as {name, link, licence, text, about}}
    <li>
      <a href={link} target="_blank" rel="noreferrer">{name}</a>
      {#if about}<p>{t(about)}</p>{/if}
      <p class="licence">{t("Licence: {licence}", {licence: t(licence)})}</p>
      {#if text}
        <details>
          <summary>{t("Licence text")}</summary>
          <pre lang="en">{text}</pre>
        </details>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul { margin: 0; padding: 0; list-style: none; }
  li + li { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
  a { color: var(--right); font-weight: 700; }
  p { margin: 4px 0 0; }
  .licence { color: var(--quiet); font-size: 14px; }
  summary { padding: 10px 0; cursor: pointer; }
  pre { margin: 0; padding: 12px; border-radius: 8px; background: var(--background); font-size: 12px; white-space: pre-wrap; }
</style>
