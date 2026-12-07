import { exhaustAngle } from "./exhaust-motion.ts";
import concreteTexture from "../assets/CONCRETE.webp" with { type: "file" };
import metalTexture from "../assets/METAL.webp" with { type: "file" };
import panelTexture from "../assets/PANEL.webp" with { type: "file" };
import facadeTexture from "../assets/FACADE.webp" with { type: "file" };
import asphaltTexture from "../assets/ASPHALT.webp" with { type: "file" };
import orbitTexture from "../assets/ORBIT.webp" with { type: "file" };
import signTexture from "../assets/SIGN.webp" with { type: "file" };
import * as THREE from "three/webgpu";
import { MeshBasicNodeMaterial, WebGPURenderer } from "three/webgpu";
import { enclosedCity, fogStrength, fogTone, grade, installAtmosphere, nightSky, skyAltitude, spaceMix } from "./atmosphere-nodes.ts";
import { buildSpeeder } from "./speeder.ts";
import { hiddenOwner, roomClipCenter, roomClipHeading, roomClipSize, worldMaterial } from "./world-material.ts";
import { bridgeFloorBoxes } from "./bridge-floor.ts";
import { surfaceVariation } from "./city-streaming.ts";
import { requiredElement } from "../ui/dom.ts";
import { loadMatrixComposer, type MatrixComposer } from "./instance-matrices.ts";
import type { WorldBox } from "../world/world-types.ts";
import { hullMesh, makeGeometry, makeRecessedFloorGeometry } from "./shape-geometry.ts";
import { graphics } from "../ui/preferences.ts";
import { normalWorld, uniform, vec3, vec4 } from "three/tsl";
import { canyonFogRange, sunDirection } from "./atmosphere.ts";
import { LEVELS, RIDGE_Y, TOP } from "../world/world-constants.ts";
import { CITY_FLOOR, MAT, SURFACE_DECK, lerp, smoothstep } from "../world/world.ts";

type Renderer = Pick<import("three").WebGLRenderer, "domElement" | "setPixelRatio" | "setSize" | "render" | "outputColorSpace">;

const view = requiredElement("view");
const display = document.createElement("canvas");
const requested=new URLSearchParams(location.search).get("backend");
const context=requested==="canvas"?null:display.getContext("webgl2",{antialias:devicePixelRatio<=1.5,powerPreference:"high-performance"});
let webgl=Boolean(context || requested!=="canvas" && requested!=="webgl2" && navigator.gpu);
const fallback=context ? new WebGPURenderer({canvas:display,forceWebGL:true,logarithmicDepthBuffer:true}) : null;
let gpuEngine: WebGPURenderer | null=null;
let engine: Renderer | null=null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(73,1,.46,6800);
camera.rotation.order = "YXZ";
const origin = new THREE.Vector3();
const color = new THREE.Color();
const dummy = new THREE.Object3D();
let composeMatrices: MatrixComposer | undefined;
const lightLevel={value:0};
const cityMist={value:new THREE.Vector3()},mistTime={value:0};
const cityEdge={value:new THREE.Vector2()};
fogStrength.value=graphics.fog;
const layerAir={value:new THREE.Vector2()};
let airFloor=CITY_FLOOR,airCeiling=LEVELS[1].y;
function updateLayerAir(y: number,band: number,dt: number){
  const nextFloor=band===0?CITY_FLOOR:LEVELS[band].y+SURFACE_DECK;
  const nextCeiling=band===TOP?Infinity:LEVELS[band+1].y;
  const blend=1-Math.exp(-7*dt);
  airFloor=lerp(airFloor,nextFloor,blend);
  airCeiling=Number.isFinite(nextCeiling) && Number.isFinite(airCeiling)?lerp(airCeiling,nextCeiling,blend):nextCeiling;
  layerAir.value.set(Math.min(y-4,airFloor)-origin.y,
    Number.isFinite(airCeiling)?Math.max(y+8,airCeiling)-origin.y:1e6);
}
function neighboringTier(y: number,distance: number){
  const outside=Math.max(layerAir.value.x-y,y-layerAir.value.y);
  return smoothstep(12,165,outside)*smoothstep(26,185,distance);
}
const loader=new THREE.TextureLoader();
function texture(data: string,srgb=false){
  const tex=webgl?loader.load(data,undefined,undefined,()=>console.warn("Текстура недоступна")):new THREE.Texture();
  if(srgb) tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.anisotropy=4;
  return tex;
}
const surfaceTextures={
  concrete:texture(concreteTexture),metal:texture(metalTexture),panel:texture(panelTexture),
  asphalt:texture(asphaltTexture),facade:texture(facadeTexture),sign:texture(signTexture,true),
};
const material=worldMaterial(surfaceTextures);
const glazingMaterial=worldMaterial(surfaceTextures,true);
const horizonMaterial=new MeshBasicNodeMaterial({vertexColors:true});
const horizonLight=normalWorld.dot(uniform(sunDirection)).max(0);
horizonMaterial.colorNode=vec4(vec3(.30,.36,.42).add(horizonLight.mul(vec3(.14,.12,.11))),1);
const sky=installAtmosphere(scene,texture(orbitTexture,true));

