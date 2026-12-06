import { MAT, clamp, smoothstep } from "../world/world.ts";
import type { Position, WorldBox } from "../world/world-types.ts";
import type { AddRoomBox } from "./interiors.ts";
import { residentProfiles } from "./residents.ts";

type RoomObstacle = Pick<WorldBox,"x"|"y"|"z"|"w"|"h"|"d"> & { angle?: number };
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

function blocksInterior(obstacles: Iterable<RoomObstacle>,x: number,y: number,z: number,padding: number){
  for(const o of obstacles){
    if(y+.12>=o.y+o.h/2 || y+1.77<=o.y-o.h/2) continue;
    const dx=x-o.x,dz=z-o.z;
    const c=o.angle?Math.cos(o.angle):1,s=o.angle?Math.sin(o.angle):0;
    if(Math.abs(dx*c-dz*s)<o.w/2+padding && Math.abs(dx*s+dz*c)<o.d/2+padding) return true;
  }
  return false;
}

function windowBayBlocked(from: number,to: number,blocked: (along: number,outward: number)=>boolean){
  for(const fraction of [.14,.5,.86]){
    const along=from+(to-from)*fraction;
    for(const outward of [-.7,.3,1.3,2.3]){
      if(blocked(along,outward)) return true;
    }
  }
  return false;
}

function buildSurfaceRooms(add: AddRoomBox,width: number,depth: number,height: number,
  wall: number,metal: number,light: number,floor: number){
  const hall=Math.min(4.5,width*.32),back=-depth+.8,front=depth-10;
  const count=Math.max(1,Math.floor((front-back)/10)),length=(front-back)/count;
  add(0,.026,(front+back)/2,hall*1.65,.042,front-back,metal,MAT.grating);
  for(const s of [-1,1]){
    add(s*(hall-.42),.037,(front+back)/2,.15,.046,front-back,light,MAT.light);
    for(let i=0;i<count;i++){
      const z=back+(i+.5)*length,opening=Math.min(3.2,length*.46);
      const divider=(length-opening)/2;
      const roomWidth=width-hall;
      for(const end of [-1,1]){
        add(s*hall,height/2,z+end*(opening+divider)/2,.34,height,divider+.02,wall,MAT.panel,true);
        add(s*(hall+roomWidth/2),height/2,z+end*length/2,roomWidth,height,.34,wall,MAT.panel,true);
        add(s*hall,1.58,z+end*opening/2,.45,3.16,.22,metal,MAT.steel);
      }
      add(s*hall,(3.18+height)/2,z,.36,height-3.18,opening+.06,wall,MAT.panel);
      add(s*hall,3.14,z,.46,.12,opening+.12,light,MAT.light);
      add(s*(hall+roomWidth*.67),.53,z-length*.23,Math.min(3.8,roomWidth*.53),1.06,Math.min(2.4,length*.24),
        [0x6d8791,0x927c62,0x627b75][(i+floor)%3],MAT.steel,true,["propBench","propPanel","propCargo"][(i+floor)%3]);
      add(s*(hall+roomWidth*.61),height-.39,z,.34,.19,length*.48,light,MAT.light);
    }
  }
}

const liftThreshold={width:2.96,height:.18,depth:.52,z:1.79,doorDepth:.244};

