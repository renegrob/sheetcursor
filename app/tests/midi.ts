// A made-up MIDI keyboard for the browser tests.
import type {Page} from "@playwright/test";

/** To be called before the page loads. `answer`: of the user, when the browser asks. */
export async function useMidi(page: Page, {name = "Test piano", answer = "yes" as "yes" | "no" | "impossible"} = {}) {
  await page.addInitScript(({name, answer}) => {
    const input = {id: "1", name, state: "connected", onmidimessage: null as ((event: object) => void) | null};
    const access = {inputs: new Map([["1", input]]), onstatechange: null as (() => void) | null};
    const ask = async () => {
      if (answer === "no") throw new DOMException("", "NotAllowedError");
      return access;
    };
    Object.defineProperty(navigator, "requestMIDIAccess", {value: answer === "impossible" ? undefined : ask});
    Object.assign(window, {
      sendMidi: (...bytes: number[]) => input.onmidimessage?.({data: new Uint8Array(bytes), timeStamp: performance.now()}),
      plugMidi: (state: string) => { input.state = state; access.onstatechange?.(); },
    });
  }, {name, answer});
}

const send = (page: Page, status: number, keys: number[]) =>
  page.evaluate(([status, ...keys]) => { for (const key of keys) (window as any).sendMidi(status, key, 80); }, [status, ...keys]);
export const press = (page: Page, ...keys: number[]) => send(page, 0x90, keys);
export const release = (page: Page, ...keys: number[]) => send(page, 0x80, keys);
export const plug = (page: Page, connected: boolean) => page.evaluate(state => (window as any).plugMidi(state), connected ? "connected" : "disconnected");
