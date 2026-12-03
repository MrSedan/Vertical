import type { Vector3Like } from "three/webgpu";

type AssetBounds={min:Vector3Like;max:Vector3Like};
type AssetLod=0|1|2;
const lodNear=250,lodFar=900;

function lodForBounds(position: Vector3Like,bounds: AssetBounds): AssetLod{
  const {min,max}=bounds;
  const x=Math.max(min.x-position.x,0,position.x-max.x);
  const y=Math.max(min.y-position.y,0,position.y-max.y);
  const z=Math.max(min.z-position.z,0,position.z-max.z);
  const squared=x*x+y*y+z*z;
  return squared<lodNear*lodNear?0:squared<=lodFar*lodFar?1:2;
}

export { lodForBounds, lodFar, lodNear };
export type { AssetBounds, AssetLod };