const vehicle = new THREE.Group();
scene.add(vehicle);
const hull=new THREE.Mesh(makeGeometry("speeder"),new THREE.MeshBasicMaterial({color:0x9caab2,vertexColors:true}));
hull.scale.set(3.1,1.58,4.92);
vehicle.add(hull);
for(const s of [-1,1]){
  const engineHousing=new THREE.Mesh(makeGeometry("oct"),new THREE.MeshBasicMaterial({color:0x465b68}));
  engineHousing.position.set(s*1.18,-.07,-1.17);
  engineHousing.scale.set(.86,.64,2.61);
  engineHousing.userData.shape="oct";
  vehicle.add(engineHousing);
  const fairing=new THREE.Mesh(makeGeometry("bridgeKeel"),new THREE.MeshBasicMaterial({color:0x768c98}));
  fairing.position.set(s*1.06,.08,-.12);
  fairing.scale.set(.93,.32,2.43);
  fairing.userData.shape="bridgeKeel";
  vehicle.add(fairing);
  const vent=new THREE.Mesh(makeGeometry("bulkhead"),new THREE.MeshBasicMaterial({color:0x354956}));
  vent.position.set(s*.82,.51,-1.23);
  vent.scale.set(.32,.33,1.30);
  vent.userData.shape="bulkhead";
  vehicle.add(vent);
  for(const end of [-1,1]){
    const lamp=new THREE.Mesh(hullMesh,new THREE.MeshBasicMaterial({color:end<0?0xff785b:0xc2f7ff}));
    lamp.position.set(s*(end<0?1.14:.36),-.10,end<0?-2.43:2.17);
    lamp.scale.set(end<0?.46:.27,.15,.13);
    lamp.userData.emissive=true;
    vehicle.add(lamp);
  }
}

const speeder=webgl?buildSpeeder():null;
if(speeder){
  for(const part of vehicle.children) part.visible=false;
  vehicle.add(speeder.group);
}

type RenderSector = { cx?: number; cz?: number; ox?: number; oz?: number; renderBaseY?: number; bands: WorldBox[][]; detailed?: boolean; horizon?: boolean };
type RenderSlice = { id: number; boxes: WorldBox[]; bottom: number; top: number };
const SLICE_HEIGHT=768;
const cityRenderRadius=2;
const citySlices=new WeakMap<WorldBox[][],RenderSlice[]>();
const coarseShapes: Record<string,string>={
  streetDeck:"streetDeckLow", streetDeckOpening:"streetDeckLow", atriumPanel:"atriumPanel", shaftFoundation:"shaftFoundation",
  deckHaunch:"bridgeKeel", towerShoulder:"flare", civicShell:"oct", facadePier:"oct", industrialShell:"oct",
  spireCrown:"steeple", spire:"steeple", observatory:"oct", rotunda:"oct", vault:"oct", crownArch:"crownArch",
  shaftWall:"shaftWall", shaftRail:"shaftRail", shaftGate:"shaftGate", shaftFloor:"shaftFloor",
  canyonButtress:"canyonButtress", canyonUndercroft:"canyonUndercroft",
  oct:"oct", octRim:"octRim", rotundaRim:"octRim", bridgeKeel:"bridgeKeel", grade:"grade",
  ridgeBankTower:"ridgeBankTower", ridgePavilionBase:"ridgePavilionBase", ridgePavilionUpper:"ridgePavilionUpper", ridgeTowerWing:"ridgeTowerWing",
  ridgeCascadeBase:"ridgeCascadeBase", ridgeCascadeShoulder:"ridgeCascadeShoulder", ridgeCascadeUpper:"ridgeCascadeUpper",
};

function renderSector(sector: RenderSector & { ox: number; oz: number }) {
  const group=new THREE.Group();
  if(!webgl) return group;
  group.position.set(sector.ox-origin.x,(sector.renderBaseY??0)-origin.y,sector.oz-origin.z);
  scene.add(group);
  return group;
}
function activeBands(band: number){
  return [Math.max(0,band-1),Math.min(TOP,band+1)];
}
function renderSlice(y: number){return Math.floor(y/SLICE_HEIGHT);}
function renderShape(shape: string,detailed?: boolean){return detailed===false?coarseShapes[shape]??"":shape;}

