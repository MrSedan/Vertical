import walkSheet from "../assets/RESIDENTS.webp" with { type: "file" };
import * as THREE from "three/webgpu";
import type { DistrictStreet, HorizontalPoint, Position, WalkerPath } from "../world/world-types.ts";
import { interior, roomContainsWalker } from "./interiors.ts";
import { nearbyStationDeck } from "./orbit.ts";
import { collision, orbitViewActive, sectors, state, streamX, streamZ, surface } from "./play.ts";
import { createSkylanes } from "../render/skylanes.ts";
import { graphics } from "../ui/preferences.ts";
import {
  camera, composeMatrices, fogTone, hullMesh, loader, makeGeometry, neighboringTier, origin, scene, webgl,
} from "../render/render.ts";
import { residentGeometry, residentParts, residentProfiles, residentSprite, residentSpriteCell, residentWalkSurface, type ResidentPose } from "./residents.ts";
import { galleryAt } from "../world/shafts.ts";
import { atriumCell, canyonAt } from "../world/structure.ts";
import { activePowerBolts } from "../world/themed-districts.ts";
import { streetCircuit } from "../world/layout.ts";
import { LEVELS, RIDGE_Y, SIZE, TOP } from "../world/world-constants.ts";
import {
  THEMED_LEVELS, chunkCoord, chunkKey, hash, levelAt, randomFor, shaftIn, themedAltitude, themedAt,
} from "../world/world.ts";

type Pedestrian = Position & { yaw: number; dist: number; phase: number; kind: number; pose: ResidentPose };
type Car = Position & { yaw: number; dist: number; kind: number; tint: number };
type Flame = Position & { w: number; h: number; d: number; yaw: number; roll: number };

const deviceMemory=(navigator as Navigator & { deviceMemory?: number }).deviceMemory;
const lightDevice=(navigator.hardwareConcurrency||6)<=4 || (deviceMemory||8)<=4 || matchMedia("(pointer:coarse)").matches;
const walkerLimit=lightDevice?24:42;
const detailedWalkers=lightDevice?5:9;
const trafficLimit=lightDevice?102:192;
const worldRadius=lightDevice?3:4;
let pedestrians: Pedestrian[]=[], flowingTraffic: Car[]=[];
const fireFlames: Flame[]=[];
const flameTongues=[
  [0,0,1.08,1.30,.88],
  [-.33,.06,.65,.89,.58],
  [.32,.15,.55,.72,.49],
];
let powerBolts: ReturnType<typeof activePowerBolts>=[];
const powerMeshes=webgl?new THREE.InstancedMesh(hullMesh,new THREE.MeshBasicMaterial({color:0xffffff}),256):null;
if(powerMeshes){
  powerMeshes.count=0;
  powerMeshes.frustumCulled=false;
  scene.add(powerMeshes);
}
const trousers=new THREE.Color(0xe4eadf);

const turnMatrix=new THREE.Object3D();
const runnerBatches: THREE.InstancedMesh[][]=[];
const distantWalkers: THREE.Sprite[]=[];
const walkerMaterials: THREE.SpriteMaterial[][]=[];
let nextWalkUpdate=0, walkerBand=-1, walkerRoom: typeof interior=null, walkOriginX=Infinity, walkOriginZ=Infinity;
let flameBatch: THREE.InstancedMesh | undefined;
const trafficBatches: THREE.InstancedMesh[]=[];
let trafficLights: THREE.InstancedMesh | undefined;
const trafficClasses=[
  {shape:"courier",w:1.75,h:.88,d:3.85,paint:[0x70beaf,0xe27061,0x8094cc]},
  {shape:"speeder",w:2.85,h:1.38,d:4.7,paint:[0xf2ba62,0x70a4ad,0xd78b55]},
  {shape:"shuttle",w:3.95,h:2.14,d:7.7,paint:[0xe5e1cd,0x82bdc1,0xaebbcd]},
  {shape:"liner",w:4.75,h:3.08,d:10.1,paint:[0x9eaed3,0xe3aa74,0x9ec8bb]},
  {shape:"freighter",w:6.25,h:3.68,d:11.5,paint:[0xad9b77,0x899eac,0x996c5f]}
];
const trafficKinds=[0,1,1,1,2,2,3,4];
const airLanes=[
  {y:24,north:true,offset:-15,speed:30},
  {y:35,north:true,offset:0,speed:-33},
  {y:47,north:true,offset:15,speed:34},
  {y:60,north:false,offset:-15,speed:-29},
  {y:73,north:false,offset:0,speed:34},
  {y:88,north:false,offset:15,speed:-31}
];
const trafficPeriod=960;
const trafficQueue=480;
const trafficDistance=trafficPeriod-trafficQueue*2/3;
const trafficSpacing=45;
const wrap=(n: number,length: number)=>((n%length)+length)%length;
const walkerYaw=(dx: number,dz: number)=>Math.atan2(dx,dz);
const walkerSprite=(person: Pedestrian,x: number,z: number)=>wrap(Math.round((person.yaw-Math.atan2(x-person.x,z-person.z))*4/Math.PI),8);

