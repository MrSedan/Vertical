import { expect, test } from "bun:test";
import { blocksInterior, buildInteriorGalleries, interiorFloor, interiorWorkerPhase, interiorWorkers } from "./interior-layout.ts";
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
