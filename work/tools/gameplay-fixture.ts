import { createHash } from "node:crypto";
import type { WorldBox } from "../world/world-types.ts";

export function collisionEnvelope(box: WorldBox){
  const {x,y,z,w,h,d,angle,roll,shape,footprint,deck,storey,owner}=box;
  return {x,y,z,w,h,d,angle,roll,shape,footprint,deck,storey,owner};
}

// Remove platform-dependent rounding noise from trigonometric coordinates.
export function gameplayFingerprint(value: unknown){
  const data=JSON.stringify(value,(_key,entry: unknown)=>
    typeof entry==="number"?Math.round(entry*1e7)/1e7:entry);
  return createHash("sha256").update(data).digest("hex");
}
