import {expect, test} from "vitest";
import {columnsOf, match} from "./heads.ts";

test("heads closer than one staff space are one column, at their middle", () => {
  expect(columnsOf([130, 100, 104, 108, 139, 150], 10)).toEqual([104, 134.5, 150]);
});

test("steps take the columns in order, by where homr saw any of their notes", () => {
  expect(match([[95], [128, 170], [150]], [100, 130, 160], 10)).toEqual([100, 130, 160]);
});

test("a column too many is left out, and a step without a column has none", () => {
  expect(match([[100], [160]], [100, 130, 160], 10)).toEqual([100, 160]);
  expect(match([[100], [200], [300]], [100, 300], 10)).toEqual([100, null, 300]);
  expect(match([[100], []], [], 10)).toEqual([null, null]);
});