function preparePeople() {
  if(!webgl) return;
  const surface=new THREE.MeshLambertMaterial({vertexColors:true});
  for(let kind=0;kind<residentProfiles.length;kind++){
    const poses=[];
    for(let phase=0;phase<=8;phase++){
      const geometry=residentGeometry(residentParts(kind,phase,phase===8?"rest":"walk"));
      const batch=new THREE.InstancedMesh(geometry,surface,detailedWalkers+6);
      batch.frustumCulled=false;
      batch.count=0;
      scene.add(batch);
      poses.push(batch);
    }
    runnerBatches.push(poses);
  }
  const firePaint=new THREE.MeshBasicMaterial({vertexColors:true});
  flameBatch=new THREE.InstancedMesh(makeGeometry("campfireFlame"),firePaint,32*flameTongues.length);
  flameBatch.frustumCulled=false;
  flameBatch.count=0;
  scene.add(flameBatch);
  const atlas=loader.load(walkSheet);
  atlas.colorSpace=THREE.SRGBColorSpace;
  const {width,height,pixelsPerUnit,columns,rows,phases,directions}=residentSprite;
  for(let kind=0;kind<residentProfiles.length;kind++){
    const materials: THREE.SpriteMaterial[]=[];
    for(let phase=0;phase<phases;phase+=2) for(let direction=0;direction<directions;direction++){
      const {column,row}=residentSpriteCell(kind,phase,direction);
      const frame=atlas.clone();
      frame.repeat.set(1/(columns*directions),1/(rows*phases));
      frame.offset.set(column/(columns*directions),1-(row+1)/(rows*phases));
      materials.push(new THREE.SpriteMaterial({map:frame,transparent:true,alphaTest:.16}));
    }
    walkerMaterials.push(materials);
  }
  for(let i=0;i<walkerLimit;i++) {
    const sprite=new THREE.Sprite(walkerMaterials[0][0]);
    if(!sprite.geometry.hasAttribute("normal")){
      sprite.geometry.setAttribute("normal",new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1,0,0,1],3));
    }
    sprite.scale.set(width/pixelsPerUnit,height/pixelsPerUnit,1);
    sprite.visible=false;
    scene.add(sprite);
    distantWalkers.push(sprite);
  }
}
function prepareTraffic(){
  if(!webgl) return;
  const paint=new THREE.MeshBasicMaterial({vertexColors:true});
  for(const type of trafficClasses){
    const batch=new THREE.InstancedMesh(makeGeometry(type.shape),paint,trafficLimit);
    batch.frustumCulled=false;
    batch.count=0;
    trafficBatches.push(batch);
    scene.add(batch);
  }
  trafficLights=new THREE.InstancedMesh(hullMesh,new THREE.MeshBasicMaterial(),trafficLimit*4);
  trafficLights.frustumCulled=false;
  trafficLights.count=0;
  scene.add(trafficLights);
}
preparePeople();
prepareTraffic();

const skylanes=webgl?createSkylanes(makeGeometry("speeder")):null;
if(skylanes) scene.add(skylanes.group);
let laneAnchor: Position | undefined;
let laneCircuit: ReturnType<typeof streetCircuit> | undefined;
let laneSeed="";

