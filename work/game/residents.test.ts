import { expect, test } from "bun:test";
import { residentGeometry, residentParts, residentProfiles, residentSprite, residentSpriteCell, residentWalkSurface } from "./residents.ts";

test("residents keep walking across the seam between a bridge and a raised platform",()=>{
  const level=50000;
  const platform=level+.14,bridge=level-.068;
  const support=()=>bridge;
  const stepBlocks=(_x: number,_z: number,bottom: number)=>bottom<platform-.012;
  expect(residentWalkSurface(-37,3.86,level,2,support,stepBlocks)).toBe(bridge);
  expect(residentWalkSurface(-37,3.86,level,2,support,()=>true)).toBeNull();
  expect(residentWalkSurface(-37,3.86,level,2,()=>level-18,()=>false)).toBeNull();
});

test("residents keep a foot on the ground through the walk cycle", () => {
  for(const kind of residentProfiles.keys()){
    const height=residentProfiles[kind].height;
    for(let phase=0;phase<residentSprite.phases;phase++){
      const parts=residentParts(kind,phase,"walk");
      const boots=parts.filter(part=>part.shape==="residentBoot");
      const legs=parts.filter(part=>part.shape==="residentLimb" && part.x!==0 && part.y<height*.9);
      expect(boots).toHaveLength(2);
      expect(Math.min(...boots.map(part=>part.y-part.h/2))).toBeCloseTo(0,6);
      expect(legs.map(part=>Math.round(part.h/height*1000))).toEqual([503,494,503,494]);
      if(phase%4!==0) expect(Math.max(...boots.map(part=>part.y-part.h/2))).toBeGreaterThan(.07);
    }
  }
});

test("standing residents reach player height in every walking pose", () => {
  for(const kind of residentProfiles.keys()){
    for(let phase=0;phase<residentSprite.phases;phase++){
      const geometry=residentGeometry(residentParts(kind,phase,"walk"));
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.max.y).toBeGreaterThanOrEqual(1.77);
    }
  }
});

test("resting residents lie on their backs above the ground", () => {
  for(const kind of residentProfiles.keys()){
    const parts=residentParts(kind,0,"rest");
    const geometry=residentGeometry(parts);
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox!;
    expect(min.y).toBeGreaterThanOrEqual(-1e-6);
    expect(max.y).toBeLessThan(.36);
    expect(max.z-min.z).toBeGreaterThan(1.7);
    expect(parts.find(part=>part.shape==="residentHead")?.pitch).toBeCloseTo(-Math.PI/2);
  }
});

test("resident sprite cells fit every walking pose without clipping", () => {
  const {width,height,pixelsPerUnit,ground,directions,phases,columns,rows}=residentSprite;
  const cells=new Set<string>();
  for(const kind of residentProfiles.keys()){
    for(let phase=0;phase<phases;phase++){
      const geometry=residentGeometry(residentParts(kind,phase,"walk"));
      const positions=geometry.attributes.position;
      let radius=0,top=0;
      for(let i=0;i<positions.count;i++){
        radius=Math.max(radius,Math.hypot(positions.getX(i),positions.getZ(i)));
        top=Math.max(top,positions.getY(i));
      }
      expect(radius*pixelsPerUnit).toBeLessThan(width/2-2);
      expect(ground-top*pixelsPerUnit).toBeGreaterThan(2);
      for(let direction=0;direction<directions;direction++){
        const {column,row}=residentSpriteCell(kind,phase,direction);
        expect(column).toBeLessThan(columns*directions);
        expect(row).toBeLessThan(rows*phases);
        cells.add(`${column},${row}`);
      }
    }
  }
  expect(cells.size).toBe(residentProfiles.length*phases*directions);
});
