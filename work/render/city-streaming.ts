import type { WorldBox } from "../world/world-types.ts";
import { hash } from "../world/world.ts";

function moveRenderBoxes(boxes: readonly WorldBox[],x: number,z: number){
  return boxes.map(box=>({...box,x:box.x+x,z:box.z+z}));
}

function surfaceVariation({x,y,z,material}: WorldBox,originX: number,originZ: number){
  return hash([Math.round((x+originX)/5),Math.round(y/12),Math.round((z+originZ)/5),material].join("/"))%251;
}

export { moveRenderBoxes,surfaceVariation };