function updateSkylanes(now: number,p: Position,band: number){
  if(!skylanes) return false;
  const canyon=canyonAt(p.y);
  const y=band===TOP && p.y>RIDGE_Y+10 && p.y<RIDGE_Y+850?RIDGE_Y:canyon?.y;
  const visible=!interior && !orbitViewActive && y!==undefined;
  if(!visible){skylanes.group.visible=false;return false;}
  if(y<RIDGE_Y){
    const cx=chunkCoord(p.x),cz=chunkCoord(p.z);
    if(!laneAnchor || laneAnchor.y!==y || laneSeed!==state.seed || !laneCircuit ||
      cx<laneCircuit.west || cx>laneCircuit.east || cz<laneCircuit.north || cz>laneCircuit.south){
      laneCircuit=streetCircuit(state.seed,cx,cz);
      laneSeed=state.seed;
      laneAnchor={x:laneCircuit.west*SIZE,y,z:laneCircuit.north*SIZE};
    }
  }else if(!laneAnchor || laneAnchor.y!==y || Math.abs(p.x-laneAnchor.x)>SIZE*.70){
    laneAnchor={x:chunkCoord(p.x)*SIZE,y,z:chunkCoord(p.z)*SIZE};
  }else if(Math.abs(p.z-laneAnchor.z)>SIZE*3.65){
    laneAnchor={...laneAnchor,z:laneAnchor.z+Math.sign(p.z-laneAnchor.z)*SIZE*7};
  }
  skylanes.update(state.seed,laneAnchor,now,origin,composeMatrices);
  return true;
}

const districtPedestrians: Partial<Record<DistrictStreet["program"], [number, number[]]>>={buried:[17,[0,1]],service:[24,[1,4]],repair:[24,[1,3,4]],closed:[19,[1,2,4]],
  market:[10,[0,2,3,5]],canyon:[14,[2,3,4]],housing:[28,[0,2,3,5]],diplomatic:[62,[2,4,5]],leisure:[10,[2,3,4,5]]};