function visibleSlices(sector: RenderSector,band: number,slice?: number){
  if(slice===undefined){
    const [first,last]=activeBands(band),groups: RenderSlice[]=[];
    for(let i=first;i<=last;i++){
      if(sector.bands[i].length) groups.push({id:i,boxes:sector.bands[i],bottom:-Infinity,top:Infinity});
    }
    return groups;
  }
  let slices=citySlices.get(sector.bands);
  if(!slices){
    const groups=new Map<number,RenderSlice>();
    for(const level of sector.bands) for(const box of level){
      const id=renderSlice(box.y);
      let group=groups.get(id);
      if(!group) groups.set(id,group={id,boxes:[],bottom:Infinity,top:-Infinity});
      const extent=.5*(box.h+Math.abs(Math.sin(box.roll))*box.w);
      group.bottom=Math.min(group.bottom,box.y-extent);
      group.top=Math.max(group.top,box.y+extent);
      if(box.bridgeFloor) group.boxes.push(...bridgeFloorBoxes(box));
      else group.boxes.push(box);
    }
    slices=[...groups.values()];
    citySlices.set(sector.bands,slices);
  }
  const reach=sector.detailed?6800:1650;
  const bottom=slice*SLICE_HEIGHT-reach,top=(slice+1)*SLICE_HEIGHT+reach;
  return slices.filter(group=>group.top>=bottom && group.bottom<=top);
}
function setWorldAttributes(geometry: THREE.BufferGeometry,attributes: Float32Array){
  const interleaved=new THREE.InstancedInterleavedBuffer(attributes,7);
  geometry.setAttribute("aSurface",new THREE.InterleavedBufferAttribute(interleaved,4,0));
  geometry.setAttribute("aDimensions",new THREE.InterleavedBufferAttribute(interleaved,3,4));
}
const exhaustRotors=new Map<THREE.InstancedMesh,{boxes: WorldBox[]; phases: number[]}>();

function updateExhaustRotors(time: number){
  for(const [mesh,{boxes,phases}] of exhaustRotors){
    const sector=mesh.parent?.parent;
    if(!sector?.visible) continue;
    const values=mesh.instanceMatrix.array;
    let changed=false;
    for(const [i,box] of boxes.entries()){
      const at=i*16;
      const x=sector.position.x+values[at+12]-camera.position.x;
      const y=sector.position.y+values[at+13]-camera.position.y;
      const z=sector.position.z+values[at+14]-camera.position.z;
      if(x*x+y*y+z*z>950*950) continue;
      const roll=exhaustAngle(box.w,time,phases[i]);
      const c=Math.cos(roll),s=Math.sin(roll),yawC=Math.cos(box.angle),yawS=Math.sin(box.angle);
      values[at]=box.w*yawC*c;
      values[at+1]=box.w*s;
      values[at+2]=-box.w*yawS*c;
      values[at+4]=-box.h*yawC*s;
      values[at+5]=box.h*c;
      values[at+6]=box.h*yawS*s;
      changed=true;
    }
    if(changed) mesh.instanceMatrix.needsUpdate=true;
  }
}

