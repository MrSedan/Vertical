import { MAT } from "../world/world.ts";
import type { WorldBox } from "../world/world-types.ts";

function bridgeFloorBoxes(box: WorldBox){
  const glassWidth=box.w*.42,glassLength=16;
  const cosine=Math.cos(box.angle),sine=Math.sin(box.angle);
  const {bridgeFloor,...floor}=box;
  function part(x: number,z: number,w: number,d: number){
    return {...floor,x:box.x+x*cosine+z*sine,z:box.z+z*cosine-x*sine,w,d,shape:""};
  }
  const deck=[
    part(-(box.w+glassWidth)/4,0,(box.w-glassWidth)/2,box.d),
    part((box.w+glassWidth)/4,0,(box.w-glassWidth)/2,box.d),
    part(0,-(box.d+glassLength)/4,glassWidth,(box.d-glassLength)/2),
    part(0,(box.d+glassLength)/4,glassWidth,(box.d-glassLength)/2),
  ];
  if(bridgeFloor==="surface"){
    deck.push({...part(0,0,glassWidth,glassLength),material:MAT.glazing,color:0x78a9c5});
  }
  return deck;
}

export { bridgeFloorBoxes };