function makeWalkers(sector: NonNullable<ReturnType<typeof sectors.get>>,band: number,seed: string,
    gallery: ReturnType<typeof galleryAt>,themeY?: number){
  const paths: WalkerPath[]=[];
  const r=randomFor(seed,sector.cx,sector.cz,"pedestrians-"+band);
  const mark=(points: (HorizontalPoint & { y?: number })[],spacing: number,profiles: number[] | null=null)=>{
    let length=0;
    const segments=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      const dx=b.x-a.x,dz=b.z-a.z;
      const distance=Math.hypot(dx,dz);
      if(distance<.35) continue;
      const start=length;
      length+=distance;
      segments.push({x:sector.ox+a.x,z:sector.oz+a.z,y:a.y===undefined?undefined:LEVELS[band].y+a.y,
        start,dx:dx/distance,dy:a.y===undefined || b.y===undefined?0:(b.y-a.y)/distance,dz:dz/distance,end:length});
    }
    const count=Math.floor(length/spacing);
    const start=r();
    for(let i=0;i<count;i++){
      const kind=profiles?profiles[Math.floor(r()*profiles.length)]:band===0?Math.floor(r()*2):2+Math.floor(r()*4);
      paths.push({segments,length,offset:(i+start)*2*length/count,speed:(kind===1?.71:1.04)+r()*.62,kind});
    }
  };
  const path=(x: number,z: number,endX: number,endZ: number,spacing: number)=>mark([{x,z},{x:endX,z:endZ}],spacing);
  if(gallery){
    for(const s of [-1,1]) for(const d of [-1,1]){
      const z=gallery.shaft.z+d*7;
      path(s*60,z,s*128,z,18);
    }
    return paths;
  }
  if(themeY!==undefined){
    for(const {a,b,band:layer,program} of sector.districtStreets??[]){
      if(layer!==band || Math.abs(LEVELS[band].y+a.y-themeY)>62) continue;
      const [spacing,kinds]=districtPedestrians[program]??(band<=2?[18,[0,1,4]]:[band>=4?48:32,[2,3,5]]);
      mark([a,b],spacing,kinds);
    }
    return paths;
  }
  const plan=sector.plans[band];
  for(const {a,b} of plan.segments) mark([a,b],band<2?13:18);
  const {dock}=plan;
  path(dock.x-13,dock.z-11,dock.x+14,dock.z-11,13);
  if(plan.complex){
    const c=plan.complex;
    for(const offset of [-8,8]){
      if(c.axis==="x") path(c.join*-113,offset,c.join*217,offset,20);
      else path(offset,c.join*-113,offset,c.join*217,20);
    }
    return paths;
  }
  for(const place of sector.places){
    if(place.level!==band || place.cx===undefined || place.cz===undefined) continue;
    const x=place.cx-sector.ox,z=place.cz-sector.oz;
    const side=Math.sign(x);
    for(const row of [-16,0,16]) path(side*50,z+row,x+side*49,z+row,15);
  }
  return paths;
}
function visibleWalkers(p: Position,now: number){
  const limit=lightDevice?83:125,bodies: Pedestrian[]=[];
  const heading=state.yaw+(interior?.building.heading??0);
  const forwardX=-Math.sin(heading),forwardZ=-Math.cos(heading);
  const addWalker=(route: WalkerPath,h: number)=>{
    const time=now+route.offset;
    const cycle=wrap(now*route.speed+route.offset,route.length*2);
    const dir=cycle<route.length?1:-1;
    const travel=dir===1?cycle:route.length*2-cycle;
    const segment=route.segments.find(section=>travel<=section.end)??route.segments[route.segments.length-1];
    const offset=travel-segment.start;
    const x=segment.x+segment.dx*offset,z=segment.z+segment.dz*offset;
    const height=(segment.y??h)+segment.dy*offset;
    const dist=Math.hypot(x-p.x,z-p.z,height-p.y);
    if(dist>limit || dist<1.6 || (x-p.x)*forwardX+(z-p.z)*forwardZ < -12) return;
    if(interior && roomContainsWalker(x,z)) return;
    const y=residentWalkSurface(x,z,height,route.kind,surface,collision);
    if(y===null) return;
    const phase=Math.floor(wrap(time*route.speed*6.5,8));
    bodies.push({x,y:y+.045,z,yaw:walkerYaw(dir*segment.dx,dir*segment.dz),dist,phase,kind:route.kind,pose:"walk"});
  };
  if(orbitViewActive){
    const station=nearbyStationDeck(p);
    if(station) for(const route of station.walkers) addWalker(route,station.y);
    return bodies.sort((a,b)=>a.dist-b.dist);
  }
  const band=levelAt(p.y);
  const gallery=galleryAt(state.seed,p);
  const theme=themedAt(p.y);
  const canyon=canyonAt(p.y);
  const bridge=canyon && canyon.y+canyon.span*.70;
  const localTheme=theme?.district || theme?.id==="leisure"
    ?{id:theme.id,y:theme.bridge??themedAltitude(theme)}
    :canyon && bridge && Math.abs(bridge-p.y)<76?{id:"canyon-bridge-"+canyon.index,y:bridge}:null;
  const h=gallery?.y??localTheme?.y??LEVELS[band].y;
  if(Math.abs(p.y-h)>(localTheme?69:46)) return [];
  const cx=chunkCoord(p.x),cz=chunkCoord(p.z);
  for(let qx=cx-1;qx<=cx+1;qx++) for(let qz=cz-1;qz<=cz+1;qz++){
    if(Math.abs(p.x-qx*SIZE)>SIZE/2+limit || Math.abs(p.z-qz*SIZE)>SIZE/2+limit) continue;
    const sector=sectors.get(chunkKey(qx,qz));
    if(!sector?.detailed || (gallery && (qx!==gallery.cx || qz!==gallery.cz))) continue;
    sector.walkers??={};
    const pathKey=gallery?LEVELS.length+gallery.band*3+gallery.floor:localTheme?.id??band;
    const routes=sector.walkers[pathKey]??=makeWalkers(sector,band,state.seed,gallery,localTheme?.y);
    for(const route of routes) addWalker(route,h);
  }
  if(band===0 && !gallery){
    for(const sector of sectors.values()) for(const [i,fire] of sector.fires.entries()){
      const x=sector.ox+fire.x+(i%2?3:-2.3),z=sector.oz+fire.z+3.1;
      const dist=Math.hypot(x-p.x,z-p.z,p.y);
      if(dist>48 || (interior && roomContainsWalker(x,z))) continue;
      bodies.push({x,y:.22,z,yaw:i%2?1.57:-.71,dist,kind:i%2,phase:0,pose:"rest"});
    }
  }
  return bodies.sort((a,b)=>a.dist-b.dist).slice(0,walkerLimit);
}
function trafficPosition(phase: number){
  const cycle=Math.floor(phase/trafficPeriod), offset=wrap(phase,trafficPeriod);
  return cycle*trafficDistance+Math.min(offset,trafficQueue)/3+Math.max(0,offset-trafficQueue);
}
function trafficPhase(position: number){
  const cycle=Math.floor(position/trafficDistance),offset=wrap(position,trafficDistance);
  return cycle*trafficPeriod+Math.min(offset,trafficQueue/3)*3+Math.max(0,offset-trafficQueue/3);
}
function visibleCars(p: Position,now: number){
  const theme=themedAt(p.y);
  const canyon=canyonAt(p.y);
  if(canyon && p.y>canyon.y+canyon.span*.23 && p.y<canyon.top-45) return canyonTraffic(p,now,canyon);
  if(theme?.district==="canyon") return canyonTraffic(p,now,{y:themedAltitude(theme),span:0,band:theme.band,index:theme.index});
  if(p.y>RIDGE_Y+73 && p.y<RIDGE_Y+420) return canyonTraffic(p,now,{y:RIDGE_Y,span:274,band:TOP,index:0});
  const max=lightDevice?650:910;
  const heading=state.yaw+(interior?.building.heading??0);
  const forwardX=-Math.sin(heading),forwardZ=-Math.cos(heading);
  const band=levelAt(p.y);
  const cars=[];
  for(let layer=Math.max(0,band-1);layer<=Math.min(TOP,band+1);layer++){
    for(const [id,lane] of airLanes.entries()){
      const y=LEVELS[layer].y+lane.y;
      if(Math.abs(y-p.y)>245) continue;
      const along=lane.north?p.z:p.x,lateral=lane.north?p.x:p.z;
      const center=chunkCoord(lateral-SIZE/2);
      const dir=Math.sign(lane.speed);
      for(let i=center-2;i<=center+2;i++){
        const line=(i+.5)*SIZE+lane.offset;
        const across=Math.abs(line-lateral);
        if(across>max) continue;
        const key=hash(state.seed+"/air/"+layer+"/"+lane.north+"/"+i);
        const start=(key%trafficDistance)-trafficDistance*.4;
        const time=now*Math.abs(lane.speed)+id*9;
        const reach=Math.sqrt(max**2-across**2);
        const first=Math.ceil((trafficPhase(dir*along-reach-start)-time)/trafficSpacing);
        const last=Math.floor((trafficPhase(dir*along+reach-start)-time)/trafficSpacing);
        for(let slot=first;slot<=last;slot++){
          const way=dir*(trafficPosition(slot*trafficSpacing+time)+start);
          const curve=way*.0065+key%11;
          const side=line+2.6*Math.sin(curve);
          const x=lane.north?side:way,z=lane.north?way:side;
          const dx=x-p.x,dz=z-p.z;
          const dist=Math.hypot(dx,y-p.y,dz);
          if(dist<8 || dist>max) continue;
          const ahead=dx*forwardX+dz*forwardZ;
          if(ahead<-160 && dist>205) continue;
          const heading=.0169*Math.cos(curve);
          const yaw=Math.atan2(dir*(lane.north?heading:1),dir*(lane.north?1:heading));
          const variant=hash(key+"/"+id+"/"+slot);
          const kind=trafficKinds[variant%trafficKinds.length];
          const type=trafficClasses[kind];
          cars.push({x,y,z,dist,yaw,kind,tint:type.paint[(variant>>>6)%type.paint.length],priority:dist-Math.max(0,ahead)*.31});
        }
      }
    }
  }
  return cars.sort((a,b)=>a.priority-b.priority).slice(0,webgl?trafficLimit:62);
}
function canyonTraffic(p: Position,now: number,{y:altitude,span,band,index}: {y: number; span: number; band: number; index: number}){
  const cars=[];
  const near=chunkCoord(p.x);
  const jets=span?[
    {x:-22,y:span*.49,speed:62,space:86,kinds:[0,1,1,2]},
    {x:23,y:span*.54,speed:-56,space:101,kinds:[1,2,2,3]},
    {x:37,y:span*.62,speed:-24,space:119,kinds:[0,1,2]},
    {x:1,y:span*.43,speed:19,space:188,kinds:[3,4,4]}
  ]:[
    {x:-25,y:-33,speed:45,space:51,kinds:[0,1,1,2]},
    {x:23,y:32,speed:-28,space:68,kinds:[1,2,3]},
    {x:1,y:-104,speed:-17,space:118,kinds:[3,4,4]}
  ];
  for(let cx=near-1;cx<=near+1;cx++) for(const [lane,jet] of jets.entries()){
    const flow=now*jet.speed+hash(state.seed+"/canyon-lane/"+band+"/"+index+"/"+cx+"/"+lane)%701;
    const first=Math.floor((p.z-740-flow)/jet.space),last=Math.ceil((p.z+740-flow)/jet.space);
    for(let id=first;id<=last;id++){
      const z=flow+id*jet.space;
      const cz=chunkCoord(z);
      if(!span && (shaftIn(state.seed,cx,cz) || atriumCell(state.seed,cx,cz,band,index))) continue;
      const turn=z*.008+cx*.93+lane;
      const x=cx*SIZE+jet.x+Math.sin(turn)*8.5,y=altitude+jet.y;
      const dist=Math.hypot(x-p.x,y-p.y,z-p.z);
      if(dist<8 || dist>810) continue;
      const variant=hash(state.seed+"/canyon/"+cx+"/"+lane+"/"+id);
      const kind=jet.kinds[variant%jet.kinds.length],type=trafficClasses[kind];
      if(collision(x,z,y-type.h/2,y+type.h/2,type.w*.5)) continue;
      const sign=Math.sign(jet.speed);
      cars.push({x,y,z,kind,dist,yaw:Math.atan2(sign*.068*Math.cos(turn),sign),
        tint:type.paint[(variant>>>6)%type.paint.length]});
    }
  }
  return cars.sort((a,b)=>a.dist-b.dist).slice(0,trafficLimit);
}
function inhabit(now: number,p: Position){
  const band=levelAt(p.y);
  if(now>=nextWalkUpdate || band!==walkerBand || walkerRoom!==interior || walkOriginX!==streamX || walkOriginZ!==streamZ){
    pedestrians=visibleWalkers(p,now);
    walkerBand=band;
    walkerRoom=interior;
    walkOriginX=streamX;
    walkOriginZ=streamZ;
    nextWalkUpdate=now+(lightDevice?.067:.043);
  }
  const skylanesVisible=updateSkylanes(now,p,band);
  flowingTraffic=orbitViewActive || skylanesVisible?[]:visibleCars(p,now);
  fireFlames.length=0;
  if(band===0 && p.y<63){
    for(const sector of sectors.values()) for(const fire of sector.fires){
      const x=fire.x+sector.ox,z=fire.z+sector.oz;
      if(Math.hypot(x-p.x,z-p.z)>105) continue;
      const heading=x*.83+z*.37,sin=Math.sin(heading),cos=Math.cos(heading);
      for(const [index,[dx,dz,w,height,d]] of flameTongues.entries()){
        const phase=heading+index*2.39,yaw=heading+index*2.1;
        const h=height*(1+.21*Math.sin(now*9.5+phase)+.12*Math.sin(now*16.7-phase));
        const roll=.23*Math.sin(now*6.4+phase);
        const lean=Math.sin(roll)*h/2;
        fireFlames.push({x:x+dx*cos+dz*sin-lean*Math.cos(yaw),y:.94+Math.cos(roll)*h/2,
          z:z+dz*cos-dx*sin+lean*Math.sin(yaw),w,h,d,yaw,roll});
      }
    }
  }
  const powerLevel=THEMED_LEVELS.find(level=>level.id==="power");
  powerBolts=powerLevel && Math.abs(themedAltitude(powerLevel)-p.y)<1100?activePowerBolts(p,now,sectors).slice(0,256):[];
  if(!powerMeshes || !trafficLights) return;
  powerMeshes.count=powerBolts.length;
  for(const [i,bolt] of powerBolts.entries()){
    turnMatrix.position.set(bolt.x-origin.x,bolt.y-origin.y,bolt.z-origin.z);
    turnMatrix.rotation.set(0,bolt.yaw,bolt.roll,"YXZ");
    turnMatrix.scale.set(.87,bolt.h,.87);
    turnMatrix.updateMatrix();
    powerMeshes.setMatrixAt(i,turnMatrix.matrix);
    powerMeshes.setColorAt(i,trousers.setHex(bolt.color));
  }
  if(powerMeshes.count){
    powerMeshes.instanceMatrix.needsUpdate=true;
    if(powerMeshes.instanceColor) powerMeshes.instanceColor.needsUpdate=true;
  }
  for(const poses of runnerBatches) for(const batch of poses) batch.count=0;
  distantWalkers.forEach(item=>{item.visible=false;});
  let near=0,distant=0;
  turnMatrix.scale.set(1,1,1);
  for(const person of pedestrians){
    if(person.pose!=="rest" && (near>=detailedWalkers || person.dist>(lightDevice?25:43))){
      const sprite=distantWalkers[distant++];
      const direction=walkerSprite(person,camera.position.x+origin.x,camera.position.z+origin.z);
      sprite.material=walkerMaterials[person.kind][Math.floor(person.phase/2)*residentSprite.directions+direction];
      sprite.position.set(person.x-origin.x,person.y-origin.y+(residentSprite.ground-residentSprite.height/2)/residentSprite.pixelsPerUnit,person.z-origin.z);
      sprite.visible=Boolean(sprite.material.map?.image);
      continue;
    }
    const batch=runnerBatches[person.kind][person.pose==="rest"?8:person.phase];
    turnMatrix.position.set(person.x-origin.x,person.y-origin.y,person.z-origin.z);
    turnMatrix.rotation.set(0,person.yaw,0);
    turnMatrix.updateMatrix();
    batch.setMatrixAt(batch.count++,turnMatrix.matrix);
    if(person.pose!=="rest") near++;
  }
  for(const poses of runnerBatches) for(const batch of poses){
    if(batch.count) batch.instanceMatrix.needsUpdate=true;
  }
  if(flameBatch){
    flameBatch.count=Math.min(flameBatch.instanceMatrix.count,fireFlames.length);
    for(let i=0;i<flameBatch.count;i++){
      const {x,y,z,w,h,d,yaw,roll}=fireFlames[i];
      turnMatrix.rotation.set(0,yaw,roll,"YXZ");
      turnMatrix.scale.set(w,h,d);
      turnMatrix.position.set(x-origin.x,y-origin.y,z-origin.z);
      turnMatrix.updateMatrix();
      flameBatch.setMatrixAt(i,turnMatrix.matrix);
    }
    if(flameBatch.count) flameBatch.instanceMatrix.needsUpdate=true;
  }
  turnMatrix.rotation.set(0,0,0);
  for(const batch of trafficBatches) batch.count=0;
  trafficLights.count=0;
  for(const data of flowingTraffic){
    const type=trafficClasses[data.kind],batch=trafficBatches[data.kind];
    const x=data.x-origin.x,y=data.y-origin.y,z=data.z-origin.z;
    turnMatrix.position.set(x,y,z);
    turnMatrix.rotation.y=data.yaw;
    turnMatrix.scale.set(type.w,type.h,type.d);
    turnMatrix.updateMatrix();
    const slot=batch.count++;
    batch.setMatrixAt(slot,turnMatrix.matrix);
    const tier=neighboringTier(y,data.dist);
    const haze=1-Math.exp(-(data.dist*.00055+tier*.97)*graphics.fog);
    const shade=1-tier*.56;
    batch.setColorAt(slot,trousers.setHex(data.tint).lerp(fogTone,haze).multiplyScalar(shade));
    const sin=Math.sin(data.yaw),cos=Math.cos(data.yaw);
    for(const end of [-1,1]){
      const head=end>0;
      const span=(data.dist>430?[0]:[-1,1]);
      for(const side of span){
        const width=side*type.w*(head?.16:.23),depth=end*type.d*.505;
        turnMatrix.position.set(x+depth*sin+width*cos,y-.085*type.h,z+depth*cos-width*sin);
        turnMatrix.scale.set((side?.14:.43)*type.w,.13*type.h,.16);
        turnMatrix.updateMatrix();
        const light=trafficLights.count++;
        trafficLights.setMatrixAt(light,turnMatrix.matrix);
        trafficLights.setColorAt(light,trousers.setHex(head?0xadf6ff:0xff785c).lerp(fogTone,haze*.72).multiplyScalar(shade));
      }
    }
  }
  for(const batch of [...trafficBatches,trafficLights]){
    if(!batch.count) continue;
    batch.instanceMatrix.needsUpdate=true;
    if(batch.instanceColor) batch.instanceColor.needsUpdate=true;
  }
}

export {
  lightDevice, worldRadius, pedestrians, flowingTraffic, fireFlames, powerBolts, trafficClasses,
  walkerSprite, inhabit,
};
