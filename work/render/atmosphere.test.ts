import { expect,test } from "bun:test";
import { Matrix4,Vector3 } from "three/webgpu";
import { rebaseShadowMatrix,shadowBreaks } from "./effect-settings.ts";
import { canyonFogDepth, canyonFogOrigin, sunDirection } from "./atmosphere.ts";
import { MATERIAL_DURACRETE, MATERIAL_DURASTEEL, MATERIAL_TRANSPARISTEEL } from "./materials.ts";

test("keeps the canyon fog boundaries fixed across origin rebases",()=>{
  for(const originY of [0,49900,50192]){
    const datum=canyonFogOrigin(50185,originY);
    expect(datum+originY).toBe(49994);
    expect(canyonFogDepth(49994-originY,datum)).toBe(0);
    expect(canyonFogDepth(49794-originY,datum)).toBe(.5);
    expect(canyonFogDepth(49594-originY,datum)).toBe(1);
    expect(canyonFogDepth(49400-originY,datum)).toBe(1);
  }
  expect(canyonFogOrigin(2000,0)).toBe(1486);
});

test("sets the solar elevation to 35 degrees",()=>{
  expect(sunDirection.length()).toBeCloseTo(1);
  expect(Math.asin(sunDirection.y)*180/Math.PI).toBeCloseTo(35);
});

test("sets the specified material properties",()=>{
  expect(MATERIAL_DURASTEEL).toEqual({color:0x262e3b,metalness:.85,roughness:.32});
  expect(MATERIAL_DURACRETE).toEqual({color:0x4a4f59,metalness:.05,roughness:.86});
  expect(MATERIAL_TRANSPARISTEEL).toEqual({color:0x0c1a24,transmission:.88,roughness:.06});
});

test("keeps all four shadow split boundaries in view meters",()=>{
  expect(shadowBreaks(.46,2500).map(split=>Math.round(split*(2500-.46)+.46))).toEqual([50,200,800,2500]);
});

test("the cached shadow map samples the same texel after an origin shift",()=>{
  const matrix=new Matrix4().makeOrthographic(-25,25,25,-25,.46,100);
  matrix.multiply(new Matrix4().makeRotationY(.52));
  const point=new Vector3(14,32,-18),shift=new Vector3(440,880,-440);
  const before=point.clone().applyMatrix4(matrix);
  rebaseShadowMatrix(matrix,shift);
  const after=point.sub(shift).applyMatrix4(matrix);
  expect(after.distanceTo(before)).toBeLessThan(1e-12);
});
