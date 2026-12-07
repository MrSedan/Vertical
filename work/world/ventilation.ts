import { MAT } from "./world.ts";
import type { AddBox } from "./world-types.ts";

function addExhaust(add: AddBox,x: number,y: number,z: number,diameter: number,depth: number,angle=0){
  add(x,y,z,diameter,diameter,depth,0xb6bbb4,MAT.steel,false,false,angle,"exhaustHousing");
  // Forma's rotor origin lies slightly forward of the normalized housing center.
  const forward=depth*.0335,size=diameter*.76;
  add(x+Math.sin(angle)*forward,y,z+Math.cos(angle)*forward,size,size,depth*.62,0xd7d8cb,
    MAT.steel,false,false,angle,"exhaustRotor");
}

export { addExhaust };
