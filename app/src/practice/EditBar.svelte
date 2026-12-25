<!-- The bar for correcting notes. It stands in the place of the controls. -->
<script lang="ts">
  import DeleteDialog from "../library/DeleteDialog.svelte";
  import Menu from "../Menu.svelte";
  import MenuChoice from "../MenuChoice.svelte";
  import SplitButton from "../SplitButton.svelte";
  import type {Player} from "../player/player.svelte.ts";
  import {language, t} from "../text/i18n.svelte.ts";
  import {fullName, type NameStyle} from "../text/names.ts";
  import type {Editing} from "./editing.svelte.ts";
  import Icon from "./Icon.svelte";
  import NoteSign from "./NoteSign.svelte";
  import type {Practice} from "./practice.svelte.ts";
  import {lengthOf, valueOf, VALUES, type Value} from "./values.ts";

  interface Props { practice: Practice; player: Player; editing: Editing; style: NameStyle; page: {id: string; number: number}; ondone: () => void }
  const {practice, player, editing, style, page, ondone}: Props = $props();

  const note = $derived(editing.note), bars = $derived(practice.timeline.bars), numberOf = (bar: number) => bars[bar].number;
  const here = $derived(practice.place);
  const place = $derived(editing.emptyBar !== null ? t("Bar {bar}, no notes", {bar: numberOf(editing.emptyBar)}) :
    !here ? "" : here.step === null ? t("Bar {bar}, rest", {bar: here.bar}) : t("Bar {bar}, step {step}", {bar: here.bar, step: here.step}));

  const names: Record<Value["value"], string> = $derived({1: t("whole note"), 2: t("half note"), 4: t("quarter note"), 8: t("eighth note"), 16: t("16th note"), 32: t("32nd note")});
  const value = $derived(note && note.graceTo === undefined ? valueOf(note.length) : null);
  const length = $derived(value ? [names[value.value], value.dotted && t("dotted"), value.triplet && t("triplet")].filter(Boolean).join(", ") : "");
  const setValue = (changed: Partial<Value>) => editing.setLength(lengthOf({value: 4, dotted: false, triplet: false, ...value, ...changed}));

  const alters = $derived([{alter: -1, sign: "♭", name: t("Flat")}, {alter: 0, sign: "♮", name: t("Natural")}, {alter: 1, sign: "♯", name: t("Sharp")}] as const);
  const hands = $derived([{hand: "L", name: t("Left hand")}, {hand: "R", name: t("Right hand")}] as const);
  const other = $derived(hands.find(({hand}) => hand !== note?.row)!);
  const loop = $derived(practice.loop && {from: numberOf(practice.loop.from), to: numberOf(practice.loop.to)});
  const bar = $derived(editing.bar === null ? 0 : numberOf(editing.bar));

  const id = $props.id(), menus: Record<string, Menu> = $state({});
  let question: DeleteDialog;

  /** Where there is a choice the button opens a menu instead. */
  function tieOrUntie(event: MouseEvent) {
    if (editing.canTieOn) return;
    event.preventDefault();  // else the menu that belongs to the button from now on would open with this click
    editing.toggleTie();
  }
  function choose(menu: string, change: () => void) {
    change();
    menus[menu].close();
  }
</script>

