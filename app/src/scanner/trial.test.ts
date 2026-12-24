import {expect, test} from "vitest";
import type {Mode} from "./protocol.ts";
import {trial} from "./trial.ts";

const right = Array.from({length: 1000}, (_, i) => i % 5);
const wrong = (count: number) => right.map((label, i) => i < count ? label + 1 : label);
const run = (gpu: () => Promise<number[]>) => trial(async (mode: Mode) => mode === "wasm" ? right : gpu(), 20);

test("a GPU passes if at least 99.5% of its labels are right", async () => {
  expect(await run(async () => right)).toBe(true);
  expect(await run(async () => wrong(5))).toBe(true);
  expect(await run(async () => wrong(6))).toBe(false);
  expect(await run(async () => [])).toBe(false);
});

test("a GPU that fails or never answers doesn't pass", async () => {
  expect(await run(() => Promise.reject(new Error("lost")))).toBe(false);
  expect(await run(() => new Promise(() => {}))).toBe(false);
});

test("a failure without the GPU says nothing about the GPU", async () => {
  await expect(trial(() => Promise.reject(new Error("memory")))).rejects.toThrow("memory");
});
