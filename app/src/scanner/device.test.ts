import {beforeEach, expect, test, vi} from "vitest";
import {browser, checkDevice, type Features} from "./device.ts";
import {Remembered} from "./remembered.ts";

const able: Features = {jspi: true, memory: 8, gpu: async () => true, free: async () => 5e9, keeps: async () => true};
const size = vi.fn(async (mode: string): Promise<number> => mode === "gpu" ? 230e6 : 215e6);
let remembered: Remembered;
beforeEach(() => {
  localStorage.clear();
  remembered = new Remembered("1");
});
const check = (features: Partial<Features> = {}, anyway = false) => checkDevice(remembered, {...able, ...features}, size, () => 90e6, anyway);

test.each<[string, Partial<Features>, object]>([
  ["a GPU: full speed", {}, {level: "full", mode: "gpu", download: 230e6}],
  ["no GPU: slowly", {gpu: async () => false}, {level: "slow", mode: "wasm", download: 215e6}],
  ["a GPU that can't be asked: slowly", {gpu: async () => { throw new Error("blocked"); }}, {level: "slow", mode: "wasm"}],
  ["no JSPI: not at all", {jspi: false}, {level: "practice", reason: "browser"}],
  ["too little storage: not at all", {free: async () => 250e6}, {level: "practice", reason: "storage"}],
  ["storage that the browser doesn't tell: tried", {free: async () => null}, {level: "full"}],
  ["little memory: not at all", {memory: 2}, {level: "practice", reason: "memory"}],
  ["memory that the browser doesn't tell: tried", {memory: undefined}, {level: "full"}],
])("%s", async (_, features, expected) => expect(await check(features)).toMatchObject(expected));

test("Safari and all browsers of an iPhone read without the GPU: there its files take too much memory to start", async () => {
  vi.stubGlobal("navigator", {vendor: "Google Inc.", gpu: {requestAdapter: async () => ({})}});
  expect(await browser.gpu()).toBe(true);
  vi.stubGlobal("navigator", {vendor: "Apple Computer, Inc.", gpu: {requestAdapter: async () => ({})}});
  expect(await browser.gpu()).toBe(false);
  vi.unstubAllGlobals();
});

test("once the files are there, no storage is needed", async () => {
  size.mockResolvedValueOnce(0);
  expect(await check({free: async () => 1e6})).toMatchObject({level: "full", download: 0});
});

test("where the browser keeps no files it reads all the same, and says that they aren't kept", async () => {
  expect(await check()).toMatchObject({kept: true});
  expect(await check({keeps: async () => false})).toMatchObject({level: "full", kept: false});
});

test("what the trial of the GPU needs comes a second time only where no files are kept", async () => {
  const keeps = async () => false;
  expect(await check()).toMatchObject({download: 230e6, traffic: 230e6});
  expect(await check({keeps})).toMatchObject({download: 230e6, traffic: 320e6});
  expect(await check({keeps, gpu: async () => false})).toMatchObject({traffic: 215e6});
  remembered.trial = true;
  expect(await check({keeps})).toMatchObject({traffic: 230e6});
});

test("a GPU that failed its trial isn't used, until a new version of the scanner", async () => {
  remembered.trial = false;
  expect(await check()).toMatchObject({level: "slow", mode: "wasm"});
  remembered = new Remembered("2");
  expect(await check()).toMatchObject({level: "full"});
});

test("trying anyway passes over storage and memory, but no browser can do without JSPI", async () => {
  expect(await check({memory: 2, free: async () => 0}, true)).toMatchObject({level: "full", tight: true});
  expect(await check({jspi: false}, true)).toMatchObject({level: "practice", reason: "browser"});
});

/** The tab died while it read this page, and the app is opened again. */
function crash(page: string, mode: "gpu" | "wasm") {
  remembered.begin({page, mode});
  remembered = new Remembered("1");
  remembered.findCrash();
}

test("a note that is left over pauses, and only the same page in the same mode again moves one mode down", async () => {
  crash("a", "gpu");
  expect(await check()).toMatchObject({level: "full", paused: {page: "a", mode: "gpu"}});
  remembered.goOn();
  expect((await check()).paused).toBeUndefined();
  crash("b", "gpu");
  expect(await check()).toMatchObject({level: "full", paused: {page: "b"}});
  crash("b", "gpu");
  expect(await check()).toMatchObject({level: "slow", mode: "wasm", paused: {page: "b"}});
  crash("b", "wasm");
  expect(await check()).toMatchObject({level: "slow"});
  crash("b", "wasm");
  expect(await check()).toMatchObject({level: "practice", reason: "crashes"});
  expect(await check({}, true)).toMatchObject({level: "slow", mode: "wasm"});
});

test("a tab that was closed or reloaded asks too, but doesn't count", async () => {
  const leave = () => {
    remembered.begin({page: "a", mode: "gpu"});
    remembered.leave();
    remembered = new Remembered("1");
    remembered.findCrash();
  };
  leave();
  leave();
  expect(await check()).toMatchObject({level: "full", paused: {page: "a", mode: "gpu"}});
  crash("a", "gpu");
  leave();
  expect(await check()).toMatchObject({level: "full"});
  crash("a", "gpu");
  expect(await check()).toMatchObject({level: "slow"});
});

test("a page that ends well in between makes the next crash the first one", async () => {
  crash("a", "gpu");
  remembered.begin({page: "a", mode: "gpu"});
  remembered.end();
  crash("a", "gpu");
  expect(await check()).toMatchObject({level: "full"});
});

test("where nothing can be stored it is remembered for the visit", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("", "QuotaExceededError"); });
  remembered.trial = false;
  expect(await check()).toMatchObject({level: "slow"});
  vi.restoreAllMocks();
});
