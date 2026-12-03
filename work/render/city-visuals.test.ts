import { expect,test } from "bun:test";
import { stratumAt, towerTierHeights } from "./city-visuals.ts";

test("keeps the existing band boundaries when choosing the visual stratum",()=>{
  expect([0,3600,9600,17800,27800,38900,50000].map(stratumAt))
    .toEqual(["underworld","underworld","industrial","industrial","industrial","industrial","surface"]);
});

test("places tower steps every 200 m without changing the existing top height",()=>{
  expect(towerTierHeights(585)).toEqual([200,200,185]);
  expect(towerTierHeights(400)).toEqual([200,200]);
});
