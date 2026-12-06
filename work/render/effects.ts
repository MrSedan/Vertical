import * as THREE from "three/webgpu";
import { NodeMaterial, QuadMesh, type WebGPURenderer } from "three/webgpu";
import {
  Break, Fn, If, Loop, emissive, float, getScreenPosition, getViewPosition, hash, ivec2,
  luminance, mrt, normalView, output, positionView, renderOutput, roughness, screenUV, smoothstep, texture, textureLoad, uniform,
  uniformArray, vec2, vec3, vec4, viewZToPerspectiveDepth, type Node, type ShaderNodeObject,
} from "three/tsl";
import { CSMShadowNode } from "three/addons/csm/CSMShadowNode.js";
import { graphics } from "../ui/preferences.ts";
import { sunColor, sunDirection } from "./atmosphere.ts";
import {
  AO_INTENSITY, AO_RADIUS, AO_SAMPLES, BLOOM_PASSES, BLOOM_THRESHOLD, CORNER_OFFSET,
  SHADOW_MAP_SIZES, SHADOW_SPLITS, rebaseShadowMatrix, shadowBreaks,
} from "./effect-settings.ts";

const sun=new THREE.DirectionalLight(sunColor,3);
sun.position.copy(sunDirection).multiplyScalar(230);
sun.shadow.camera.far=4100;
sun.shadow.bias=-.0002;
sun.shadow.normalBias=.24;
sun.shadow.mapSize.setScalar(SHADOW_MAP_SIZES[0]);
sun.shadow.autoUpdate=false;
const ambientReflection=uniform(new THREE.Color(0x819aba));
const skyLight=new THREE.HemisphereLight(0xc8ddf5,0xa08c78,2);
const bufferSize=new THREE.Vector2();
const shadowFar=SHADOW_SPLITS.at(-1)!;
const uniforms={
  rays:uniform(0),ssr:uniform(0),sunScreen:uniform(new THREE.Vector2()),worldUp:uniform(new THREE.Vector3()),
  shimmerTime:uniform(0),heatSources:Array.from({length:4},()=>uniform(new THREE.Vector4())),
};
const kernel=uniformArray(Array.from({length:AO_SAMPLES},(_,index)=>{
  const progress=(index+.5)/AO_SAMPLES;
  const azimuth=index*2.39996323;
  const planar=Math.sqrt(1-progress*progress);
  const radius=AO_RADIUS*(.15+.85*progress*progress);
  return new THREE.Vector3(Math.cos(azimuth)*planar,Math.sin(azimuth)*planar,progress).multiplyScalar(radius);
}));

const shadowOffsets=[[-.62,-.62],[.62,-.62],[-.62,.62],[.62,.62]] as const;
function filterShadow(size: number){
  return ({depthTexture,shadowCoord}: {depthTexture:THREE.DepthTexture;shadowCoord:ShaderNodeObject<Node>})=>{
    const comparison=float(0);
    return shadowOffsets.reduce((sum,[x,y])=>sum.add(
      texture(depthTexture,shadowCoord.xy.add(vec2(x/size,y/size))).compare(shadowCoord.z)
    ),comparison).mul(.25);
  };
}

class SunCascades extends CSMShadowNode{
  // r170 declares the public constructor, but omits the init hook called by setup().
  init(context: unknown){
    const base=CSMShadowNode.prototype as CSMShadowNode & {init(context: unknown): void};
    base.init.call(this,context);
    this.lights.forEach((light,index)=>{
      const size=SHADOW_MAP_SIZES[index];
      const shadow=light.shadow!;
      shadow.mapSize.setScalar(size);
      shadow.normalBias=sun.shadow.normalBias;
      shadow.autoUpdate=false;
      shadow.needsUpdate=true;
      Object.assign(shadow,{filterNode:filterShadow(size)});
    });
  }

  // r170 calls this on each shader build with castShadow disabled.
  // Keep the cascades for the next outdoor frame.
  dispose(){}

  release(){
    for(const light of this.lights){
      light.shadow?.map?.dispose();
      light.target.removeFromParent();
      light.removeFromParent();
    }
  }
}

