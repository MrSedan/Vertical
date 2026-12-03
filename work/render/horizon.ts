import * as THREE from "three/webgpu";
import { lightDevice, worldRadius } from "../game/inhabitants.ts";
import { ORBIT_EDGE } from "../game/orbit.ts";
import { queue, sectors, state, streamX, streamZ } from "../game/play.ts";
import {
  cityRenderRadius, color, discardSector, drawBands, dummy, makeGeometry, material, origin, renderSector, renderSlice,
  scene, setWorldAttributes, visibleSlices, webgl,
} from "./render.ts";
import { moveRenderBoxes } from "./city-streaming.ts";
import { horizonSpires, type Spire } from "./spires.ts";
import { canyonAt, deckAltitude } from "../world/structure.ts";
import { LEVELS, SIZE, TOP } from "../world/world-constants.ts";
import type { HorizontalPoint, Position, WorldBox } from "../world/world-types.ts";
import {
  CITY_FLOOR, MAT, SURFACE_DECK, SURFACE_DEPTH, chunkKey, lerp, levelAt, randomFor,
} from "../world/world.ts";

type Plate = [altitude: number, depth: number, color: number];
type AddHorizonBox = (
  x: number, y: number, z: number, w: number, h: number, d: number,
  color: number, material: number, shape?: string,
) => void;
const horizon: {
  x: number; z: number; seed: string | null; kind: string; boxes: WorldBox[]; visible: boolean;
  sector: { mesh: THREE.Group } | null; pending: HorizontalPoint[];
  tiles: THREE.InstancedMesh | null; plates: Plate[];
}={x:Infinity,z:Infinity,seed:null,kind:"",boxes:[],visible:false,sector:null,pending:[],tiles:null,plates:[]};

let silhouettes: ReturnType<typeof horizonSpires> | null=null;
let pendingQueue: typeof queue | undefined;
let pendingCount=-1,pendingY=Infinity;
const outerStrips=[
  ...[-1,1].map(side=>Array.from({length:5},(_,i)=>({x:i-2,z:side*2}))),
  ...[-1,1].map(side=>Array.from({length:3},(_,i)=>({x:side*2,z:i-1}))),
];
const outerCity=outerStrips.map(()=>({id:"",mesh:null as THREE.Group|null}));
function updateOuterCity(p: Position,band: number,visible: boolean){
  const slice=renderSlice(p.y);
  const x=streamX*SIZE,z=streamZ*SIZE;
  const section=visible?JSON.stringify([state.seed,streamX,streamZ,slice,band]):"";
  for(const [index,stripe] of outerStrips.entries()){
    const current=outerCity[index];
    if(current.id!==section && current.mesh){
      discardSector(current);
      current.mesh=null;
      current.id="";
    }
    if(!visible) continue;
    if(!current.mesh){
      const neighbors=stripe.map(offset=>sectors.get(chunkKey(streamX+offset.x,streamZ+offset.z)));
      if(neighbors.some(sector=>!sector)) continue;
      const boxes=neighbors.flatMap(sector=>sector?visibleSlices(sector,band,slice).flatMap(
        band=>moveRenderBoxes(band.boxes,sector.ox-x,sector.oz-z)
      ):[]);
      const bands=[boxes];
      const data={cx:streamX,cz:streamZ,ox:x,oz:z,bands,detailed:false};
      current.mesh=renderSector(data);
      current.id=section;
      drawBands({...data,mesh:current.mesh},band,slice);
    }
    current.mesh.position.set(x-origin.x,-origin.y,z-origin.z);
  }
}

