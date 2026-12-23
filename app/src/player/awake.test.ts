import {afterEach, expect, test, vi} from "vitest";
import {stayAwake} from "./awake.ts";

afterEach(() => { vi.restoreAllMocks(); });
const comeBack = () => document.dispatchEvent(new Event("visibilitychange"));

test("asks again when the page comes back, and lets go at the end", async () => {
  const release = vi.fn(async () => {});
  const request = vi.spyOn(navigator.wakeLock, "request").mockResolvedValue({release} as unknown as WakeLockSentinel);
  const letGo = stayAwake();
  comeBack();
  expect(request).toHaveBeenCalledTimes(2);
  letGo();
  comeBack();
  expect(request).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2));  // also those granted only after the end
});

test("a refusal is ignored", async () => {
  vi.spyOn(navigator.wakeLock, "request").mockRejectedValue(new DOMException("no", "NotAllowedError"));
  const letGo = stayAwake();
  await Promise.resolve();
  letGo();
});