function hdrTarget(count=1,depthBuffer=false){
  return new THREE.RenderTarget(1,1,{count,depthBuffer,type:THREE.HalfFloatType,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
}

function quad(fragmentNode: NodeMaterial["fragmentNode"]){
  const material=new NodeMaterial();
  material.fragmentNode=fragmentNode;
  material.depthTest=material.depthWrite=false;
  material.toneMapped=false;
  return Object.assign(new QuadMesh(material),{material});
}

function buildPipeline(renderer: WebGPURenderer,camera: THREE.PerspectiveCamera){
  const hdr=hdrTarget(3,true);
  hdr.textures[0].name="output";
  hdr.textures[1].name="emissive";
  hdr.textures[2].name="surface";
  hdr.stencilBuffer=true;
  renderer.setClearStencil(1);
  hdr.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedInt248Type);
  hdr.depthTexture.format=THREE.DepthStencilFormat;
  const surfaceOutput=Fn((builder?: THREE.NodeBuilder)=>{
    const material=builder?.material;
    if(material?.depthWrite===false) return vec4(0);
    const standard=material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshStandardNodeMaterial;
    const finish=standard?roughness:float(1);
    // Store roughness in the normal's length, leaving alpha for view-space depth.
    return vec4(normalView.mul(finish.add(1)),positionView.z.negate());
  })();
  const mrtOutput=mrt({output,emissive,surface:surfaceOutput});
  const color=texture(hdr.textures[0]);
  const emission=texture(hdr.textures[1]);
  const size=uniform(bufferSize);
  const proj=uniform(camera.projectionMatrix);
  const invProj=uniform(camera.projectionMatrixInverse);

  // Keep view-space depth with the normal, independent of the depth-buffer encoding.
  const near=uniform(camera.near),far=uniform(camera.far);
  type Value=ShaderNodeObject<Node>;
  const surfacePixel=(uv: Value)=>uv.mul(size).floor().clamp(vec2(0),size.sub(1));
  const pixelUV=(pixel: Value)=>pixel.add(.5).div(size);
  const surfaceAt=Fn(([uv]:[Value])=>textureLoad(hdr.textures[2],ivec2(surfacePixel(uv))));
  const viewZ=(uv: Value)=>surfaceAt(uv).a.negate();
  const viewPosition=Fn(([uv,z]:[Value,Value])=>getViewPosition(uv,viewZToPerspectiveDepth(z,near,far),invProj));
  const screenMargin=(uv: Value)=>{
    const edge=uv.min(uv.oneMinus());
    return edge.x.min(edge.y);
  };
  const occlusion=hdrTarget();
  const aoPass=quad(Fn(()=>{
    const centerPixel=surfacePixel(screenUV).toVar();
    const surface=textureLoad(hdr.textures[2],ivec2(centerPixel)).toVar();
    const z=surface.a.negate();
    const visibility=float(1).toVar();
    If(z.lessThan(-.46).and(z.greaterThan(-155)),()=>{
      const center=viewPosition(pixelUV(centerPixel),z).toVar();
      const direction=surface.rgb.normalize().toVar();
      const planeBias=z.abs().mul(.001).max(.04);
      const angle=hash(screenUV.dot(vec2(9178,4219))).mul(Math.PI*2);
      const axis=vec3(angle.cos(),angle.sin(),.3);
      const tangent=axis.sub(direction.mul(axis.dot(direction))).normalize();
      const bitangent=direction.cross(tangent);
      const amount=float(0).toVar();
      Loop(AO_SAMPLES,({i}:{i:Value})=>{
        const offset=kernel.element(i);
        const point=center.add(tangent.mul(offset.x)).add(bitangent.mul(offset.y)).add(direction.mul(offset.z));
        const uv=getScreenPosition(point,proj);
        const hitPixel=surfacePixel(uv).toVar();
        const hit=textureLoad(hdr.textures[2],ivec2(hitPixel)).a.negate().toVar();
        const depthDelta=hit.sub(center.z).abs();
        const valid=uv.x.greaterThan(0).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1));
        If(valid.and(hit.lessThan(near.negate())).and(hit.greaterThan(point.z.add(.04))).and(depthDelta.lessThan(AO_RADIUS)),()=>{
          // Compare against the actual sampled surface plane to reject grazing-angle self-occlusion.
          const hitPosition=viewPosition(pixelUV(hitPixel),hit);
          const abovePlane=hitPosition.sub(center).dot(direction);
          const weight=smoothstep(0,AO_RADIUS,depthDelta).oneMinus();
          amount.addAssign(weight.mul(smoothstep(planeBias,planeBias.mul(2),abovePlane)));
        });
      });
      visibility.assign(amount.div(AO_SAMPLES).mul(-AO_INTENSITY).add(1).saturate());
    });
    return vec4(vec3(visibility),1);
  })());

  const bloomTargets=Array.from({length:BLOOM_PASSES},()=>hdrTarget());
  const bloomPasses=bloomTargets.map((_,index)=>{
    const source=index===0?emission:texture(bloomTargets[index-1].texture);
    const step=uniform(new THREE.Vector2());
    const sample=Fn(([uv]:[Value])=>{
      const light=source.uv(uv).rgb;
      return index===0?light.mul(smoothstep(BLOOM_THRESHOLD,BLOOM_THRESHOLD+.1,luminance(light))):light;
    });
    const pass=quad(Fn(()=>{
      const sum=sample(screenUV).mul(.20).toVar();
      for(const x of [-1,1]) for(const y of [-1,1]){
        sum.addAssign(sample(screenUV.add(step.mul(vec2(x,y)))).mul(.20));
      }
      return vec4(sum,1);
    })());
    return {pass,step};
  });

  const ao=texture(occlusion.texture);
  const bloom=bloomTargets.map(target=>texture(target.texture).uv(screenUV).rgb);
  const composite=quad(Fn(()=>{
    const corner=screenUV.sub(.5).mul(2);
    const aberration=corner.mul(CORNER_OFFSET/Math.SQRT2).mul(corner.dot(corner).mul(.5));
    const distorted=screenUV.toVar();
    for(const [index,emitter] of uniforms.heatSources.entries()){
      const size=index<2?.72:7.6;
      If(emitter.w.greaterThan(0),()=>{
        const delta=screenUV.sub(emitter.xy);
        const radius=float(size).div(emitter.z).clamp(.015,.09);
        const distance=delta.mul(vec2(1.7,1)).length();
        const edge=smoothstep(radius.mul(.35),radius,distance).oneMinus();
        const depthMask=viewZ(screenUV).negate().greaterThan(emitter.z.sub(.8)).select(1,0);
        const ripple=distance.mul(280).sub(uniforms.shimmerTime.mul(18)).sin();
        distorted.addAssign(delta.mul(ripple).mul(edge).mul(emitter.w).mul(depthMask).mul(.21));
      });
    }
    const base=color.uv(distorted).rgb;
    const final=vec3(color.uv(distorted.add(aberration)).r,base.g,color.uv(distorted.sub(aberration)).b)
      .mul(ao.uv(screenUV).r).toVar();
    for(const [index,glow] of bloom.entries()) final.addAssign(glow.mul(.26/(1+index*.47)));

    If(uniforms.ssr.greaterThan(0),()=>{
      const surface=surfaceAt(screenUV).toVar();
      const z=surface.a.negate();
      const reflection=smoothstep(.16,.48,surface.rgb.length().sub(1)).oneMinus().toVar();
      const n=surface.rgb.normalize().toVar();
      If(reflection.greaterThan(0).and(n.dot(uniforms.worldUp).greaterThan(.82))
        .and(z.lessThan(near.negate())).and(z.greaterThan(-95)),()=>{
        const position=viewPosition(screenUV,z).toVar();
        const direction=position.normalize().reflect(n).toVar();
        const start=position.add(n.mul(.06)).toVar();
        const previous=float(.18).toVar();
        const first=start.add(direction.mul(previous)).toVar();
        const previousDelta=viewZ(getScreenPosition(first,proj)).sub(first.z).toVar();
        Loop(8,({i}:{i:Value})=>{
          const distance=float(i).add(1).mul(3.6).toVar();
          const query=start.add(direction.mul(distance)).toVar();
          const uv=getScreenPosition(query,proj).toVar();
          If(query.z.greaterThan(near.negate()).or(screenMargin(uv).lessThanEqual(0)),()=>{Break();});
          const delta=viewZ(uv).sub(query.z);
          If(previousDelta.lessThan(0).and(delta.greaterThanEqual(0)),()=>{
            // Refine the crossing before reading color to avoid bands at each coarse step.
            const front=previous.toVar(),back=distance.toVar();
            Loop(5,()=>{
              const mid=front.add(back).mul(.5).toVar();
              const point=start.add(direction.mul(mid)).toVar();
              const depth=viewZ(getScreenPosition(point,proj));
              If(depth.greaterThanEqual(point.z),()=>{back.assign(mid);}).Else(()=>{front.assign(mid);});
            });
            const hit=start.add(direction.mul(back)).toVar();
            const hitUV=getScreenPosition(hit,proj).toVar();
            const error=viewZ(hitUV).sub(hit.z).abs().toVar();
            If(error.lessThan(.25),()=>{
              const strength=smoothstep(0,29,back).oneMinus().mul(reflection).mul(.23)
                .mul(smoothstep(0,.06,screenMargin(hitUV)))
                .mul(smoothstep(.08,.25,error).oneMinus());
              final.assign(final.mix(texture(hdr.textures[0],hitUV,0).rgb,strength));
              Break();
            });
          });
          previous.assign(distance);
          previousDelta.assign(delta);
        });
      });
    });
    If(uniforms.rays.greaterThan(0),()=>{
      const stride=uniforms.sunScreen.sub(screenUV).div(12);
      const weight=float(0).toVar();
      Loop(12,({i}:{i:Value})=>{
        weight.addAssign(smoothstep(.8,2,luminance(color.uv(screenUV.add(stride.mul(float(i).add(1)))).rgb)));
      });
      final.addAssign(vec3(1,.75,.49).mul(weight).mul(smoothstep(0,.65,stride.length().mul(12)).oneMinus()).mul(.025));
    });
    return renderOutput(vec4(final,1),THREE.ACESFilmicToneMapping,THREE.SRGBColorSpace);
  })());
  return {renderer,hdr,mrtOutput,occlusion,aoPass,bloomTargets,bloomPasses,composite};
}

