// Dragging an entry of a list in a window to another place with the pointer.

const EDGE = 48, SCROLL = 10;  // pixels: near the list's edge a dragged entry scrolls it, by so much in each frame

interface Drag { id: string; order: string[]; held: boolean }

export class Dragging {
  #drag = $state.raw<Drag | null>(null);
  #list: () => HTMLElement | undefined;
  #pointer = 0;
  #middle = 0;  // of the dragged entry, from the pointer

  /** `list` has one child for each id, in the order that `order` gives while something is dragged. Newer ones follow. */
  constructor(list: () => HTMLElement | undefined) { this.#list = list; }

  get id() { return this.#drag?.id ?? null; }
  /** The order to show, or null if nothing is dragged. */
  get order() { return this.#drag?.order ?? null; }

  grab(event: PointerEvent, id: string, order: string[]) {
    if (event.button) return;
    event.preventDefault();  // no text is selected
    const {top, height} = (event.currentTarget as HTMLElement).closest("li")!.getBoundingClientRect();
    this.#pointer = event.clientY;
    this.#middle = top + height / 2 - this.#pointer;
    this.#drag = {id, order, held: true};
    requestAnimationFrame(this.#follow);
  }

  move(event: PointerEvent) { this.#pointer = event.clientY; }

  cancel() { this.#drag = null; }

  /** Lets go. The new order is shown until `store` is done with it; `before` are the entries before the dragged one. */
  async drop(store: (id: string, before: string[]) => unknown) {
    if (!this.#drag?.held) return;
    const dropped = this.#drag = {...this.#drag, held: false}, {id, order} = dropped;
    await store(id, order.slice(0, order.indexOf(id)));
    if (this.#drag === dropped) this.#drag = null;
  }

  #follow = () => {
    const drag = this.#drag, list = this.#list();
    if (!drag?.held || !list) return;
    const scroller = list.closest("dialog > div")!, {top, bottom} = scroller.getBoundingClientRect();
    if (this.#pointer < top + EDGE) scroller.scrollTop -= SCROLL;
    if (this.#pointer > bottom - EDGE) scroller.scrollTop += SCROLL;

    const {id, order} = drag, at = order.indexOf(id);
    const boxes = [...list.children].slice(0, order.length).map(row => row.getBoundingClientRect()), half = boxes[at].height / 2;
    // it changes places with an entry once its edge is past that entry's middle
    const before = boxes.filter((box, i) => i !== at &&
      (box.top + box.bottom) / 2 < this.#pointer + this.#middle + (i < at ? -half : half)).length;
    if (before !== at) this.#drag = {...drag, order: order.toSpliced(at, 1).toSpliced(before, 0, id)};
    requestAnimationFrame(this.#follow);
  };
}

/** The ids with one moved behind the nearest of `before` that still exists: others may have come or gone meanwhile. */
export function moveBehind(ids: string[], id: string, before: string[]): string[] {
  if (!ids.includes(id)) return ids;
  const others = ids.filter(other => other !== id);
  return others.toSpliced(others.indexOf(before.findLast(other => others.includes(other)) ?? "") + 1, 0, id);
}
