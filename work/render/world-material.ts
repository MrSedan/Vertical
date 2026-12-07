import type { Texture } from "three/webgpu";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { Fn, If, attribute, diffuseColor, float, hash, mix, normalGeometry, normalView, positionGeometry, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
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
  // Interpolation can perturb integer material IDs before fragment comparisons.
  const kind=surface.x.round();
  const storey=surface.y;
  const variation=surface.w;
  const steel=kind.equal(MAT.steel).or(kind.equal(MAT.panel)).or(kind.equal(MAT.tower));
  const emissive=kind.equal(MAT.light);
  const glass=kind.equal(MAT.glasswall).or(kind.equal(MAT.glass));
  const sign=kind.greaterThanEqual(MAT.sign);
  const holo=kind.greaterThanEqual(MAT.holo);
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
  material.roughnessNode=glazing?float(MATERIAL_TRANSPARISTEEL.roughness):glass.select(.10,
    kind.equal(MAT.tower).select(.64,kind.equal(MAT.panel).select(.54,
      steel.select(MATERIAL_DURASTEEL.roughness,MATERIAL_DURACRETE.roughness)
    ))
  );
  material.colorNode=Fn(()=>{
    const dimensions=attribute("aDimensions","vec3");
    const normal=normalGeometry.abs();
    const coords=positionGeometry.mul(dimensions);
    const planar=normal.y.greaterThan(.51).select(coords.xz,normal.x.greaterThan(.51).select(coords.zy,coords.xy));
    const base=vec3(1).toVar();
    if(glazing) return vec4(.34,.74,1,1);
    const mapUV=planar.mul(.32).add(variation);
    const dx=planar.dFdx().toVar(),dy=planar.dFdy().toVar();
    const tower=kind.equal(MAT.tower).or(kind.equal(MAT.glasswall)).or(storey.abs().greaterThan(.5));
    const bay=vec2(planar.x.div(variation.mul(8).add(7)),coords.y.div(storey.abs().max(5.1)));
    // Take derivatives before entering the material branch, where neighboring pixels may diverge.
    const bayFootprint=bay.dFdx().abs().add(bay.dFdy().abs()).toVar();
    If(tower.and(normal.y.lessThan(.84)),()=>{
      const cell=bay.floor();
      const shift=bay.fract().sub(.5).abs();
      const columnFade=smoothstep(.16,.5,bayFootprint.x);
      const rowFade=smoothstep(.10,.5,bayFootprint.y);
      const recess=mix(smoothstep(.26,.36,shift.x).oneMinus(),.62,columnFade);
      const warm=vec3(1.05,.82,.59),cool=vec3(.28,.44,.60);
      const glow=mix(hash(cell.dot(vec2(5729,613))).greaterThan(.67).select(warm,cool),
        mix(warm,cool,.67),columnFade.max(rowFade));
      const window=recess.mul(mix(smoothstep(.055,.145,shift.y).oneMinus(),.20,rowFade));
      const grain=texture(textures.facade,planar.mul(.04)).grad(dx.mul(.04),dy.mul(.04)).r.mul(.13).add(.74);
      base.assign(mix(vec3(grain.mul(recess.mul(-.45).add(1))),glow,window.mul(.82)));
    }).ElseIf(kind.equal(MAT.panel),()=>{
      base.assign(vec3(texture(textures.panel,planar.mul(.1)).grad(dx.mul(.1),dy.mul(.1)).r.mul(.60).add(.52)));
    }).ElseIf(kind.equal(MAT.grating),()=>{
      base.assign(vec3(texture(textures.asphalt,mapUV).grad(dx.mul(.32),dy.mul(.32)).r.mul(.65).add(.49)));
    }).ElseIf(emissive.not().and(sign.not()),()=>{
      const grit=float(0).toVar();
      If(steel,()=>{grit.assign(texture(textures.metal,mapUV).grad(dx.mul(.32),dy.mul(.32)).r);})
        .Else(()=>{grit.assign(texture(textures.concrete,mapUV).grad(dx.mul(.32),dy.mul(.32)).r);});
      const tiled=planar.div(vec2(3.2,2.4)).fract().sub(.5).abs();
      const seams=smoothstep(.468,.495,tiled.x.max(tiled.y));
      base.mulAssign(grit.mul(.61).add(.57).mul(seams.mul(-.14).add(1)));
    });
    const index=kind.sub(MAT.sign);
    const faceUV=normalGeometry.x.abs().greaterThan(.5).select(positionGeometry.z,positionGeometry.x).add(.5);
    const uv=normalGeometry.z.lessThan(-.5).or(normalGeometry.x.greaterThan(.5)).select(faceUV.oneMinus(),faceUV);
    const signUV=vec2(uv,positionGeometry.y.add(.5)).clamp(.003,.997).add(vec2(index.mod(4),float(5).sub(index.div(4).floor()))).div(vec2(4,6));
    const signDx=signUV.dFdx().toVar(),signDy=signUV.dFdy().toVar();
    If(sign,()=>{
      const ink=texture(textures.sign,signUV).grad(signDx,signDy).toVar();
      holo.and(ink.a.lessThan(.32)).discard();
      base.assign(ink.rgb.mul(1.8));
    });
    return vec4(base,1);
  })();
  material.emissiveNode=emissive.select(diffuseColor.rgb.mul(3.2),sign.select(diffuseColor.rgb.mul(holo.select(2.2,.6)),vec3(0)));
  return material;
}

export { hiddenOwner, roomClipCenter, roomClipHeading, roomClipSize, worldMaterial };
