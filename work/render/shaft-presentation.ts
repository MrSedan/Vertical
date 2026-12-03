import { Group } from "three/webgpu";
import { buildLiftCabin } from "../game/interior-layout.ts";
import type { AddRoomBox } from "../game/interiors.ts";
import { LEVELS, RIDGE_Y, SHAFT_RADIUS, TOP } from "../world/world-constants.ts";
import { CITY_FLOOR, SURFACE_DECK, nearestShaft } from "../world/world.ts";
import type { Position, WorldBox } from "../world/world-types.ts";
import { drawBands, origin, scene } from "./render.ts";
import { buildShaftVisuals } from "./shaft-visuals.ts";

let shaftVisual: ReturnType<typeof buildShaftVisuals> | undefined;
let cabin: Group | undefined;
const decks=LEVELS.map((level,band)=>level.y+(band===TOP?SURFACE_DECK:.14));

function updateShaftPresentation(seed: string,player: Position,now: number,journeyPosition: Position | null){
  const shaft=nearestShaft(seed,player);
  if(shaft.distance<560 && player.y<RIDGE_Y+850){
    if(!shaftVisual){
      shaftVisual=buildShaftVisuals(SHAFT_RADIUS,CITY_FLOOR,RIDGE_Y,decks);
      scene.add(shaftVisual.group);
    }
    const group=shaftVisual.group;
    group.visible=true;
    group.position.set(shaft.x-origin.x,-origin.y,shaft.z-origin.z);
    shaftVisual.update(now,journeyPosition!==null,player.y);
  }else if(shaftVisual) shaftVisual.group.visible=false;

  if(journeyPosition){
    if(!cabin){
      const parts:WorldBox[]=[];
      const add: AddRoomBox=(x,y,z,w,h,d,color,material,_solid=false,shape="",angle=0)=>{
        parts.push({x,y,z,w,h,d,color,material,shape,angle,roll:0,storey:0});
      };
      buildLiftCabin(add,{x:0,z:0},4.75,0x405668,0x50e5ff);
      cabin=new Group();
      drawBands({mesh:cabin,bands:[parts,[]]},0);
      scene.add(cabin);
    }
    const {x,y,z}=journeyPosition;
    cabin.visible=true;
    cabin.position.set(x-origin.x,y-origin.y-.72,z-origin.z);
  }else if(cabin) cabin.visible=false;
}

export { updateShaftPresentation };
