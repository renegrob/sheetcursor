import {expect, test} from "vitest";
import {hasRoom, placeCard, type Box} from "./card.ts";

const box = (left: number, top: number, width: number, height: number): Box => ({left, top, right: left + width, bottom: top + height});
const desktop = {width: 1400, height: 900}, phone = {width: 390, height: 840}, size = {width: 340, height: 200};
const covers = (at: {left: number; top: number}, other: Box, {width, height} = size) =>
  at.left < other.right && at.left + width > other.left && at.top < other.bottom && at.top + height > other.top;

test("the card stands close to the control, inside the screen", () => {
  const button = box(20, 840, 60, 44), at = placeCard(size, desktop, [button]);
  expect([covers(at, button), at.left >= 0, at.top + size.height <= 900, 840 - (at.top + size.height) < 30]).toEqual([false, true, true, true]);
});

test("it also leaves the other places free if there is room", () => {
  const button = box(700, 800, 60, 44), notes = box(200, 550, 1000, 230), line = box(230, 60, 940, 120);
  const at = placeCard(size, desktop, [button, line, notes]);
  expect([button, line, notes].map(place => covers(at, place))).toEqual([false, false, false]);
});

test("where there isn't, the control matters more", () => {
  const button = box(10, 400, 1380, 60), rest = [box(0, 0, 1400, 390), box(0, 470, 1400, 430)];
  expect(covers(placeCard(size, desktop, [button, ...rest]), button)).toBe(false);
});

test("it stays where it is while it leaves the control free, whatever else comes under it", () => {
  const now = {left: 900, top: 300};
  expect(placeCard(size, desktop, [box(100, 100, 60, 44)], now)).toEqual(now);
  expect(placeCard(size, desktop, [box(100, 100, 60, 44), box(950, 350, 60, 44)], now)).toEqual(now);
  expect(placeCard(size, desktop, [box(950, 350, 60, 44)], now)).not.toEqual(now);
  expect(placeCard(size, {width: 1000, height: 900}, [box(100, 100, 60, 44)], now)).not.toEqual(now);
});

test("on a phone it takes the free edge", () => {
  const wide = {width: 374, height: 200};
  expect(placeCard(wide, phone, [box(0, 60, 390, 100)])).toEqual({left: 8, top: 632});
  expect(placeCard(wide, phone, [box(0, 780, 390, 44)])).toEqual({left: 8, top: 8});
});

test("on a phone it leaves the edge if something else is there", () => {
  const wide = {width: 374, height: 200}, button = box(0, 780, 390, 44), band = box(20, 60, 14, 70);
  const at = placeCard(wide, phone, [button, band]);
  expect([covers(at, button, wide), covers(at, band, wide)]).toEqual([false, false]);
});

test("there is room for the card if it fits on one side of the control", () => {
  const low = {width: 667, height: 375}, card = {width: 360, height: 150};
  expect(hasRoom(card, low, box(0, 180, 667, 100))).toBe(true);
  expect(hasRoom(card, low, box(0, 120, 667, 150))).toBe(false);
  expect(hasRoom(card, low, box(400, 0, 267, 375))).toBe(true);
});
