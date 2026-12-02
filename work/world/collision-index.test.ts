import { expect, test } from "bun:test";
import { solidCandidates } from "./collision-index.ts";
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
