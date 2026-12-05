import { expect,test } from "bun:test";
import { hasTowerCladding, isEnclosedBridge, stratumAt, towerRoof, towerTierHeights } from "./city-visuals.ts";
import { buildSector, MAT } from "../world/world.ts";
import { TOP } from "../world/world-constants.ts";
import type { WorldBox } from "../world/world-types.ts";

test("keeps the existing band boundaries when choosing the visual stratum",()=>{
  expect([0,3600,9600,17800,27800,38900,50000].map(stratumAt))
    .toEqual(["underworld","underworld","industrial","industrial","industrial","industrial","surface"]);
});

test("places tower steps every 200 m without changing the existing top height",()=>{
  expect(towerTierHeights(585)).toEqual([200,200,185]);
  expect(towerTierHeights(400)).toEqual([200,200]);
});

test("uses the top face of the stepped tower in the same building",()=>{
  const base: WorldBox={x:20,y:80,z:10,w:68,h:160,d:64,angle:0,roll:0,
    color:0,material:MAT.tower,shape:"industrialShell",owner:1,storey:5.8};
  const upper={...base,x:27,y:200,z:15,w:38,h:80,d:34,material:MAT.glasswall,shape:"towerShoulder"};
  const neighbor={...upper,x:75,y:230,owner:2};
  const sibling={...base,x:64,y:160,z:35,w:72,h:220};
  const light={...upper,y:249,h:2,material:MAT.light,shape:"",storey:0};
  const roof=towerRoof(base,[base,upper,neighbor,sibling,light]);
  expect([roof.x,roof.y,roof.z]).toEqual([27,240,15]);
  expect(roof.w).toBeCloseTo(38*.8*Math.cos(Math.PI/8));
  expect(roof.d).toBeCloseTo(34*.8*Math.cos(Math.PI/8));
});

test("uses the upward face of a hanging tower",()=>{
  const hanging: WorldBox={x:20,y:80,z:10,w:68,h:160,d:64,angle:0,roll:Math.PI,
    color:0,material:MAT.tower,shape:"spireCrown",owner:1,storey:5.8};
  const roof=towerRoof(hanging,[hanging]);
  expect(roof.y).toBe(160);
  expect(roof.w).toBeCloseTo(68*.98*Math.cos(Math.PI/8));
});

test("surface crown beacons leave the center of the roof clear",()=>{
  const boxes=buildSector("vertical-review",-1,-2,true).bands[TOP];
  const crowns=boxes.filter(box=>box.shape==="spireCrown" && box.material===MAT.steel && box.h>=26 && box.h<=58);
  expect(crowns.length).toBeGreaterThan(0);
  for(const crown of crowns){
    const y=crown.y+crown.h/2;
    const beacon=boxes.find(box=>box.owner===crown.owner && box.material===MAT.light &&
      Math.abs(box.y-box.h/2-y)<.01 && Math.abs(box.x-crown.x)<.01);
    expect(beacon).toBeDefined();
    expect(Math.abs(beacon!.z-crown.z)).toBeGreaterThan(beacon!.d/2);
  }
});

test("surface service platforms do not get suspended bridge lights",()=>{
  const [service]=buildSector("vertical-review",-6,-2,true).bands[TOP].filter(box=>box.shape==="bridgeKeel" && box.w===69);
  const bridge=buildSector("vertical-regression",0,0,true).bands.flat().find(box=>box.bridgeFloor==="support");
  expect(service).toBeDefined();
  expect(bridge).toBeDefined();
  expect(isEnclosedBridge(service)).toBe(false);
  expect(isEnclosedBridge(bridge!)).toBe(true);
});

test("tapered buildings use their own facade without a second set of panels",()=>{
  expect(hasTowerCladding({shape:"towerShoulder",owner:1})).toBe(false);
  expect(hasTowerCladding({shape:"",owner:0})).toBe(false);
  expect(hasTowerCladding({shape:"",owner:1})).toBe(true);
});

test("roof equipment clears the landing vestibule on narrow roofs",()=>{
  const sector=buildSector("vertical-review",0,0,true),id="0:0:4:deck:5:1:1:-1";
  const entry=sector.deckEntrances.flat().find(entry=>entry.id===id)!;
  const boxes=sector.bands[entry.band].filter(box=>box.owner===entry.owner);
  const body=boxes.find(box=>box.material===MAT.tower && box.h>=120)!;
  const door=boxes.find(box=>box.shape==="bulkheadDoor")!;
  const roof=towerRoof(body,boxes),scale=Math.min(1,roof.w/34,roof.d/14);
  expect(Math.abs(door.x-roof.x)-14.7*scale).toBeGreaterThan(1.2);
});
