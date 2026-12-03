import { districtSpan } from "./city-districts.ts";
import { RIDGE_Y, SIZE } from "./world-constants.ts";
import { MAT } from "./world.ts";
import type { AddBox, HorizontalPoint } from "./world-types.ts";

function shuttlePier(id: string,x: number,y: number,z: number,yaw: number,w: number,d: number){
  return {id,x,y,z,yaw,w,d,board:{x:x-14,y,z:z+3,yaw:-Math.PI/2}};
}

function orbitShuttleWaypoint(p: HorizontalPoint,board: HorizontalPoint,shipyard: boolean): HorizontalPoint{
  if(shipyard && p.z<110 && Math.abs(p.x)>10){
    return p.z<87?{x:p.x<0?-100:100,z:93}:{x:0,z:93};
  }
  if(p.z<258) return {x:0,z:263};
  if(p.x<54 && (p.x<45 || Math.abs(p.z-406)>5)) return {x:48,z:406};
  if(p.x<82) return {x:85,z:406};
  return board;
}

function orbitGalleryWaypoint(p: HorizontalPoint,door: HorizontalPoint): HorizontalPoint{
  const x=door.x<0?-100:100;
  if(p.z>=87 && Math.abs(p.x)<92) return {x,z:93};
  if(Math.abs(p.z-door.z)>6) return {x,z:door.z};
  return door;
}

function surfaceShuttlePier(cx: number,cz: number,dock: HorizontalPoint){
  const pier=shuttlePier("port:"+cx+":"+cz,cx*SIZE+dock.x+18,RIDGE_Y+.14,cz*SIZE+dock.z+106,0,41,54);
  return {...pier,cx,cz,board:{...pier.board,x:pier.x+14,yaw:Math.PI/2}};
}

function buildSpaceport(add: AddBox,dock: HorizontalPoint,detailed: boolean){
  const {x,z}=dock;
  add(x-18,2.1,z-18,4,4.2,3.25,0x405a70,MAT.steel,false,false,0,"propPanel");
  add(x-18,3.40,z-16.22,2.5,1.05,.14,0x91e5ff,MAT.light);
  add(x-18,5.7,z-17.5,14.7,3.2,.48,0xffffff,MAT.sign+15);
  for(const sx of [-1,1]) add(x-18+sx*7.4,3.2,z-17.5,.51,6.1,.50,0x586e81,MAT.steel);
  add(x-18,.183,z-16,16,.077,12,0x476b80,MAT.grating);
  const pier=surfaceShuttlePier(0,0,dock),px=pier.x,pz=pier.z;
  const floor=0x5e7481,mark=0x94def4;
  add(px,-2.36,pz,pier.w,5,pier.d,floor,MAT.deck,true,true,0,"",0,true);
  add(px,-5.52,pz,38,2.98,44,0x546777,MAT.steel,true,false,0,"flare");
  const start={x:x+3,y:.14,z:z+24},bend={x:x+3,y:.14,z:z+73},end={x:px,y:.14,z:z+94};
  districtSpan(add,start,bend,10.2,floor,0x718690,mark,detailed,false);
  districtSpan(add,bend,end,10.2,floor,0x718690,mark,detailed,false);
  add(px+14,.199,pz+3,12.4,.09,18.3,0xa4a4a0,MAT.grating);
  add(px+16,1.34,pz+15,1.5,2.4,1.6,0x526372,MAT.steel,true,false,0,"propPanel");
  add(px+16,2.55,pz+15.54,1.18,.27,.15,mark,MAT.light);
  for(const s of [-1,1]){
    add(px+s*9.5,.191,pz,.42,.09,43,mark,MAT.light);
    add(px,.191,pz+s*21.5,19,.09,.43,mark,MAT.light);
    for(const k of [-1,1]){
      add(px+s*18.8,.74,pz+k*24,.52,1.2,.52,floor,MAT.steel,true);
      add(px+s*18.8,1.4,pz+k*24,.56,.22,.56,mark,MAT.light);
    }
  }
  if(detailed){
    add(px+17,5.7,pz-21,.53,3.45,17.4,0xffffff,MAT.sign+15,false,false,Math.PI/2);
    add(px+17,2.38,pz-21,.47,4.7,1.02,floor,MAT.steel);
  }
}

export { shuttlePier, orbitShuttleWaypoint, orbitGalleryWaypoint, surfaceShuttlePier, buildSpaceport };
