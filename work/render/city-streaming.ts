import type { WorldBox } from "../world/world-types.ts";

function moveRenderBoxes(boxes: readonly WorldBox[],x: number,z: number){
  return boxes.map(box=>({...box,x:box.x+x,z:box.z+z}));
}

export { moveRenderBoxes };
