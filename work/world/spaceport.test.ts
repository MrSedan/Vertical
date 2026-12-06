import { expect,test } from "bun:test";
import { buildPublicSquare } from "./city-districts.ts";
import { OCT_DIAGONAL, OCT_EDGE } from "./geometry.ts";
import { orbitGalleryWaypoint, orbitShuttleWaypoint } from "./spaceport.ts";
import { MAT } from "./world.ts";

test("the Ridge plaza markings stay on its chamfered floor",()=>{
  const parts:{x:number;z:number;w:number;d:number;shape:string}[]=[];
  buildPublicSquare((x,_y,z,w,_h,d,_color,material,_solid,_walkable,_angle,shape="")=>{
    if(material===MAT.deck) parts.push({x,z,w,d,shape});
  },{dock:{x:-2.36,z:48,y:0,w:57,d:57}},true);
  const floor=parts.find(part=>part.shape==="oct")!;
  const markings=parts.filter(part=>part!==floor);
  expect(markings).toHaveLength(2);
  for(const stripe of markings){
    const u=(Math.abs(stripe.x-floor.x)+stripe.w/2)/floor.w;
    const v=(Math.abs(stripe.z-floor.z)+stripe.d/2)/floor.d;
    expect(u).toBeLessThan(OCT_EDGE);
    expect(v).toBeLessThan(OCT_EDGE);
    expect(u+v).toBeLessThan(OCT_DIAGONAL);
  }
});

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
