import type { Texture } from "three/webgpu";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { Fn, attribute, diffuseColor, float, hash, mix, normalGeometry, normalView, positionGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { Vector2,Vector3 } from "three/webgpu";
import { MAT } from "../world/world.ts";
import { MATERIAL_DURACRETE, MATERIAL_DURASTEEL, MATERIAL_TRANSPARISTEEL } from "./materials.ts";

const hiddenOwner=uniform(0);
const roomClipCenter=uniform(new Vector3());
const roomClipSize=uniform(new Vector3());
const roomClipHeading=uniform(new Vector2());

type SurfaceTextures={concrete:Texture;metal:Texture;panel:Texture;asphalt:Texture;facade:Texture;sign:Texture};
function worldMaterial(textures: SurfaceTextures,glazing=false){
  const material=new MeshStandardNodeMaterial({vertexColors:true,transparent:glazing,depthWrite:!glazing});
  const surface=attribute("aSurface","vec4");
  const kind=surface.x;
  const storey=surface.y;
  const variation=surface.w;
  const steel=kind.equal(MAT.steel).or(kind.equal(MAT.panel)).or(kind.equal(MAT.tower));
  const emissive=kind.equal(MAT.light);
  const glass=kind.equal(MAT.glasswall).or(kind.equal(MAT.glass));
  const sign=kind.greaterThanEqual(MAT.sign);
  material.opacityNode=Fn(()=>{
    const owner=surface.z;
    const delta=positionWorld.sub(roomClipCenter);
    const roomX=delta.xz.dot(vec2(roomClipHeading.x,roomClipHeading.y.negate()));
    const roomZ=delta.xz.dot(roomClipHeading.yx);
    const clipped=roomX.abs().lessThan(roomClipSize.x).and(delta.y.abs().lessThan(roomClipSize.y)).and(roomZ.abs().lessThan(roomClipSize.z));
    hiddenOwner.greaterThan(.5).and(owner.equal(hiddenOwner)).or(clipped).discard();
    if(glazing) return normalView.z.abs().oneMinus().pow(2).mul(.24).add(.26);
    return float(1);
  })();
  material.metalnessNode=glazing?float(.18):emissive.select(0,steel.select(.85,glass.select(.36,.05)));
  material.roughnessNode=glazing?float(MATERIAL_TRANSPARISTEEL.roughness):glass.select(.10,steel.select(
    MATERIAL_DURASTEEL.roughness,MATERIAL_DURACRETE.roughness
  ));
  material.colorNode=Fn(()=>{
    const dimensions=attribute("aDimensions","vec3");
    const normal=normalGeometry.abs();
    const coords=positionGeometry.mul(dimensions);
    const planar=normal.y.greaterThan(.51).select(coords.xz,normal.x.greaterThan(.51).select(coords.zy,coords.xy));
    const base=vec3(1).toVar();
    if(glazing) return vec4(.34,.74,1,1);
    const mapUV=planar.mul(.32).add(variation);
    const grit=steel.select(texture(textures.metal,mapUV).r,texture(textures.concrete,mapUV).r);
    base.mulAssign(grit.mul(.61).add(.57));
    const tiled=planar.div(vec2(3.2,2.4)).fract().sub(.5).abs();
    const seams=smoothstep(.468,.495,tiled.x.max(tiled.y));
    base.mulAssign(seams.mul(-.14).add(1));
    const tower=kind.equal(MAT.tower).or(kind.equal(MAT.glasswall)).or(storey.abs().greaterThan(.5));
    const bay=vec2(planar.x.div(variation.mul(8).add(7)),coords.y.div(storey.abs().max(5.1)));
    const cell=bay.floor();
    const shift=bay.fract().sub(.5).abs();
    const recess=smoothstep(.26,.36,shift.x).oneMinus();
    const glow=hash(cell.dot(vec2(5729,613))).greaterThan(.67).select(vec3(1.05,.82,.59),vec3(.28,.44,.60));
    const window=recess.mul(smoothstep(.055,.145,shift.y).oneMinus());
    const facade=base.mul(texture(textures.facade,planar.mul(.04)).r.mul(.13).add(.93));
    const paint=mix(facade.mul(recess.mul(-.45).add(1)),glow,window.mul(.82));
    base.assign(tower.and(normal.y.lessThan(.84)).select(paint,base));
    base.assign(kind.equal(MAT.panel).select(texture(textures.panel,planar.mul(.1)).r.mul(.60).add(.52),base));
    base.assign(kind.equal(MAT.grating).select(texture(textures.asphalt,mapUV).r.mul(.65).add(.49),base));
    const index=kind.sub(MAT.sign);
    const uv=normalGeometry.x.abs().greaterThan(.5).select(positionGeometry.z,positionGeometry.x).add(.5);
    const signUV=vec2(uv,positionGeometry.y.add(.5)).clamp(.003,.997).add(vec2(index.mod(4),float(3).sub(index.div(4).floor()))).div(4);
    return vec4(sign.select(texture(textures.sign,signUV).rgb.mul(1.8),emissive.select(vec3(1),base)),1);
  })();
  material.emissiveNode=emissive.select(diffuseColor.rgb.mul(3.2),sign.select(diffuseColor.rgb.mul(.6),vec3(0)));
  return material;
}

export { hiddenOwner, roomClipCenter, roomClipHeading, roomClipSize, worldMaterial };
