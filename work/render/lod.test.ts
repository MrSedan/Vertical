import { expect,test } from "bun:test";
import { lodForBounds } from "./lod.ts";

const bounds={min:{x:-800,y:-2,z:-3},max:{x:800,y:0,z:3}};

test("uses the prescribed distance thresholds at the closest point on a bridge",()=>{
  for(const [x,expected] of [[1049.99,0],[1050,1],[1700,1],[1700.01,2]] as const){
    expect(lodForBounds({x,y:0,z:0},bounds)).toBe(expected);
  }
  expect(lodForBounds({x:799,y:2,z:0},bounds)).toBe(0);
});

test("uses all three world axes to find the distance to an asset",()=>{
  expect(lodForBounds({x:980,y:180,z:183},bounds)).toBe(1);
  expect(lodForBounds({x:1500,y:500,z:503},bounds)).toBe(2);
});
