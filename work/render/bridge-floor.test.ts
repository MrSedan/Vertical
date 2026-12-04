import { expect,test } from "bun:test";
import { bridgeFloorBoxes } from "./bridge-floor.ts";
import { MAT,buildSector } from "../world/world.ts";

test("a bridge observation port replaces render geometry at the original floor height",()=>{
  const sector=buildSector("vertical-regression",0,0,true);
  const support=sector.bands[3].find(box=>box.bridgeFloor==="support")!;
  const surface=sector.bands[3].find(box=>box.bridgeFloor==="surface" && box.x===support.x && box.z===support.z)!;
  const original={...support};
  expect(sector.solids[3]).toContain(support);
  expect(sector.surfaces[3]).toContain(support);
  const underframe=bridgeFloorBoxes(support),deck=bridgeFloorBoxes(surface);
  expect(underframe).toHaveLength(4);
  expect(underframe.every(part=>part.x!==support.x || part.z!==support.z)).toBe(true);
  const glass=deck.find(part=>part.material===MAT.glazing)!;
  expect(glass).toMatchObject({x:surface.x,y:surface.y,z:surface.z,angle:surface.angle});
  expect(glass.w).toBeLessThan(surface.w);
  expect(glass.d).toBeLessThan(surface.d);
  expect(support).toEqual(original);
});
