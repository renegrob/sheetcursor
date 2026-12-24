// How much of the scanner has arrived. It comes in two parts if the GPU is tried first, and counts as one download.
export class Loading {
  #before = 0;  // bytes of the parts that are done
  #loaded = $state(0);
  #total = $state(0);

  reset() { this.#before = this.#loaded = this.#total = 0; }
  /** A part begins, and so much is missing from here on. */
  begin(missing: number) {
    this.#before = this.#loaded;
    this.#total = this.#before + missing;
  }
  /** Of this part, from the network. */
  arrived(bytes: number) { this.#loaded = this.#before + bytes; }

  /** In bytes; null if nothing is left to come. */
  get left(): {done: number; total: number} | null {
    return this.#loaded < this.#total ? {done: this.#loaded, total: this.#total} : null;
  }
}
