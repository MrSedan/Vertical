import { expect, test } from "bun:test";
import { districtRoomHeight, furnishCityRoom } from "./city-interiors.ts";
import { buildSector, MAT, randomFor } from "../world/world.ts";
import { TOP } from "../world/world-constants.ts";
import { blocksInterior, buildInteriorGalleries, interiorFloor, interiorWorkerPhase, interiorWorkers, windowBayBlocked } from "./interior-layout.ts";
import type { RoomObstacle } from "./interior-layout.ts";

test("the market ramps reach the gallery on foot", () => {
  const obstacles: RoomObstacle[]=[];
  const surfaces=buildInteriorGalleries((x,y,z,w,h,d,_color,_material,solid)=>{
    if(solid) obstacles.push({x,y,z,w,h,d});
  },38,42,13.4,0,0);
  expect(surfaces).toHaveLength(4);
  const [gallery,ramp]=surfaces;
  let floor=0;
  for(let z=ramp.z+ramp.d/2;z>gallery.z;z-=.3){
    floor=interiorFloor(surfaces,ramp.x,z,floor+.43);
    expect(blocksInterior(obstacles,ramp.x,floor,z,.24)).toBe(false);
  }
  expect(floor).toBeCloseTo(gallery.y);
  expect(interiorFloor(surfaces,0,0,10)).toBe(0);
});

test("the market hall keeps its aisle, gallery ramps and lift approach clear", () => {
  const seed="vertical-regression";
  const building=buildSector(seed,0,0,true).deckEntrances.flat().find(b=>b.id==="0:0:market:hall")!;
  const w=building.w*.84,d=building.d*.84,h=districtRoomHeight("market",0);
  const obstacles: RoomObstacle[]=[],furniture: RoomObstacle[]=[];
  const shapes=new Set<string>();
  const galleries=buildInteriorGalleries((x,y,z,w,h,d,_color,_material,solid)=>{
    if(solid) obstacles.push({x,y,z,w,h,d});
  },w/2,d/2,h,0,0);
  furnishCityRoom((x,y,z,w,h,d,_color,_material,solid,shape,angle)=>{
    if(solid) furniture.push({x,y,z,w,h,d,angle});
    if(shape) shapes.add(shape);
  },w,d,h,building,0,0,0,0,randomFor(seed,building.cx,building.cz,"market-test"));
  expect(shapes.has("marketBench") && shapes.has("marketCargo") && shapes.has("marketCabinet")).toBe(true);
  for(let z=1-d/2;z<d/2-1;z+=.4){
    for(const x of [-2.56,0,2.56]) expect(blocksInterior(furniture,x,0,z,.24)).toBe(false);
  }
  for(const ramp of galleries.filter(surface=>surface.rise)){
    const start=ramp.z+ramp.d/2,end=ramp.z-ramp.d/2;
    for(let z=start+1.25;z>=end;z-=.25){
      expect(blocksInterior(furniture,ramp.x,interiorFloor(galleries,ramp.x,z,h),z,.24)).toBe(false);
    }
  }
  for(let x=0;x<=5.4;x+=.3) expect(blocksInterior(furniture,x,0,d/2-3,.24)).toBe(false);
  expect(blocksInterior([...obstacles,...furniture],5.4,0,d/2-4,.24)).toBe(false);
});

test("repair bays and civic reception leave a continuous route from the door",()=>{
  const seed="vertical-regression",sector=buildSector(seed,0,0,true);
  const civic=sector.entrances[TOP].find(entry=>entry.program==="civic")!;
  const repairs=sector.deckEntrances.flat().filter(entry=>entry.program==="repair");
  for(const building of [civic,...repairs]){
    const program=building.program!,floor=building.entryFloor??0,size=building.large?.84:.9;
    const w=building.w*size,d=building.d*size,h=districtRoomHeight(program,floor);
    const obstacles: RoomObstacle[]=[],shapes=new Set<string>();
    furnishCityRoom((x,y,z,w,h,d,_color,_material,solid,shape,angle)=>{
      if(solid) obstacles.push({x,y,z,w,h,d,angle});
      if(shape) shapes.add(shape);
    },w,d,h,building,floor,0,0,MAT.light,randomFor(seed,building.cx,building.cz,building.id));
    const expected=program==="civic"?["civicTerminal","marketBench"]:["repairStand","marketCabinet","marketCargo"];
    for(const shape of expected) expect(shapes.has(shape)).toBe(true);
    for(let z=1-d/2;z<d/2-1;z+=.5){
      for(const x of [-3.75,0,3.75]) expect(blocksInterior(obstacles,x,0,z,.24)).toBe(false);
    }
    for(let x=0;x<=5.4;x+=.3) expect(blocksInterior(obstacles,x,0,d/2-4,.24)).toBe(false);
  }
});

test("workers stand clear of their counters and change pose", () => {
  const booths=[{x:0,y:.6,z:0,w:4,h:1.2,d:3},{x:7,y:.5,z:-5,w:3,h:1,d:2}];
  const workers=interiorWorkers(booths,15,20,()=>.42);
  expect(workers).toHaveLength(2);
  for(const worker of workers){
    expect(blocksInterior(booths,worker.x,worker.y,worker.z,.33)).toBe(false);
    const phases=new Set(Array.from({length:30},(_,i)=>interiorWorkerPhase(worker,i*150)));
    expect(phases.size).toBeGreaterThan(2);
  }
});


test("window bays detect exterior walls across the opening and keep a clear view",()=>{
  const facade=(along: number,outward: number)=>along>=5 && along<=7 && outward>=.9 && outward<=1.7;
  expect(windowBayBlocked(0,6.7,facade)).toBe(true);
  expect(windowBayBlocked(7.5,14.2,facade)).toBe(false);
  expect(windowBayBlocked(0,6.7,(_along,outward)=>outward>=4)).toBe(false);
});
