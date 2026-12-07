import type { Position } from "../world/world-types.ts";

type CollisionCheck = (x: number,z: number,y: number) => boolean;
type DockWaypoint = Position & { approach?: boolean };

function segmentClear(a: Position,b: Position,hit: CollisionCheck){
  const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/2.4));
  for(let i=0;i<=count;i++){
    const t=i/count;
    if(hit(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,a.y+(b.y-a.y)*t)) return false;
  }
  return true;
}

function guideToDock(ship: Position,land: Position,hit: CollisionCheck): DockWaypoint | null {
  if(segmentClear(ship,land,hit)) return land;
  for(const height of [Math.max(14,ship.y-land.y),38,76,126,185]){
    const approach={...land,y:land.y+height};
    if(!segmentClear(approach,land,hit)) continue;
    if(segmentClear(ship,approach,hit)) return {...approach,approach:true};

    const turn={...ship,y:approach.y};
    if(Math.abs(turn.y-ship.y)>4 && segmentClear(ship,turn,hit) && segmentClear(turn,approach,hit)){
      return {...turn,approach:true};
    }
    for(const [x,z] of [[0,58],[0,-58],[58,0],[-58,0]]){
      const entry={x:approach.x+x,y:approach.y,z:approach.z+z};
      if(segmentClear(ship,entry,hit) && segmentClear(entry,approach,hit)) return {...entry,approach:true};
    }
  }
  return null;
}

export { guideToDock, segmentClear };
export type { CollisionCheck, DockWaypoint };
