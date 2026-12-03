import { expect,test } from "bun:test";
import { orbitGalleryWaypoint, orbitShuttleWaypoint } from "./spaceport.ts";

test("shipyard guidance sends both galleries through the crosswalk before the hangar",()=>{
  const board={x:95,z:419};
  expect(orbitShuttleWaypoint({x:101,z:-125},board,true)).toEqual({x:100,z:93});
  expect(orbitShuttleWaypoint({x:-101,z:-220},board,true)).toEqual({x:-100,z:93});
  expect(orbitShuttleWaypoint({x:-97,z:93},board,true)).toEqual({x:0,z:93});
  expect(orbitShuttleWaypoint({x:0,z:93},board,true)).toEqual({x:0,z:263});
  expect(orbitShuttleWaypoint({x:0,z:275},board,true)).toEqual({x:48,z:406});
  expect(orbitShuttleWaypoint({x:48,z:406},board,true)).toEqual({x:85,z:406});
  expect(orbitShuttleWaypoint({x:85,z:406},board,true)).toEqual(board);
});

test("shipyard gallery guidance follows the side corridor to its door",()=>{
  const door={x:-111.2,z:-222};
  expect(orbitGalleryWaypoint({x:-67,z:94},door)).toEqual({x:-100,z:93});
  expect(orbitGalleryWaypoint({x:-98,z:93},door)).toEqual({x:-100,z:-222});
  expect(orbitGalleryWaypoint({x:-100,z:-219},door)).toEqual(door);
});
