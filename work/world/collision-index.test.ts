import { expect, test } from "bun:test";
import { horizontalCandidates, solidCandidates } from "./collision-index.ts";
import type { WorldBox } from "./world-types.ts";

test("solid lookup keeps spans crossing altitude boundaries", () => {
  const box=(y: number,h: number): WorldBox=>({x:0,y,z:0,w:4,h,d:4,color:0,material:0,shape:"",angle:0,roll:0});
  const all=[box(-257,25),box(-8,34),box(0,600),box(256,9),box(795,13)];
  for(const [low,high] of [[-257,-255],[-17,2],[0,2],[254,259],[678,678],[791,795]]){
    const candidates=solidCandidates(all,low,high);
    const inRange=(b: WorldBox)=>b.y+b.h/2>=low && b.y-b.h/2<=high;
    expect(new Set(candidates.filter(inRange))).toEqual(new Set(all.filter(inRange)));
  }
});

test("horizontal lookup keeps rotated boxes and clearance across cell boundaries", () => {
  const box=(x: number,z: number,w: number,d: number,angle=0): WorldBox=>
    ({x,y:0,z,w,h:3,d,color:0,material:0,shape:"",angle,roll:0});
  const rotated=box(0,0,94,4,Math.PI/4);
  const boundary=box(66,0,2,2);
  const far=box(170,170,2,2);
  const boxes=[rotated,boundary,far];

  expect(horizontalCandidates(boxes,32,-32,0)).toContain(rotated);
  expect([...horizontalCandidates(boxes,63.8,0,1.3)]).toEqual([rotated,boundary]);
  expect(horizontalCandidates(boxes,0,0,0)).toEqual([rotated]);
});
