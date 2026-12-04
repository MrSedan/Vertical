import { Matrix4,type Vector3 } from "three/webgpu";

const SHADOW_SPLITS=[50,200,800,2500] as const;
const SHADOW_MAP_SIZES=[2048,1024,1024,512] as const;
const AO_RADIUS=1.6;
const AO_SAMPLES=32;
const AO_INTENSITY=1.30;
const BLOOM_THRESHOLD=1.15;
const BLOOM_PASSES=5;
const CORNER_OFFSET=.0018;

function shadowBreaks(near: number,far: number){
  return SHADOW_SPLITS.map(distance=>(Math.min(distance,far)-near)/(far-near));
}

const translation=new Matrix4();
function rebaseShadowMatrix(matrix: Matrix4,shift: Vector3){
  matrix.multiply(translation.makeTranslation(shift.x,shift.y,shift.z));
}

export { AO_INTENSITY, AO_RADIUS, AO_SAMPLES, BLOOM_PASSES, BLOOM_THRESHOLD, CORNER_OFFSET, SHADOW_MAP_SIZES, SHADOW_SPLITS, rebaseShadowMatrix, shadowBreaks };