function recessLiftFloor(box: WorldBox,lift: Pick<Position,"x"|"z">): WorldBox{
  if(box.material!==MAT.deck || box.shape || Math.abs(box.y+box.h/2)>.045 || Math.abs(Math.sin(box.angle*2))>1e-6) return box;
  const sideways=Math.abs(Math.sin(box.angle))>.5;
  const halfWidth=(sideways?box.d:box.w)/2,halfDepth=(sideways?box.w:box.d)/2;
  const left=box.x-halfWidth,right=box.x+halfWidth,back=box.z-halfDepth,front=box.z+halfDepth;
  const x0=Math.max(left,lift.x-liftThreshold.width/2),x1=Math.min(right,lift.x+liftThreshold.width/2);
  const z=lift.z+liftThreshold.z;
  const z0=Math.max(back,z-liftThreshold.depth/2),z1=Math.min(front,z+liftThreshold.depth/2);
  if(x0>=x1 || z0>=z1) return box;
  const c=Math.cos(box.angle),s=Math.sin(box.angle);
  const local=(x: number,z: number)=>{
    const dx=x-box.x,dz=z-box.z;
    return [clamp((dx*c-dz*s)/box.w,-.5,.5),clamp((dx*s+dz*c)/box.d,-.5,.5)];
  };
  const [a,b]=local(x0,z0),[d,e]=local(x1,z1);
  return {...box,floorOpening:{left:Math.min(a,d),right:Math.max(a,d),back:Math.min(b,e),front:Math.max(b,e)}};
}

function buildLiftCabin(add: AddRoomBox,lift: Pick<Position,"x"|"z">,height: number,metal: number,light: number,withDoor=false){
  const {x,z}=lift,h=Math.min(3.6,height-.2);
  const shell=0x4d6370,lining=0x9cadb1;
  const cabinBack=-1.64,cabinFront=withDoor?liftThreshold.z-liftThreshold.depth/2:1.64;
  add(x,-.025,z+(cabinBack+cabinFront)/2,3.76,.08,cabinFront-cabinBack,metal,MAT.grating);
  add(x,h-.16,z,3.76,.32,3.28,shell,MAT.panel);
  add(x,(h+height)/2,z,3.35,height-h,2.87,shell,MAT.panel);
  if(height-h>1) for(const side of [-1,1]){
    add(x+side*1.38,(h+height)/2,z+1.47,.20,height-h,.14,lining,MAT.steel);
  }
  add(x,h-.345,z,2.52,.07,1.76,0xd3eae9,MAT.light);
  add(x,h/2,z-1.54,3.75,h,.27,shell,MAT.panel,true);
  add(x,h*.55,z-1.38,1.77,h*.68,.09,0x59798b,MAT.panel);
  add(x,1.02,z-1.36,3.08,.17,.14,lining,MAT.steel);
  add(x,2.52,z-1.31,1.05,.10,.08,light,MAT.light);
  for(const side of [-1,1]){
    add(x+side*1.77,h/2,z,.32,h,3.28,shell,MAT.steel,true);
    add(x+side*1.58,1.72,z,.075,2.68,2.18,lining,MAT.panel);
    add(x+side*1.5,1.02,z,.14,.12,2.07,metal,MAT.steel);
    add(x+side*1.58,h/2,z+1.57,.31,h,.37,metal,MAT.steel);
    add(x+side*1.41,1.82,z+1.78,.09,2.6,.105,light,MAT.light);
  }
  add(x,h-.31,z+1.68,3.73,.61,.41,metal,MAT.steel);
  add(x,h-.29,z+1.90,1.8,.40,.08,0xffffff,MAT.sign+13);
  add(x+1.58,1.25,z+1.79,.52,.67,.20,metal,MAT.panel);
  add(x+1.58,1.36,z+1.91,.37,.31,.06,light,MAT.light);
  if(withDoor){
    const {width,height,depth}=liftThreshold;
    add(x,.01,z+1.44,2.72,.012,.12,light,MAT.light);
    add(x,-height/2,z+liftThreshold.z,width,height,depth,0xffffff,MAT.steel,false,"liftThreshold");
  }else add(x,.028,z+1.57,2.72,.046,.33,light,MAT.light);
}

function liftDoorOffset(progress: number){
  return 1-smoothstep(0,.23,Math.min(progress,1-progress));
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

export { blocksInterior, buildInteriorGalleries, buildLiftCabin, buildSurfaceRooms, interiorFloor, interiorWorkerPhase, interiorWorkers, liftDoorOffset, liftThreshold, recessLiftFloor, windowBayBlocked };
export type { RoomObstacle, RoomPlatform, RoomWorker };
