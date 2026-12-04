import type { WorldBox } from "../world/world-types.ts";
import { SIZE } from "../world/world-constants.ts";
import { hash } from "../world/world.ts";

function moveRenderBoxes(boxes: readonly WorldBox[],x: number,z: number){
  return boxes.map(box=>({...box,x:box.x+x,z:box.z+z}));
}

function surfaceVariation({x,y,z,material}: WorldBox,originX: number,originZ: number){
  return hash([Math.round((x+originX)/5),Math.round(y/12),Math.round((z+originZ)/5),material].join("/"))%251;
}

function sectorsAhead(x: number,z: number,cx: number,cz: number){
  const dx=x-cx*SIZE,dz=z-cz*SIZE;
  if(Math.max(Math.abs(dx),Math.abs(dz))<SIZE/2-110) return [];
  return [0,-1,1].map(offset=>Math.abs(dx)>=Math.abs(dz)
    ?{x:cx+2*Math.sign(dx),z:cz+offset}
    :{x:cx+offset,z:cz+2*Math.sign(dz)});
}

export { moveRenderBoxes,sectorsAhead,surfaceVariation };