let pipeline: ReturnType<typeof buildPipeline> | undefined;
let cascades: SunCascades | undefined;
let shadowRenderer: WebGPURenderer | undefined;
let shadowAspect=0,frames=0,shadowsEnabled=false,shadowSceneSize=0;
const shadowPoses=SHADOW_SPLITS.map(()=>({
  position:new THREE.Vector3(Infinity,Infinity,Infinity),rotation:new THREE.Quaternion(),dirty:true,
}));
const shadowOrigin=new THREE.Vector3(Infinity,Infinity,Infinity);
const shadowShift=new THREE.Vector3();
const shadowIntervals=[2,5,9,13];
const sunScreen=new THREE.Vector3();

function updateLighting(renderer: WebGPURenderer,scene: THREE.Scene,camera: THREE.PerspectiveCamera,daylight: number,space: number,origin: THREE.Vector3){
  if(!sun.parent) {
    scene.add(sun,sun.target,skyLight);
    Object.assign(scene,{environmentNode:ambientReflection});
  }
  if(shadowRenderer!==renderer){
    cascades?.release();
    cascades=new SunCascades(sun,{cascades:4,maxFar:shadowFar,mode:"custom",
      customSplitsCallback:(_count,near,far,breaks)=>breaks.push(...shadowBreaks(near,far))});
    (sun.shadow as THREE.DirectionalLightShadow & {shadowNode:SunCascades}).shadowNode=cascades;
    shadowRenderer=renderer;
    shadowAspect=0;
  }
  sun.intensity=daylight*3.4+space*1.25;
  skyLight.intensity=.95+daylight*1.65+space*.55;
  scene.environmentIntensity=.38+daylight*.88+space*.35;
  sun.castShadow=graphics.shadows && daylight>.05;
  renderer.shadowMap.enabled=true;
  const newAspect=shadowAspect!==camera.aspect;
  if(cascades?.camera && newAspect){
    cascades.updateFrustums();
    shadowAspect=camera.aspect;
  }
  frames++;
  const rebased=!shadowOrigin.equals(origin);
  const refresh=sun.castShadow!==shadowsEnabled || newAspect;
  const change=shadowSceneSize!==scene.children.length;
  shadowShift.subVectors(origin,shadowOrigin);
  shadowOrigin.copy(origin);
  shadowsEnabled=sun.castShadow;
  shadowSceneSize=scene.children.length;
  if(sun.castShadow) cascades?.lights.forEach((light,index)=>{
    const shadow=light.shadow!;
    const pose=shadowPoses[index],step=SHADOW_SPLITS[index]*.017;
    if(rebased && !refresh && shadow.map){
      rebaseShadowMatrix(shadow.matrix,shadowShift);
      pose.position.sub(shadowShift);
    }
    const moved=camera.position.distanceToSquared(pose.position)>step*step
      || 1-Math.abs(camera.quaternion.dot(pose.rotation))>.00035*(index+1);
    pose.dirty ||= moved || change || rebased;
    if(refresh || pose.dirty && frames%shadowIntervals[index]===index){
      shadow.needsUpdate=true;
      pose.position.copy(camera.position);
      pose.rotation.copy(camera.quaternion);
      pose.dirty=false;
    }
  });
  camera.updateMatrixWorld();
  uniforms.worldUp.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
  sunScreen.copy(camera.position).addScaledVector(sunDirection,2000).project(camera);
  uniforms.sunScreen.value.set(sunScreen.x*.5+.5,.5-sunScreen.y*.5);
  uniforms.rays.value=Number(graphics.rays && daylight>.2 && sunScreen.z<1
    && Math.abs(sunScreen.x)<1.2 && Math.abs(sunScreen.y)<1.2);
  uniforms.ssr.value=Number(graphics.ssr);
}

