import { expect,test } from "bun:test";
import { moveRenderBoxes, sectorsAhead, surfaceVariation } from "./city-streaming.ts";
import type { WorldBox } from "../world/world-types.ts";

test("rebases city render boxes without changing their gameplay records",()=>{
  const shell=Object.freeze({
    x:8,y:50006,z:12,w:30,h:7,d:22,angle:.2,roll:.05,shape:"deckHaunch",
    color:0x233d48,material:1,owner:7,footprint:{kind:"oct"},
  } as const satisfies WorldBox);
  expect(moveRenderBoxes([shell],440,-880)[0]).toEqual({...shell,x:448,z:-868});
  expect(shell.x).toBe(8);
  expect(shell.z).toBe(12);
});

test("prefetches only the three detailed sectors that enter at the next edge",()=>{
  expect(sectorsAhead(0,0,0,0)).toEqual([]);
  expect(sectorsAhead(175,-56,0,0)).toEqual([{x:2,z:0},{x:2,z:-1},{x:2,z:1}]);
  expect(sectorsAhead(175,-205,0,0)).toEqual([{x:0,z:-2},{x:-1,z:-2},{x:1,z:-2}]);
  expect(sectorsAhead(-620,907,-1,2)).toEqual([{x:-3,z:2},{x:-3,z:1},{x:-3,z:3}]);
});

test("the surface texture phase survives a change of city batch origin",()=>{
  const floor=Object.freeze({
    x:8.5,y:50006,z:12.25,w:30,h:7,d:22,angle:.2,roll:.05,shape:"deckHaunch",
    color:0x233d48,material:1,
  } satisfies WorldBox);
  const [moved]=moveRenderBoxes([floor],440,-880);
  expect(surfaceVariation(floor,-2200,-1320)).toBe(surfaceVariation(moved,-2640,-440));
});
