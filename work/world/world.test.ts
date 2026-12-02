import { expect, test } from "bun:test";
import { deckProfileContains, streetDeckHeight, streetDeckHole } from "./geometry.ts";
import { LEVELS, TOP } from "./world-constants.ts";
import * as world from "./world.ts";

test("builds the same starting sector from a saved seed", () => {
  expect(typeof world.buildSector).toBe("function");
  const sector = world.buildSector("vertical-regression", 0, 0, true);

  expect(sector.shaft).toEqual({ x: 0, z: -122, r: 76 });
  expect(sector.shuttleDock?.id).toBe("port:0:0");
  expect(sector.bands.map(band => band.length)).toEqual([2105, 3197, 4598, 4535, 4348, 4687, 1378]);
  expect(world.buildSector("vertical-regression", 0, 0, true)).toEqual(sector);
});

test("tapered deck supports leave clearance beside their lower edges", () => {
  for (const shape of ["deckHaunch", "bridgeKeel"]) {
    expect(deckProfileContains(shape, 4, 0, 10, 20, -.45, .2)).toBe(false);
    expect(deckProfileContains(shape, 4, 0, 10, 20, .43, .2)).toBe(true);
    expect(deckProfileContains(shape, 1, 0, 10, 20, -.45, .2)).toBe(true);
  }
});

test("main and intermediate tiers use walkable recessed deck tiles", () => {
  const sector=world.buildSector("vertical-regression",0,0,true);
  for(const band of sector.bands.slice(1)){
    const decks=band.filter(box=>box.shape==="streetDeck");
    expect(decks.length).toBeGreaterThan(0);
    for(const deck of decks){
      expect(sector.solids.some(list=>list.includes(deck))).toBe(true);
      expect(sector.surfaces.some(list=>list.includes(deck))).toBe(true);
      if(sector.shaft && Math.abs(deck.z-sector.shaft.z)<deck.d/2){
        expect(Math.abs(deck.x)-deck.w/2).toBeGreaterThan(sector.shaft.r);
      }
    }
  }
  const ridge=sector.bands[TOP].find(b=>b.shape==="streetDeckOpening")!;
  expect(ridge.y+ridge.h/2).toBe(LEVELS[TOP].y+world.SURFACE_DECK);
  expect(streetDeckHeight(0,0)).toBeCloseTo(-.22);
  expect(streetDeckHeight(-.5,0)).toBe(.5);
  expect(streetDeckHeight(-.25,0)).toBeGreaterThan(streetDeckHeight(0,0));
  expect(streetDeckHole(.12,.12)).toBe(true);
  expect(streetDeckHole(.01,.12,.02,0)).toBe(false);
  expect(streetDeckHole(-.12,.12)).toBe(false);
});

test("shaft hall meets the dock without overlapping its panels", () => {
  const sector=world.buildSector("vertical-regression",0,0,true);
  const deck=sector.bands[TOP];
  const dock=deck.find(b=>b.x===78 && b.z===-122 && b.y===LEVELS[TOP].y-.6 && b.w===45)!;
  const hall=deck.find(b=>b.z===-122 && b.x===117.5 && b.w===34 && b.d===43)!;
  expect(dock.x+dock.w/2).toBe(hall.x-hall.w/2);
  const terminal=deck.find(b=>b.z===-122 && b.x===144 && b.w===19 && b.d===29)!;
  expect(hall.x+hall.w/2).toBe(terminal.x-terminal.w/2);
});