function updateHorizon(p: Position){
  const band=levelAt(p.y);
  const visible=p.y<ORBIT_EDGE && Number.isFinite(streamX) && Number.isFinite(streamZ);
  const surface=band===TOP;
  const section=surface?null:canyonAt(p.y);
  const kind=surface?"surface":band+"/"+(section?.index??"base");
  horizon.visible=visible;
  if(webgl) updateOuterCity(p,band,visible);
  if(horizon.sector) horizon.sector.mesh.visible=visible;
  if(horizon.tiles) horizon.tiles.visible=visible;
  if(silhouettes) silhouettes.visible=visible;
  if(!visible) return;
  if(horizon.x!==streamX || horizon.z!==streamZ || horizon.seed!==state.seed || horizon.kind!==kind){
    if(horizon.sector) discardSector(horizon.sector);
    if(silhouettes){
      silhouettes.removeFromParent();
      silhouettes.geometry.dispose();
      silhouettes=null;
    }
    const cx=streamX,cz=streamZ;
    const radius=webgl?cityRenderRadius:worldRadius;
    const seam=(radius+.5)*SIZE;
    const y=LEVELS[TOP].y+SURFACE_DECK;
    const floor=section?.y??(band===0?CITY_FLOOR:LEVELS[band].y+SURFACE_DECK);
    const roof=surface?0:section?.top??LEVELS[band].y+deckAltitude(band,0)-32;
    const tint=band<=2?0x4d4644:0x485660;
    const plates: Plate[]=surface?[[y-SURFACE_DEPTH/2,SURFACE_DEPTH,0x646e73]]:[[floor-16,32,tint],[roof+24,48,tint]];
    const boxes: WorldBox[]=[],reach=surface?(lightDevice?10:13):radius+3;
    const range=surface?10200:(reach+.5)*SIZE;
    const add: AddHorizonBox=(x,h,z,w,height,d,color,material,shape="")=>
      boxes.push({x,y:h,z,w,h:height,d,color,material,shape,angle:0,roll:0,storey:0});
    for(const [altitude,depth,color] of plates) for(const side of [-1,1]){
      add(side*(range+seam)/2,altitude,0,range-seam,depth,range*2,color,MAT.concrete,"surfacePanel");
      add(0,altitude,side*(range+seam)/2,seam*2,depth,range-seam,color,MAT.concrete,"surfacePanel");
    }
    const spires: Spire[]=[];
    if(surface) buildDistantSurface(add,cx,cz,y,reach,radius,spires);
    else buildDistantDecks(add,cx,cz,band,kind,floor,roof,tint,reach,radius);
    horizon.x=cx;
    horizon.z=cz;
    horizon.seed=state.seed;
    horizon.kind=kind;
    horizon.boxes=boxes;
    horizon.plates=plates;
    pendingCount=-1;
    if(webgl){
      const data={cx,cz,ox:cx*SIZE,oz:cz*SIZE,horizon:true,bands:LEVELS.map((_,i)=>i===band?boxes:[])};
      const sector={...data,mesh:renderSector(data)};
      drawBands(sector,band);
      horizon.sector=sector;
      if(spires.length){
        silhouettes=horizonSpires(spires);
        sector.mesh.add(silhouettes);
      }
    }
  }
  if(pendingQueue!==queue || pendingCount!==queue.length || pendingY!==origin.y){
    pendingQueue=queue;
    pendingCount=queue.length;
    pendingY=origin.y;
    horizon.pending=queue.filter(tile=>!sectors.has(chunkKey(tile.x,tile.z))
      && (!webgl || Math.max(Math.abs(tile.x-streamX),Math.abs(tile.z-streamZ))<=cityRenderRadius));
    if(webgl) drawPendingDecks();
  }
  if(horizon.sector) horizon.sector.mesh.position.set(horizon.x*SIZE-origin.x,-origin.y,horizon.z*SIZE-origin.z);
}

