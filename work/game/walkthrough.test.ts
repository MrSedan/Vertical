import { expect,test } from "bun:test";
import { gameplayFingerprint } from "../tools/gameplay-fixture.ts";
import { blocksInterior, buildInteriorGalleries, buildLiftCabin, buildSurfaceRooms, liftDoorOffset, liftThreshold, recessLiftFloor, type RoomObstacle } from "./interior-layout.ts";
import { buildStationDeck, stationDecks, stationWalkable } from "./station-decks.ts";
import type { AddRoomBox } from "./interiors.ts";
import { MAT } from "../world/world.ts";
import type { WorldBox } from "../world/world-types.ts";

function recordObstacles(){
  const obstacles: RoomObstacle[]=[];
  const add: AddRoomBox=(x,y,z,w,h,d,_color,_material,solid=false,_shape,angle=0)=>{
    if(solid) obstacles.push({x,y,z,w,h,d,angle});
  };
  return {add,obstacles};
}

function expectPassage(obstacles: RoomObstacle[],a: {x:number;z:number},b: {x:number;z:number}){
  const count=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.5);
  for(let i=0;i<=count;i++){
    const t=i/Math.max(1,count),x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
    expect(blocksInterior(obstacles,x,0,z,.24)).toBe(false);
  }
}

test("every ring deck has a continuous promenade and all room openings are on it",()=>{
  for(const [floor] of stationDecks[0].entries()){
    const {add,obstacles}=recordObstacles();
    const deck=buildStationDeck(0,floor,add);
    for(let i=0;i<256;i++){
      const angle=Math.PI*2*i/256;
      const chord=439*Math.cos(Math.PI/16)/Math.cos(angle%(Math.PI/8)-Math.PI/16);
      const x=Math.sin(angle)*chord,z=-130+Math.cos(angle)*chord;
      expect(stationWalkable(deck,x,z)).toBe(true);
      expect(blocksInterior(obstacles,x,0,z,.24)).toBe(false);
    }
    expect(deck.rooms.length).toBe(16);
    for(const room of deck.rooms){
      expect(stationWalkable(deck,room.x,room.z)).toBe(true);
      expect(stationWalkable(deck,room.door.x,room.door.z)).toBe(true);
      expectPassage(obstacles,room.door,room);
    }
    expect(stationWalkable(deck,300,-70)).toBe(true);
    expect(stationWalkable(deck,220,90)).toBe(false);
  }
});

test("surface rooms open onto the hall and the lift can be entered from its front",()=>{
  const {add,obstacles}=recordObstacles();
  buildSurfaceRooms(add,19,24,5.25,0,0,0,4);
  for(const z of [-17,-4.6,7.8]){
    for(const side of [-1,1]) expectPassage(obstacles,{x:0,z},{x:side*13,z});
  }
  const lift={x:5.4,z:18};
  const threshold: {top?: number}={};
  buildLiftCabin((x,y,z,w,h,d,color,material,solid,shape,angle)=>{
    add(x,y,z,w,h,d,color,material,solid,shape,angle);
    if(shape==="liftThreshold") threshold.top=y+h/2;
  },lift,5.25,0,0,true);
  expect(threshold.top).toBe(0);
  expectPassage(obstacles,{x:lift.x,z:lift.z+3},{x:lift.x,z:lift.z});
  expect(blocksInterior(obstacles,lift.x+1.77,0,lift.z,.24)).toBe(true);
  expect(liftDoorOffset(0)).toBe(1);
  expect(liftDoorOffset(.115)).toBeCloseTo(.5);
  expect(liftDoorOffset(.5)).toBe(0);
  expect(liftDoorOffset(.885)).toBeCloseTo(.5);
  expect(liftDoorOffset(1)).toBe(1);
});

test("each station deck has reachable rooms and an open lift approach",()=>{
  for(const type of [0,1,2] as const) for(const [floor] of stationDecks[type].entries()){
    const deck=buildStationDeck(type,floor,()=>{});
    expect(deck.rooms.length).toBeGreaterThan(5);
    expect(stationWalkable(deck,deck.lift.x,deck.lift.z)).toBe(true);
    for(const room of deck.rooms) expect(stationWalkable(deck,room.door.x,room.door.z)).toBe(true);
  }
});

test("the sill opening cuts only the floor under the lift threshold",()=>{
  const floorAt=(boxes: WorldBox[],x: number,z: number)=>boxes.some(box=>{
    const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
    const u=(dx*c-dz*s)/box.w,v=(dx*s+dz*c)/box.d;
    const opening=box.floorOpening;
    return Math.abs(u)<.5 && Math.abs(v)<.5 &&
      !(opening && u>opening.left && u<opening.right && v>opening.back && v<opening.front);
  });
  for(const type of [0,1,2] as const){
    const boxes: WorldBox[]=[];
    const {lift}=buildStationDeck(type,0,(x,y,z,w,h,d,color,material,_solid,shape="",angle=0)=>{
      if(material===MAT.deck) boxes.push({x,y,z,w,h,d,color,material,shape,angle,roll:0,storey:0});
    });
    const recessed=boxes.map(box=>recessLiftFloor(box,lift));
    expect(recessed).toHaveLength(boxes.length);
    for(const [index,box] of recessed.entries()){
      const {floorOpening,...original}=box;
      expect(original).toEqual(boxes[index]);
    }
    const z=lift.z+liftThreshold.z;
    for(const dx of [-1.4,0,1.4]) for(const dz of [-.24,0,.24]){
      expect(floorAt(boxes,lift.x+dx,z+dz)).toBe(true);
      expect(floorAt(recessed,lift.x+dx,z+dz)).toBe(false);
    }
    expect(floorAt(recessed,lift.x,z-.30)).toBe(true);
    expect(floorAt(recessed,lift.x,z+.30)).toBe(true);
  }
});

test("station passage walls cover the edges of connecting corridors",()=>{
  const joins=[
    {type:0,x:8.85,z:-83},
    {type:0,x:46,z:-111.4},
    {type:1,x:138,z:-112},
    {type:2,x:108.9,z:-507.5},
  ] as const;
  for(const {type,x,z} of joins){
    const {add,obstacles}=recordObstacles();
    buildStationDeck(type,0,add);
    expect(blocksInterior(obstacles,x,0,z,.02)).toBe(true);
  }
});

test("keeps all station deck floors, obstacles, room entrances and lift points",()=>{
  const geometry=([0,1,2] as const).map(type=>stationDecks[type].map((_,floor)=>{
    const {add,obstacles}=recordObstacles();
    return {deck:buildStationDeck(type,floor,add),obstacles};
  }));
  expect(gameplayFingerprint(geometry)).toBe("a1c78e2bce37c31fd3180fedb908be1c1ed2fc3188fba69bdd43d7bbdc2a1eda");
});

test("keeps the surface room and lift clearance",()=>{
  const room=recordObstacles(),cabin=recordObstacles();
  buildSurfaceRooms(room.add,19,24,5.25,0,0,0,4);
  buildLiftCabin(cabin.add,{x:5.4,z:18},5.25,0,0);
  expect(gameplayFingerprint({room:room.obstacles,cabin:cabin.obstacles})).toBe("2fb76fb0dc5a69102860a486726a8213c8789d86f68388963cdc724293aad5ab");
});

test("keeps the interior gallery and ramp floors",()=>{
  const platforms=buildInteriorGalleries(()=>{},24,28,12,0,0);
  expect(gameplayFingerprint(platforms)).toBe("870e8e317bf5e6de1ace90ccb1746b01cd6ef3d91caf3e2cb1fd718ecd7d5ba2");
});