function drawBands(sector: RenderSector & { mesh: THREE.Group },band: number,slice?: number){
  const fogFloor=band===TOP && slice!==undefined?RIDGE_Y+SURFACE_DECK-canyonFogRange:-Infinity;
  const groups=visibleSlices(sector,band,slice).filter(group=>group.top>=fogFloor);
  const needed=new Set(groups.map(group=>group.id));
  const loaded=new Set<number>();
  for(const node of [...sector.mesh.children]){
    if(needed.has(node.userData.band)) loaded.add(node.userData.band);
    else removeBand(sector.mesh,node);
  }
  for(const group of groups){
    if(loaded.has(group.id)) continue;
    const node=new THREE.Group();
    node.userData.band=group.id;
    const batches=new Map<string | WorldBox, WorldBox[]>();
    for(const box of group.boxes){
      if(box.y+.5*(box.h+Math.abs(Math.sin(box.roll))*box.w)<fogFloor) continue;
      const shape=renderShape(box.shape,sector.detailed);
      const key=box.floorOpening?box:box.material===MAT.glazing?"glazing:"+shape:shape;
      let batch=batches.get(key);
      if(!batch) batches.set(key,batch=[]);
      batch.push(box);
    }
    for(const boxes of batches.values()){
      const shape=renderShape(boxes[0].shape,sector.detailed);
      const opening=boxes[0].floorOpening;
      const geometry=opening?makeRecessedFloorGeometry(opening):makeGeometry(shape).clone();
      if(!geometry) continue;
      const attributes=new Float32Array(boxes.length*7);
      boxes.forEach((box,index)=>{
        const {w,h,d,material,storey=0,owner=0}=box;
        const variant=surfaceVariation(box,sector.ox??0,sector.oz??0);
        attributes.set([material,storey,owner,variant/250,w,h,d],index*7);
      });
      setWorldAttributes(geometry,attributes);
      const paint=sector.horizon?horizonMaterial:boxes[0].material===MAT.glazing?glazingMaterial:material;
      const mesh=new THREE.InstancedMesh(geometry,paint,boxes.length);
      const baseY=sector.renderBaseY??0;
      const matrices=mesh.instanceMatrix.array;
      const compose=composeMatrices;
      const composed=compose && matrices instanceof Float32Array;
      if(composed) compose(boxes,baseY,matrices);
      boxes.forEach((b,index)=>{
        if(!composed){
          dummy.position.set(b.x,b.y-baseY,b.z);
          dummy.rotation.set(0,b.angle,b.roll,"YXZ");
          dummy.scale.set(b.w,b.h,b.d);
          dummy.updateMatrix();
          mesh.setMatrixAt(index,dummy.matrix);
        }
        mesh.setColorAt(index,color.setHex(b.color));
      });
      mesh.castShadow=boxes[0].material!==MAT.glazing;
      mesh.receiveShadow=mesh.castShadow && !sector.horizon;
      mesh.computeBoundingSphere();
      if(shape==="exhaustRotor"){
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        exhaustRotors.set(mesh,{boxes,phases:boxes.map(box=>surfaceVariation(box,sector.ox??0,sector.oz??0)/250)});
      }
      node.add(mesh);
    }
    sector.mesh.add(node);
  }
}
function removeBand(group: THREE.Group,node: THREE.Object3D){
  group.remove(node);
  for(const mesh of node.children){
    if(!(mesh instanceof THREE.InstancedMesh)) continue;
    exhaustRotors.delete(mesh);
    mesh.geometry.dispose();
    mesh.dispose();
  }
}
function discardSector(sector: { mesh: THREE.Group | null }) {
  if(!webgl || !sector.mesh) return;
  scene.remove(sector.mesh);
  for(const node of [...sector.mesh.children]) removeBand(sector.mesh,node);
}
function resize() {
  const {clientWidth:w,clientHeight:h}=view;
  if (!w || !h || !engine) return;
  camera.aspect=w/h;
  camera.fov=w<h ? 81:73;
  camera.updateProjectionMatrix();
  if(webgl) engine.setPixelRatio(Math.min(devicePixelRatio,1.35)*graphics.scale);
  engine.setSize(w,h,false);
}
function setRenderer(renderer: Renderer,backend: string){
  const previous=engine?.domElement;
  engine=renderer;
  engine.outputColorSpace=THREE.SRGBColorSpace;
  engine.domElement.dataset.backend=backend;
  if(previous?.isConnected) previous.replaceWith(engine.domElement);
  else view.append(engine.domElement);
  resize();
}

async function initializeRenderer(canvasRenderer: () => Renderer){
  window.addEventListener("resize",resize);
  let backup: WebGPURenderer | null=null;
  function showFallback(){
    gpuEngine=backup;
    webgl=backup!==null;
    setRenderer(backup??canvasRenderer(),backup?"webgl2":"canvas");
  }
  if(fallback){
    try{
      await fallback.init();
      backup=fallback;
      fallback.onDeviceLost=()=>{
        backup=null;
        if(gpuEngine===fallback) showFallback();
      };
    }catch(error){console.warn("WebGL2 initialization failed",error);}
  }
  const enableNative=webgl && requested!=="webgl2" && Boolean(navigator.gpu);
  if(backup || !enableNative) showFallback();
  if(webgl) void loadMatrixComposer().then(compose=>{composeMatrices=compose;});

  const useNative=async ()=>{
    const renderer=new WebGPURenderer({antialias:false,logarithmicDepthBuffer:true});
    try{
      await renderer.init();
      if("isWebGPUBackend" in renderer.backend){
        renderer.onDeviceLost=showFallback;
        gpuEngine=renderer;
        webgl=true;
        setRenderer(renderer,"webgpu");
      }else renderer.dispose();
    }catch(error){console.warn("WebGPU initialization failed",error);}
    if(!engine) showFallback();
  };
  if(enableNative){
    if(backup) void useNative();
    else await useNative();
  }
}

export {
  view, webgl, gpuEngine, engine, scene, camera, origin, color, hullMesh, dummy, fogTone, grade, hiddenOwner,
  lightLevel, cityMist, mistTime, cityEdge, fogStrength, layerAir, updateLayerAir, neighboringTier,
  roomClipCenter, roomClipHeading, roomClipSize, nightSky, skyAltitude, spaceMix, enclosedCity,
  loader, material, sky, makeGeometry, vehicle, hull, speeder, composeMatrices, renderSector, renderSlice, renderShape, visibleSlices,
  updateExhaustRotors, drawBands, cityRenderRadius, setWorldAttributes, removeBand, discardSector, resize, initializeRenderer,
};
export type { Renderer };
