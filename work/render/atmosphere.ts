import { Color, MathUtils, Vector3 } from "three/webgpu";
import { canyonAt } from "../world/structure.ts";
import { LEVELS, RIDGE_Y, TOP } from "../world/world-constants.ts";
import { CITY_FLOOR, SURFACE_DECK, levelAt } from "../world/world.ts";

const solarElevation=MathUtils.degToRad(35);
const solarAzimuth=Math.atan2(-.57,-.81);
const sunDirection=new Vector3(
  Math.sin(solarAzimuth)*Math.cos(solarElevation),
  Math.sin(solarElevation),
  Math.cos(solarAzimuth)*Math.cos(solarElevation),
);
const sunColor=new Color(0xfff1d0);
const lowerFogColor=new Color(0x101722);
const canyonFogRange=400;

function canyonFogOrigin(worldY: number,originY: number){
  const band=levelAt(worldY);
  const datum=band===TOP?RIDGE_Y+SURFACE_DECK:
    canyonAt(worldY)?.y??(band===0?CITY_FLOOR:LEVELS[band].y+SURFACE_DECK);
  return datum-originY;
}

function canyonFogDepth(height: number,datum: number){
  return MathUtils.clamp((datum-height)/canyonFogRange,0,1);
}

export { canyonFogDepth, canyonFogOrigin, canyonFogRange, lowerFogColor, sunColor, sunDirection };
