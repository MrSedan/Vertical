import { MAT, clamp } from "../world/world.ts";
import type { Position, WorldBox } from "../world/world-types.ts";
import type { AddRoomBox } from "./interiors.ts";
import { residentProfiles } from "./residents.ts";

type RoomObstacle = Pick<WorldBox,"x"|"y"|"z"|"w"|"h"|"d">;
type RoomPlatform = Pick<WorldBox,"x"|"z"|"w"|"d"> & { y: number; rise: number };
type RoomWorker = Position & { yaw: number; kind: number; offset: number };

function interiorFloor(platforms: RoomPlatform[],x: number,z: number,reach: number){
  let floor=0;
  for(const p of platforms){
    if(Math.abs(x-p.x)>p.w/2 || Math.abs(z-p.z)>p.d/2) continue;
    const y=p.y+p.rise*(.5-(z-p.z)/p.d);
    if(y<=reach && y>floor) floor=y;
  }
  return floor;
}

function blocksInterior(obstacles: RoomObstacle[],x: number,y: number,z: number,padding: number){
  return obstacles.some(o=>y+.12<o.y+o.h/2 && y+1.77>o.y-o.h/2 &&
    Math.abs(x-o.x)<o.w/2+padding && Math.abs(z-o.z)<o.d/2+padding);
}

function buildInteriorGalleries(add: AddRoomBox,width: number,depth: number,height: number,tint: number,light: number){
  const platforms: RoomPlatform[]=[];
  if(height<10 || width<20 || depth<23) return platforms;
  const level=Math.min(4.5,height*.33);
  const widthOfWalk=clamp(width*.18,4,8);
  const back=-depth+2.6,front=-depth*.14;
  const length=front-back,ramp=level*3.1;
  for(const s of [-1,1]){
    const x=s*(width-widthOfWalk*.77-2.4);
    platforms.push({x,y:level,z:(front+back)/2,w:widthOfWalk,d:length,rise:0});
    add(x,level-.44,(front+back)/2,widthOfWalk,.88,length,tint,MAT.deck,true,"bridgeKeel");
    add(x,level+.54,back+.19,widthOfWalk,1.08,.38,tint,MAT.steel,true);
    for(const side of [-1,1]){
      const edge=x+side*(widthOfWalk/2-.17);
      add(edge,level+.56,(front+back)/2,.23,1.12,length,tint,MAT.steel,true);
      add(edge,level+1.14,(front+back)/2,.26,.09,length-.2,light,MAT.light);
      for(let step=0;step<5;step++){
        const span=ramp/5,y=level*(1-(step+.5)/5);
        add(edge,y+.59,front+(step+.5)*span,.25,.76,span+.04,tint,MAT.steel,true);
      }
    }
    const rampZ=front+ramp/2,rampHeight=level/.8;
    platforms.push({x,y:0,z:rampZ,w:widthOfWalk,d:ramp,rise:level});
    add(x,level-rampHeight/2,rampZ,widthOfWalk,rampHeight,ramp,tint,MAT.deck,false,"grade",Math.PI);
    for(const at of [.16,.46,.78]){
      const z=back+length*at;
      const columnX=x+s*widthOfWalk*.34;
      add(columnX,(level-.55)/2,z,1.08,level-.55,1.24,tint,MAT.steel,true,"facadePier");
      add(columnX,(height+level+1.10)/2,z,.46,height-level-1.10,.57,tint,MAT.steel,false,"oct");
    }
  }
  return platforms;
}

function interiorWorkers(obstacles: RoomObstacle[],width: number,depth: number,seed: () => number){
  const workers: RoomWorker[]=[];
  const max=Math.min(14,Math.max(3,Math.floor(width*depth/125)));
  const candidates=obstacles.filter(o=>o.h>=.78 && o.h<=3 && o.w>1 && o.d>1 && o.y-o.h/2<.15)
    .map(box=>({box,order:seed()})).sort((a,b)=>a.order-b.order);
  for(const {box} of candidates){
    if(workers.length===max) break;
    for(const side of seed()<.5?[-1,1]:[1,-1]){
      const x=box.x,z=box.z+side*(box.d/2+.63);
      if(Math.abs(x)>width-1.1 || z< -depth+.8 || z>depth-8 || blocksInterior(obstacles,x,0,z,.33) ||
          workers.some(a=>Math.hypot(x-a.x,z-a.z)<3.1)) continue;
      workers.push({x,z,y:.02,yaw:side<0?0:Math.PI,kind:Math.floor(seed()*residentProfiles.length),offset:seed()*8});
      break;
    }
  }
  return workers;
}

function interiorWorkerPhase(worker: RoomWorker,now: number){
  const time=now*.001+worker.offset;
  return time%5<3.8?Math.floor(time*5)%8:0;
}

export { blocksInterior, buildInteriorGalleries, interiorFloor, interiorWorkerPhase, interiorWorkers };
export type { RoomObstacle, RoomPlatform, RoomWorker };