function renderLinear(renderer: WebGPURenderer,scene: THREE.Scene,camera: THREE.PerspectiveCamera,clear: boolean){
  if(pipeline?.renderer!==renderer){
    pipeline?.hdr.dispose();
    pipeline?.occlusion.dispose();
    pipeline?.bloomTargets.forEach(target=>target.dispose());
    pipeline?.aoPass.material.dispose();
    pipeline?.bloomPasses.forEach(({pass})=>pass.material.dispose());
    pipeline?.composite.material.dispose();
    pipeline=buildPipeline(renderer,camera);
  }
  renderer.getDrawingBufferSize(bufferSize);
  pipeline.hdr.setSize(bufferSize.x,bufferSize.y);
  if(!clear){
    Object.assign(scene,{environmentNode:ambientReflection});
    scene.environmentIntensity=.85;
    uniforms.ssr.value=uniforms.rays.value=0;
  }
  renderer.autoClear=clear;
  renderer.setRenderTarget(pipeline.hdr);
  renderer.setMRT(pipeline.mrtOutput);
  renderer.render(scene,camera);
  renderer.setMRT(null);
  renderer.setRenderTarget(null);
  renderer.autoClear=true;
}

function present(renderer: WebGPURenderer){
  if(!pipeline) return;
  const {occlusion,aoPass,bloomTargets,bloomPasses,composite}=pipeline;
  occlusion.setSize(Math.max(1,bufferSize.x>>1),Math.max(1,bufferSize.y>>1));
  renderer.setRenderTarget(occlusion);
  aoPass.render(renderer);
  for(const [index,target] of bloomTargets.entries()){
    const width=Math.max(1,bufferSize.x>>(index+1)),height=Math.max(1,bufferSize.y>>(index+1));
    target.setSize(width,height);
    const {pass,step}=bloomPasses[index];
    step.value.set(.75/width,.75/height);
    renderer.setRenderTarget(target);
    pass.render(renderer);
  }
  renderer.setRenderTarget(null);
  const colorSpace=renderer.outputColorSpace;
  renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
  composite.render(renderer);
  renderer.outputColorSpace=colorSpace;
}

const emitterPoint=new THREE.Vector3(),emitterView=new THREE.Vector3();

function updateHeatSources(vehicle: readonly THREE.Object3D[],towers: readonly THREE.Object3D[],
    camera: THREE.PerspectiveCamera,seconds: number,hover: number){
  uniforms.shimmerTime.value=seconds;
  camera.updateMatrixWorld();
  uniforms.heatSources.forEach((uniform,index)=>{
    const emitter=index<2?vehicle[index]:towers[index-2];
    const strength=index<2?hover:.75;
    if(!strength || !emitter){uniform.value.w=0;return;}
    emitter.getWorldPosition(emitterPoint);
    const depth=-emitterView.copy(emitterPoint).applyMatrix4(camera.matrixWorldInverse).z;
    emitterPoint.project(camera);
    uniform.value.set(.5+emitterPoint.x*.5,.5-emitterPoint.y*.5,depth,depth>.5?strength:0);
  });
}

export { present, renderLinear, updateHeatSources, updateLighting };
