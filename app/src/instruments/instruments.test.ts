import {expect, test} from "vitest";
import {guess} from "./instruments.ts";

test("tablature on any page tells of a guitar, unless a part has staves for two hands", () => {
  const staff = {parts: [1]}, tab = {parts: [1], tab: true as const}, piano = {parts: [2]};
  expect([guess([staff, tab]), guess([{parts: [1, 1], tab: true}])]).toEqual(["guitar", "guitar"]);
  expect([guess([staff]), guess([]), guess([tab, piano]), guess([{parts: [1, 2], tab: true}])]).toEqual(Array(4).fill("piano"));
});