function buildDistantSurface(add: AddHorizonBox,cx: number,cz: number,y: number,reach: number,near: number,spires: Spire[]){
  for(let dz=-reach;dz<=reach;dz++) for(let dx=-reach;dx<=reach;dx++){
    const radius=Math.max(Math.abs(dx),Math.abs(dz));
    if(radius<=near) continue;
    const r=randomFor(state.seed,cx+dx,cz+dz,"distant-city");
    const number=radius<=near+2?7:5;
    const billboard=webgl && radius>near+3;
    for(const side of [-1,1]){
      const base=lerp(15,42,r());
      const offset=lerp(-38,38,r());
      if(!billboard) add(dx*SIZE+side*111,y+base*.5,dz*SIZE+offset,188,base,279,
        side<0?0x56616a:0x706d67,MAT.panel,radius>near+2?"":"industrialShell");
    }
    for(let i=0;i<number;i++){
      const px=dx*SIZE+lerp(-148,148,r()),pz=dz*SIZE+lerp(-148,148,r());
      const wide=r()>.62;
      const w=lerp(36,wide?127:84,r()),d=lerp(34,wide?108:79,r());
      const h=lerp(27,wide?165:360,r()**1.35);
      const tint=[0x69717d,0x5d7884,0x797471,0x5b6673][Math.floor(r()*4)];
      const crown=r()>.67;
      if(billboard) spires.push([px,y+h/2,pz,Math.max(w,d),h,.68+((tint>>16)&255)/255]);
      else add(px,y+h/2,pz,w,h,d,tint,MAT.tower,radius>near+3?"":crown?"civicShell":"facadePier");
      if(radius<=near+3 && r()>.44){
        add(px,y+h+8,pz,w*.70,20,d*.71,tint,MAT.steel,"towerShoulder");
        add(px,y+h+19,pz,w*.08,14,d*.1,0x899db0,MAT.steel,"spireCrown");
      }
    }
  }
}

function buildDistantDecks(add: AddHorizonBox,cx: number,cz: number,band: number,kind: string,floor: number,roof: number,tint: number,reach: number,near: number){
  const level=LEVELS[band];
  for(let dz=-reach;dz<=reach;dz++) for(let dx=-reach;dx<=reach;dx++){
    if(Math.max(Math.abs(dx),Math.abs(dz))<=near) continue;
    const r=randomFor(state.seed,cx+dx,cz+dz,"distant-deck/"+kind);
    for(const side of [-1,1]){
      const x=dx*SIZE+side*lerp(106,160,r()),z=dz*SIZE+lerp(-123,123,r());
      const bottom=floor+lerp(0,.27,r())*(roof-floor),height=roof-bottom;
      add(x,bottom+height/2,z,lerp(103,173,r()),height,lerp(157,274,r()),tint,MAT.steel);
      const h=lerp(85,184,r());
      add(x+side*21,floor+h/2,z+57,lerp(74,114,r()),h,lerp(73,121,r()),level.wall,MAT.tower);
    }
    if(r()<.45){
      const y=lerp(floor+60,roof-30,r());
      add(dx*SIZE,y,dz*SIZE,217,lerp(9,24,r()),23,tint,MAT.steel,"bridgeKeel");
    }
  }
}

function drawPendingDecks(){
  if(!horizon.pending.length){
    if(horizon.tiles) horizon.tiles.count=0;
    return;
  }
  if(!horizon.tiles){
    const geometry=makeGeometry("surfacePanel").clone(),size=2*(worldRadius*2+1)**2;
    const attributes=new Float32Array(size*7);
    for(let i=0;i<size;i++) attributes.set([MAT.concrete,0,0,.45,SIZE,1,SIZE],i*7);
    setWorldAttributes(geometry,attributes);
    horizon.tiles=new THREE.InstancedMesh(geometry,material,size);
    horizon.tiles.frustumCulled=false;
    scene.add(horizon.tiles);
  }
  const tiles=horizon.tiles;
  tiles.count=0;
  dummy.rotation.set(0,0,0);
  for(const [y,depth,tint] of horizon.plates){
    dummy.scale.set(SIZE,depth,SIZE);
    for(const entry of horizon.pending){
      dummy.position.set(entry.x*SIZE-origin.x,y-origin.y,entry.z*SIZE-origin.z);
      dummy.updateMatrix();
      tiles.setMatrixAt(tiles.count,dummy.matrix);
      tiles.setColorAt(tiles.count,color.setHex(tint));
      tiles.count++;
    }
  }
  if(tiles.count){
    tiles.instanceMatrix.needsUpdate=true;
    if(tiles.instanceColor) tiles.instanceColor.needsUpdate=true;
  }
}

export { horizon, updateHorizon };