{#snippet opener(menu: string, label: string, disabled: boolean, content: import("svelte").Snippet)}
  <button class="menu" aria-label={label} title={label} aria-haspopup="menu" popovertarget="{id}-{menu}" {disabled}>{@render content()}</button>
{/snippet}

<div class="editbar" role="group" aria-label={t("Correct notes")} data-tour="editbar">
  <span class="group">
    <button aria-label={t("Step back")} title={t("Step back (left arrow)")} onclick={() => player.back()}><Icon name="back" /></button>
    <button aria-label={t("Step forward")} title={t("Step forward (right arrow)")} onclick={() => player.forward()}><Icon name="forward" /></button>
  </span>
  <span class="place">{place}</span>
  <span class="group">
    <button aria-label={t("Lower")} title={t("One step lower (down arrow)")} disabled={!note} onclick={() => editing.stepBy(-1)}><Icon name="down" /></button>
    <button aria-label={t("Higher")} title={t("One step higher (up arrow)")} disabled={!note} onclick={() => editing.stepBy(1)}><Icon name="up" /></button>
  </span>
  <span class="alters">
    {#each alters as {alter, sign, name}}
      <button aria-label={name} title={name} aria-pressed={note?.alter === alter} disabled={!note} onclick={() => editing.setAlter(alter)}>{sign}</button>
    {/each}
  </span>
  <span class="group">
    {#snippet sign()}{#if value}<NoteSign {...value} />{:else}<NoteSign value={4} />{/if}{/snippet}
    {@render opener("length", length ? t("Length: {length}", {length}) : t("Length"), !editing.canSetLength, sign)}
    <button aria-label={t("Earlier")} title={t("Starts earlier")} disabled={!editing.canMoveEarlier} onclick={() => editing.moveBy(-1)}><Icon name="earlier" /></button>
    <button aria-label={t("Later")} title={t("Starts later")} disabled={!editing.canMove} onclick={() => editing.moveBy(1)}><Icon name="later" /></button>
  </span>
  <span class="group">
    {#if practice.instrument.hands && practice.hasInstrument}
      {#snippet hand()}{note?.row === "L" ? t("Left") : t("Right")}{/snippet}
      {@render opener("hand", t("Hand: {hand}", {hand: note?.row === "L" ? t("Left") : t("Right")}), !editing.canSetHand, hand)}
    {/if}
    <button aria-label={t("Tie")} title={t("Tie to the next note of this pitch")} aria-pressed={editing.tied} disabled={!editing.canTie}
      aria-haspopup={editing.canTieOn ? "menu" : undefined} popovertarget={editing.canTieOn ? `${id}-tie` : undefined}
      onclick={tieOrUntie}><Icon name="tie" /></button>
  </span>
  <span class="group">
    {#snippet add()}<Icon name="add" />{/snippet}
    {@render opener("add", t("Add a note"), !editing.canAdd, add)}
    <button aria-label={t("Delete the note")} title={t("Delete the note (Delete)")} disabled={!note} onclick={() => editing.remove()}><Icon name="delete" /></button>
    {#snippet repeat()}<Icon name="repeat" />{/snippet}
    {@render opener("repeat", t("Repeat"), editing.bar === null, repeat)}
  </span>
  <span class="group">
    <SplitButton label={t("Undo")} title={t("Undo the last correction (Ctrl+Z)")} tour="undo" menu="{id}-undo" menuLabel={t("More to take back")}
      disabled={!editing.canUndo} onclick={() => editing.undo()}><Icon name="undo" /></SplitButton>
    <button class="main" title={t("Done (Esc)")} onclick={ondone}>{t("Done")}</button>
  </span>
  <p class="only-heard" role="status">{note ? `${fullName(note, style, language())}${length && `, ${length}`}` : place}</p>
</div>

<Menu id="{id}-length" bind:this={menus.length} label={t("Length")}>
  {#each VALUES as one (one)}
    <MenuChoice checked={value?.value === one} onclick={() => choose("length", () => setValue({value: one, dotted: false}))}><NoteSign value={one} />{names[one]}</MenuChoice>
  {/each}
  <hr>
  <MenuChoice several checked={!!value?.dotted} onclick={() => choose("length", () => setValue({dotted: !value?.dotted, triplet: false}))}>{t("dotted")}</MenuChoice>
  <MenuChoice several checked={!!value?.triplet} onclick={() => choose("length", () => setValue({triplet: !value?.triplet, dotted: false}))}>{t("triplet")}</MenuChoice>
</Menu>

<Menu id="{id}-hand" bind:this={menus.hand} label={t("Hand")}>
  {#each hands as {hand, name} (hand)}
    <MenuChoice checked={note?.row === hand} onclick={() => choose("hand", () => editing.setHand(hand))}>{name}</MenuChoice>
  {/each}
  {#if loop}
    <hr>
    <button role="menuitem" tabindex="-1" onclick={() => choose("hand", () => editing.setHand(other.hand, true))}>
      {t("Bars {from} to {to}: all notes of this hand to the other one", loop)}</button>
  {/if}
</Menu>

<Menu id="{id}-tie" bind:this={menus.tie} label={t("Tie")}>
  <button role="menuitem" tabindex="-1" onclick={() => choose("tie", () => editing.tieOn())}>{t("Tie the next note of this pitch too")}</button>
  <button role="menuitem" tabindex="-1" onclick={() => choose("tie", () => editing.toggleTie())}>{t("Remove the tie")}</button>
</Menu>

<Menu id="{id}-add" bind:this={menus.add} label={t("Add a note")}>
  {#if editing.emptyBar !== null}
    <button role="menuitem" tabindex="-1" onclick={() => choose("add", () => editing.addAbove())}>{t("At the start of the bar")}</button>
  {:else}
    <button role="menuitem" tabindex="-1" onclick={() => choose("add", () => editing.addAbove())}>{t("To this chord")}</button>
    <button role="menuitem" tabindex="-1" onclick={() => choose("add", () => editing.addAfter())}>{t("After this note")}</button>
  {/if}
</Menu>

<Menu id="{id}-repeat" bind:this={menus.repeat} label={t("Repeat")}>
  {#if editing.repeat}
    {const {from, to, times} = $derived(editing.repeat)}
    {const played = $derived(from === to ? t("Bar {bar} is played:", {bar: numberOf(from)}) : t("Bars {from} to {to} are played:", {from: numberOf(from), to: numberOf(to)}))}
    <p aria-hidden="true">{played}</p>
    <div class="times" role="group" aria-label={played}>
      {#each [2, 3, 4, 5, 6, 7, 8] as count (count)}
        <button role="menuitemradio" aria-checked={count === times} tabindex="-1" onclick={() => choose("repeat", () => editing.setTimes(count))}>{count}×</button>
      {/each}
    </div>
    <hr>
  {/if}
  <MenuChoice several checked={editing.startsHere} onclick={() => choose("repeat", () => editing.toggleStart())}>{t("A repeat starts at bar {bar}", {bar})}</MenuChoice>
  <MenuChoice several checked={editing.endsHere} onclick={() => choose("repeat", () => editing.toggleEnd())}>{t("A repeat ends after bar {bar}", {bar})}</MenuChoice>
  {#if practice.order === "printed"}<p>{t("Repeats aren't played now: in the settings, the playing order is “As printed”.")}</p>{/if}
</Menu>

<Menu id="{id}-undo" bind:this={menus.undo} label={t("More to take back")}>
  <button role="menuitem" tabindex="-1" disabled={!editing.isCorrected(page.id)} onclick={() => choose("undo", () => question.open())}>{t("Back to the scan")}…</button>
</Menu>

<DeleteDialog bind:this={question} title={t("Page {page} back to the scan?", {page: page.number})} action={t("Back to the scan")} ondelete={() => editing.reset(page.id)}>
  <p>{t("All corrections of this page go. This can't be undone.")}</p>
</DeleteDialog>

<style>
  .editbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 16px;
    padding: 8px var(--side);
    background: var(--panel);
  }
  .group { display: flex; align-items: center; gap: 8px; }
  .place { min-width: 124px; text-align: center; }
  .editbar button { display: inline-flex; align-items: center; justify-content: center; min-width: 48px; padding: 0 10px; }
  .editbar button[aria-pressed="true"] { border-color: var(--text); background: var(--text); color: #fff; }
  .alters { display: flex; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); overflow: hidden; }
  .alters button { border: 0; border-radius: 0; font-size: 20px; }
  .alters button + button { border-left: 1px solid var(--line); }
  .alters button:focus-visible { outline-offset: -4px; }  /* else it is cut off */
  .alters button[aria-pressed="true"]:focus-visible { outline-color: var(--band); }
  .menu { min-width: 56px; }

  p { margin: 0; padding: 4px 8px 6px; color: var(--quiet); font-size: 14px; }
  hr { margin: 6px 0; border: 0; border-top: 1px solid var(--line); }
  .times { display: flex; flex-wrap: wrap; }
  .times button { justify-content: center; width: 25%; }
  .times button[aria-checked="true"] { background: var(--text); color: #fff; font-weight: 700; }

  @media (width < 1360px) {
    .editbar { gap: 8px 12px; }
  }
  @media (width < 680px), (height < 500px) {
    .editbar { gap: 4px 6px; padding-block: 4px; }
    .group { gap: 4px; }
    .place { min-width: 100px; font-size: 14px; }
    .editbar button { min-width: 44px; padding: 0 6px; font-size: 14px; }
    .alters button { font-size: 18px; }
  }
  @media (width < 350px) {
    .editbar button { min-width: 40px; padding: 0 5px; }  /* four lines, also with a wide arrow for fingers */
  }
</style>
