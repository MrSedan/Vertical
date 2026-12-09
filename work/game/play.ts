import { updateExhaustRotors } from "../render/render.ts";
import { guideToDock } from "./dock-approach.ts";
import type { DockWaypoint } from "./dock-approach.ts";
import ambienceUrl from "../assets/ambience.ogg" with { type: "file" };
import * as THREE from "three/webgpu";
import { requiredElement as $ } from "../ui/dom.ts";
import { present, renderLinear, updateHeatSources, updateLighting } from "../render/effects.ts";
import { canyonFogOrigin } from "../render/atmosphere.ts";
import { fogDatum } from "../render/atmosphere-nodes.ts";
import { horizontalCandidates, solidCandidates } from "../world/collision-index.ts";
import { TERRACE_CROWN, deckProfileContains, streetDeckHeight, streetDeckHole, streetDepth } from "../world/geometry.ts";
import { stratumAt, updateCityVisuals } from "../render/city-visuals.ts";
import { sectorsAhead } from "../render/city-streaming.ts";
import { updateShaftPresentation } from "../render/shaft-presentation.ts";
import { updateHorizon } from "../render/horizon.ts";
import { inhabit, worldRadius } from "./inhabitants.ts";
import {
  discardRoom, entranceNear, exitNear, floorAltitude, interior, leaveBuilding, moveInterior, openBuilding,
  renderExteriorFromRoom, renderInterior, roomAction,
} from "./interiors.ts";
import { concoursePlan } from "../world/layout.ts";
import {
  ORBIT_CELL, ORBIT_EDGE, ORBIT_LIMIT, VACUUM_Y, aboveRidge, drawOrbitTraffic, migrateOrbit,
  nearbyOrbit, nearbyStationDeck, orbitCollision, orbitCoord, orbitDistance, orbitPressurized,
  orbitSectors, orbitSurface, orbitalFog, resetOrbit, streamOrbit, surveyOrbit, vacuumRespawn,
} from "./orbit.ts";
import { closePanel, openPanel, panelName, togglePanel } from "../ui/panels.ts";
import { updateWaypoints } from "../ui/waypoints.ts";
import { graphics, saveGraphics } from "../ui/preferences.ts";
import {
  camera, cityEdge, cityMist, cityRenderRadius, color, discardSector, drawBands, enclosedCity, engine, fogTone, grade, renderSlice,
  initializeRenderer, lightLevel, mistTime, nightSky, origin, gpuEngine, removeBand, renderSector, scene,
  sky, skyAltitude, spaceMix, speeder, updateLayerAir, vehicle, view, webgl,
} from "../render/render.ts";
import { footprintHit, galleryAt } from "../world/shafts.ts";
import { canvasRenderer } from "../render/software.ts";
import { surfaceShuttlePier } from "../world/spaceport.ts";
import { canyonAt } from "../world/structure.ts";
import {
  callShip, floorTrip, journey, recall, renderRail, resetTransit, showTransit, transportAt,
  updateFloorTrip, updateJourney, updateRecall,
} from "./transit.ts";
import type { Ride } from "./transit.ts";
import { LEVELS, RIDGE_Y, SHAFT_FLOOR_RADIUS, SIZE, TOP } from "../world/world-constants.ts";
import {
  CITY_FLOOR, SURFACE_DECK, WASTE_LIMIT, buildSector, chunkCoord, chunkKey, clamp, distances,
  landHeight, lerp, levelAt, nearestShaft, newAltitude, smoothstep, themedAltitude, themedAt,
} from "../world/world.ts";
import type { Place, Position, WalkerPath, WorldBox } from "../world/world-types.ts";

type GameState = {
  seed: string;
  layout?: number;
  orbitLayout?: number;
  cityLayout?: number;
  reliefLayout?: number;
  player: Position;
  ship: Position & { yaw: number };
  yaw: number;
  pitch: number;
  flying: boolean;
  cells: string[];
  log: Place[];
  cameraMotion?: boolean;
  orbitPort?: { cx: number; cz: number };
  inside?: { id: string; cx: number; cz: number; band: number; floor: number; entryFloor?: number; orbit?: boolean; position?: Position } | null;
};

type SavedGame = Omit<Partial<GameState>, "ship" | "yaw" | "pitch" | "flying"> & {
  ship?: (Position & { yaw?: number | null }) | null;
  yaw?: number | null;
  pitch?: number | null;
  flying?: boolean | null;
};

type RuntimeSector = ReturnType<typeof buildSector> & { mesh: THREE.Group; walkers?: Record<string | number, WalkerPath[]> };
type SectorJob = { x: number; z: number; priority: number };

const stickHandle=$("stick").querySelector("i");
const ambience=new Audio();
ambience.preload="none";
ambience.loop=true;
ambience.volume=graphics.volume*.45;
ambience.src=ambienceUrl;
let soundOn=false;
async function toggleSound(button: HTMLElement | null){
  if(soundOn){
    ambience.pause();
    soundOn=false;
  }else{
    try{await ambience.play();soundOn=true;}
    catch{if(started)notify("Фоновый звук недоступен");}
  }
  graphics.audio=soundOn;
  saveGraphics();
  if(button?.isConnected) button.textContent=soundOn?"Выключить звук":"Включить звук";
}
const storageKey = "vertical-survey-v2";
let cameraMotion=!matchMedia("(prefers-reduced-motion: reduce)").matches;
const CELL = 55;
const sectors = new Map<string, RuntimeSector>();
const preparedSectors=new Map<string,ReturnType<typeof buildSector>>();
const keys = new Set<string>();
let touch = matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints>0;
document.documentElement.classList.toggle("touch",touch);
let saveError=false;
function finiteAngle(value: number | null | undefined,fallback: number){
  return typeof value==="number" && Number.isFinite(value)?value:fallback;
}
function readSave(): GameState | null {
  try {
    const text=localStorage.getItem(storageKey);
    const saved: SavedGame | null=text?JSON.parse(text):null;
    if(!saved || typeof saved.seed!=="string" || !Array.isArray(saved.cells) || !Array.isArray(saved.log) || !saved.player || !saved.ship) return null;
    if(![saved.player.x,saved.player.y,saved.player.z,saved.ship.x,saved.ship.y,saved.ship.z].every(Number.isFinite)) return null;
    const yaw=finiteAngle(saved.yaw,0);
    return {...saved,seed:saved.seed,player:saved.player,ship:{...saved.ship,yaw:finiteAngle(saved.ship.yaw,yaw)},
      yaw,pitch:finiteAngle(saved.pitch,.03),flying:saved.flying===true,cells:saved.cells,log:saved.log};
  } catch {
    return null;
  }
}
function freshState(seed=crypto.getRandomValues(new Uint32Array(2)).join("-")): GameState {
  return {
    seed, layout:29, orbitLayout:3, cityLayout:4, reliefLayout:2, player:{x:0,y:.14,z:64}, ship:{x:8,y:landHeight+.14,z:55,yaw:0},
    yaw:0,pitch:.03,flying:false,cells:[],log:[]
  };
}
function previousSeed() {
  try {
    const text=localStorage.getItem("vertical-survey-v1");
    const seed: unknown=text?JSON.parse(text)?.seed:undefined;
    return typeof seed==="string"?seed:undefined;
  } catch {
    return undefined;
  }
}
let previous=readSave();
let state=previous ?? freshState(previousSeed());
if(typeof state.cameraMotion==="boolean") cameraMotion=state.cameraMotion;
let seen=new Set(state.cells), found=new Map(state.log.map(item=>[item.id,item]));
let started=false, flySpeed=0, fall=0, onGround=true, safeWalk: Position | null=null;
let stickX=0, stickY=0, stickPointer: number | null=null, lookPointer: number | null=null;
let lookX=0,lookY=0,dragLook=false,toastUntil=0,simTick=0,saveTick=0,dirty=false;
let queue: SectorJob[]=[], streamX=Infinity, streamZ=Infinity, streamSlice=Infinity, orbitViewActive=false;
const bandFog=LEVELS.map(level=>new THREE.Color(level.fog));
const surfaceNightFog=new THREE.Color(0x314453);
let stridePhase=0,stepWeight=0,airWeight=0;

function landAtPlayer(){
  safeWalk={...state.player};
  fall=0;
  onGround=true;
}
function resetFlight(){
  safeWalk=null;
  fall=flySpeed=0;
  onGround=false;
}
function markDirty(){dirty=true;}
function toggleTouch(){
  touch=!touch;
  document.documentElement.classList.toggle("touch",touch);
}
function toggleCameraMotion(){cameraMotion=!cameraMotion;}

function installSector(x: number,z: number,detailed: boolean,band: number) {
  const key=chunkKey(x,z);
  const old=sectors.get(key);
  if (old?.detailed===detailed) return;
  if (old) discardSector(old);
  const data=(detailed?preparedSectors.get(key):undefined)??buildSector(state.seed,x,z,detailed);
  if(detailed) preparedSectors.delete(key);
  const sector={...data,mesh:renderSector(data)};
  if(webgl) drawCitySector(sector,band);
  sectors.set(key,sector);
}
function drawCitySector(sector: RuntimeSector,band: number){
  const visible=Math.max(Math.abs(sector.cx-streamX),Math.abs(sector.cz-streamZ))<cityRenderRadius;
  sector.mesh.visible=visible;
  if(visible) drawBands(sector,band,streamSlice);
  else for(const node of [...sector.mesh.children]) removeBand(sector.mesh,node);
}
function stream(x: number,y: number,z: number) {
  const away=y>=ORBIT_EDGE;
  if(away!==orbitViewActive){
    orbitViewActive=away;
    for(const sector of sectors.values()) sector.mesh.visible=!away;
    if(!away){
      streamX=streamZ=Infinity;
      for(const sector of orbitSectors.values()) if(sector.mesh) sector.mesh.visible=false;
    }
  }
  if(away){
    origin.set(orbitCoord(x)*ORBIT_CELL,Math.round(y/880)*880,orbitCoord(z)*ORBIT_CELL);
    streamOrbit(x,y,z);
    return;
  }
  const cx=chunkCoord(x), cz=chunkCoord(z);
  const next=levelAt(y);
  const slice=renderSlice(y);
  const sliceChanged=slice!==streamSlice;
  streamSlice=slice;
  const originY=Math.round(y/880)*880;
  const chunkChanged=cx!==streamX || cz!==streamZ;
  if (chunkChanged) {
    streamX=cx;
    streamZ=cz;
    origin.x=cx*SIZE;
    origin.z=cz*SIZE;
    queue=[];
    for(const [key,sector] of preparedSectors){
      if(Math.max(Math.abs(sector.cx-cx),Math.abs(sector.cz-cz))>cityRenderRadius) preparedSectors.delete(key);
    }
    for (const [key,sector] of sectors) {
      if (Math.max(Math.abs(sector.cx-cx),Math.abs(sector.cz-cz))>worldRadius) {
        discardSector(sector);
        sectors.delete(key);
      }
    }
    for (let dx=-1;dx<=1;dx++) for (let dz=-1;dz<=1;dz++) installSector(cx+dx,cz+dz,true,next);
    for(let dz=-worldRadius;dz<=worldRadius;dz++) for(let dx=-worldRadius;dx<=worldRadius;dx++) {
      const distance=Math.max(Math.abs(dx),Math.abs(dz));
      if(distance>1) queue.push({x:cx+dx,z:cz+dz,priority:dx*dx+dz*dz});
    }
    queue.sort((a,b)=>a.priority-b.priority);
    for(const sector of sectors.values()){
      sector.mesh.position.set(sector.ox-origin.x,-originY,sector.oz-origin.z);
      if(webgl) drawCitySector(sector,next);
    }
  }else{
    if(sliceChanged && webgl) for(const sector of sectors.values()) drawCitySector(sector,next);
    if(originY!==origin.y) for(const sector of sectors.values()) sector.mesh.position.y=-originY;
  }
  origin.y=originY;
  const deadline=performance.now()+4;
  let budget=5;
  while(queue.length && budget>0) {
    const tile=queue.shift();
    if(!tile) break;
    if(sectors.get(chunkKey(tile.x,tile.z))?.detailed===false) continue;
    installSector(tile.x,tile.z,false,next);
    budget--;
    if(performance.now()>=deadline) break;
  }
  if(webgl && started && state.flying && !journey && !chunkChanged && !sliceChanged && !queue.length && budget===5){
    for(const tile of sectorsAhead(x,z,cx,cz)){
      const key=chunkKey(tile.x,tile.z);
      if(sectors.get(key)?.detailed || preparedSectors.has(key)) continue;
      if(preparedSectors.size>=6) preparedSectors.delete(preparedSectors.keys().next().value!);
      preparedSectors.set(key,buildSector(state.seed,tile.x,tile.z,true));
      break;
    }
  }
}
function spans(
  x: number,z: number,r: number,list: "solids" | "surfaces",band: number,
  accept: (box: WorldBox) => boolean,visit: (box: WorldBox,forward: number,across: number) => boolean,
  height?: {bottom: number; top: number},includeCoarse=false,
){
  for(let cx=chunkCoord(x-r);cx<=chunkCoord(x+r);cx++) for(let cz=chunkCoord(z-r);cz<=chunkCoord(z+r);cz++){
    const sector=sectors.get(chunkKey(cx,cz));
    if(!sector || !sector.detailed && !includeCoarse) continue;
    const boxes=sector[list][band],tx=x-sector.ox,tz=z-sector.oz;
    const candidates=height?solidCandidates(boxes,height.bottom,height.top):boxes;
    for(const box of horizontalCandidates(candidates,tx,tz,(r+.003)*Math.SQRT2)){
      if(!accept(box)) continue;
      const localX=tx-box.x,localZ=tz-box.z;
      const cos=box.angle?Math.cos(box.angle):1,sin=box.angle?Math.sin(box.angle):0;
      const forward=localX*sin+localZ*cos;
      const across=localX*cos-localZ*sin;
      if(Math.abs(across)>=box.w/2+r+.003 || Math.abs(forward)>=box.d/2+r+.003 || !footprintHit(box,tx,tz,r)) continue;
      if(box.shape==="streetDeckOpening" && streetDeckHole(across/box.w,forward/box.d,r/box.w,r/box.d)) continue;
      if(visit(box,forward,across)) return true;
    }
  }
  return false;
}
function floorOf(box: WorldBox,forward: number,across: number){
  const top=box.y+box.h/2, ramp=box.footprint;
  if(box.shape.startsWith("streetDeck")) return box.y+box.h*streetDeckHeight(across/box.w,forward/box.d);
  if(ramp?.kind!=="ramp") return top;
  return top+ramp.base+ramp.rise*clamp(.5+forward/box.d,0,1);
}
function terraceContains(box: WorldBox,x: number,z: number,y: number,padding: number){
  if(box.footprint?.kind!=="terrace") return true;
  const scale=lerp(1,TERRACE_CROWN,clamp((y-(box.y-box.h/2))/box.h,0,1));
  return Math.abs(x)<box.w*.5*scale+padding && Math.abs(z)<box.d*.5*scale+padding;
}
function collision(x: number,z: number,bottom: number,top: number,r: number,ignoreOwner?: number,includeCoarse=false){
  if(bottom>=ORBIT_EDGE) return orbitCollision(x,z,bottom,top,r,ignoreOwner);
  const first=levelAt(bottom),last=levelAt(top);
  for(let band=first;band<=last;band++){
    if(spans(x,z,r,"solids",band,box=>(ignoreOwner===undefined || box.owner!==ignoreOwner) &&
      bottom<box.y+box.h/2-.012 && top>box.y-box.h/2+.012,
      (box,forward,across)=>{
        if(box.shape.startsWith("streetDeck")){
          const ground=floorOf(box,forward,across);
          return top>ground-box.h*streetDepth+.012 && bottom<ground-.012;
        }
        const underside=box.shape==="grade"?floorOf(box,forward-r,across)-box.h*.20:box.y-box.h/2;
        return top>underside+.012 && bottom<floorOf(box,forward+r,across)-.012 &&
          terraceContains(box,across,forward,bottom,r) &&
          deckProfileContains(box.shape,across,forward,box.w,box.d,(top-box.y)/box.h,r,(bottom-box.y)/box.h);
      },{bottom,top},includeCoarse)) return true;
  }
  return false;
}
function surface(x: number,z: number,maxY: number){
  if(maxY>=ORBIT_EDGE) return orbitSurface(x,z,maxY);
  for(let band=levelAt(maxY);band>=0;band--){
    let best=-Infinity;
    spans(x,z,0,"surfaces",band,box=>box.y-box.h/2<=maxY && box.y+box.h/2>best,(box,forward,across)=>{
      const floor=floorOf(box,forward,across);
      if(floor<=maxY && floor>best && terraceContains(box,across,forward,floor,.003)) best=floor;
      return false;
    });
    if(best!==-Infinity) return best;
  }
  return -Infinity;
}
function activePosition(): Position & { yaw?: number }{return state.flying?state.ship:state.player}

function districtBand(p: Position){
  const band=levelAt(p.y),above=LEVELS[band+1];
  if(!above || p.y<above.y+SURFACE_DECK-43) return band;
  const datum=above.y+SURFACE_DECK;
  const onStreet=spans(p.x,p.z,0,"surfaces",band+1,
    box=>{
      const top=box.y+box.h/2;
      return box.shape.startsWith("streetDeck") && Math.abs(top-datum)<.02 ||
        box.shape==="grade" && top>=datum && top<=above.y+22;
    },
    (box,forward,across)=>Math.abs(p.y-floorOf(box,forward,across))<(state.flying?7:.5));
  return onStreet?band+1:band;
}

function save(){
  if(!started || saveError) return;
  try {
    const inside=interior && state.inside?{...state.inside,position:interior.p}:state.inside;
    localStorage.setItem(storageKey,JSON.stringify({...state,inside,ship:recall?.previous??state.ship,player:!state.flying && !onGround && safeWalk?safeWalk:state.player,cameraMotion,cells:[...seen],log:[...found.values()]}));
    dirty=false;
  } catch {
    saveError=true;
    notify("Браузер не смог сохранить экспедицию");
  }
}
function notify(text: string){
  $("toast").textContent=text;
  $("toast").hidden=false;
  toastUntil=performance.now()+4300;
}
function canBoard(){
  const {player:p,ship:s}=state;
  return !recall && Math.hypot(p.x-s.x,p.z-s.z)<17 && Math.abs(p.y+landHeight-s.y)<5;
}
function exitHeight(ship=state.ship){
  const h=surface(ship.x,ship.z,ship.y+.30);
  const gap=ship.y-h;
  return gap>=landHeight-.48 && gap<=landHeight+.85 ? h:null;
}
function standingByShip(ship: Position,h: number | null){
  if(h===null) return null;
  for(const [dx,dz] of [[3,0],[-3,0],[0,3],[0,-3],[0,0],[8,0],[-8,0],[0,8],[0,-8]]){
    const x=ship.x+dx,z=ship.z+dz,y=surface(x,z,h+.43);
    if(Math.abs(y-h)<.5 && !collision(x,z,y+.39,y+1.69,.34)) return {x,y,z};
  }
  return null;
}
function recoverAtShip(){
  if(!started) return;
  const ship={...(recall?.previous??state.ship)};
  resetTransit();
  discardRoom();
  state.inside=null;
  showTransit("");
  stream(ship.x,ship.y,ship.z);
  let player=collision(ship.x,ship.z,ship.y-.65,ship.y+.65,1.05)?null:standingByShip(ship,exitHeight(ship));
  if(!player && ship.y>=ORBIT_EDGE){
    Object.assign(state,{ship,player:{x:ship.x,y:ship.y-landHeight,z:ship.z},flying:true,inside:null});
    resetFlight();
    closePanel(false);
    resetInput();
    notify("Ты снова в аэрокаре");
    save();
    return;
  }
  if(!player){
    const cx=chunkCoord(ship.x),cz=chunkCoord(ship.z),band=levelAt(ship.y);
    const sector=sectors.get(chunkKey(cx,cz))??buildSector(state.seed,cx,cz,false);
    const {dock}=sector.plans[band];
    player={x:sector.ox+dock.x-4,y:LEVELS[band].y+.14,z:sector.oz+dock.z};
    Object.assign(ship,{x:player.x+4,y:player.y+landHeight,z:player.z});
  }
  state.ship=ship;
  state.player=player;
  state.flying=false;
  state.pitch=0;
  state.yaw=ship.yaw;
  safeWalk={...player};
  fall=flySpeed=0;
  onGround=true;
  closePanel(false);
  resetInput();
  stream(player.x,player.y,player.z);
  survey();
  updateHUD();
  notify("Ты снова рядом с аэрокаром");
  save();
}
function canMove(){
  return started && !panelName && !journey && !floorTrip;
}
function use(){
  if(!canMove()) return;
  if(interior){
    const action=roomAction();
    if(action==="lift") openPanel("lift");
    if(action==="exit") leaveBuilding();
    return;
  }
  if(transportAt()?.kind==="shuttle"){
    openPanel("transit");
    return;
  }
  const entry=entranceNear(state.player);
  if(entry){
    openBuilding(entry);
    return;
  }
  if(state.flying){
    const h=exitHeight();
    if(h===null){
      if(state.ship.y>=VACUUM_Y && !nearbyStationDeck(state.ship)){
        vacuumRespawn();
        return;
      }
      notify("Сначала приземлись на площадку");
      return;
    }
    const {ship:s}=state;
    const exit=standingByShip(s,h);
    if(!exit) {
      notify("Рядом нет места для выхода");
      return;
    }
    if(exit.y>=VACUUM_Y && !orbitPressurized(exit)){
      vacuumRespawn();
      return;
    }
    state.player=exit;
    safeWalk={...exit};
    state.flying=false;
    onGround=true;
    fall=0;
  } else if(canBoard()){
    state.flying=true;
    flySpeed=0;
  } else {
    notify("Подойди ближе к аэрокару");
    return;
  }
  state.ship.yaw=state.yaw;
  state.pitch=0;
  dirty=true;
  updateHUD();
  save();
}
function move(dt: number){
  const p=activePosition();
  let dx=(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0)+stickX;
  let dz=(keys.has("KeyS")?1:0)-(keys.has("KeyW")?1:0)+stickY;
  const length=Math.hypot(dx,dz);
  if(length>1){dx/=length;dz/=length;}
  const cos=Math.cos(state.yaw),sin=Math.sin(state.yaw);
  const boost=keys.has("ShiftLeft")||keys.has("ShiftRight");
  const orbital=state.flying && p.y>=ORBIT_EDGE;
  const near=orbital && aboveRidge(p.y)>=498000 && nearbyOrbit(p).some(s=>orbitDistance(s,p)<1750);
  let speed=boost?12.4:7.7;
  if(state.flying) speed=orbital && !near?(boost?1620:615):(boost?187:81);
  const mx=(dx*cos+dz*sin)*dt*speed;
  const mz=(dz*cos-dx*sin)*dt*speed;
  if(interior){
    moveInterior(mx,mz);
    return;
  }
  if(state.flying){
    const vertical=orbital && !near?(boost?6600:1350):(boost?270:142);
    const my=((keys.has("Space")?1:0)-(keys.has("KeyC")?1:0))*dt*vertical;
    const steps=Math.max(1,Math.ceil(Math.hypot(mx,my,mz)/(orbital && !near?8:2)));
    for(let i=0;i<steps;i++){
      const tx=p.x+mx/steps,tz=p.z+mz/steps;
      if(!collision(tx,p.z,p.y-.65,p.y+.65,1.05)) p.x=tx;
      if(!collision(p.x,tz,p.y-.65,p.y+.65,1.05)) p.z=tz;
      const floor=surface(p.x,p.z,p.y+.20);
      const ty=Math.min(ORBIT_LIMIT,Math.max(CITY_FLOOR+landHeight,floor+landHeight,p.y+my/steps));
      if(ty<WASTE_LIMIT){
        const sector=sectors.get(chunkKey(chunkCoord(p.x),chunkCoord(p.z)));
        if(!sector) return;
        const dock=sector.plans[0].dock;
        Object.assign(p,{x:sector.ox+dock.x,y:.14+landHeight,z:sector.oz+dock.z,yaw:state.yaw});
        flySpeed=0;
        notify("Возвращение с дна Низин");
        dirty=true;
        return;
      }
      if(!collision(p.x,p.z,ty-.65,ty+.65,1.05)) p.y=ty;
    }
    flySpeed=lerp(flySpeed,(length>.05||my)?speed:0,Math.min(dt*4,1));
    p.yaw=state.yaw;
  } else {
    if(onGround && keys.has("Space")){
      fall=5.2;
      onGround=false;
    }
    const walk=(x: number,z: number)=>{
      const support=onGround?surface(x,z,p.y+.46):-Infinity;
      const supported=support>=p.y-.46;
      const y=supported?support:p.y;
      if(collision(x,z,y+(supported?.38:.27),y+1.69,.34)) return;
      Object.assign(p,{x,y,z});
    };
    walk(p.x+mx,p.z);
    walk(p.x,p.z+mz);
    if(p.y>=VACUUM_Y && !orbitPressurized(p)){
      vacuumRespawn();
      return;
    }
    const floor=surface(p.x,p.z,p.y+(onGround?.46:fall<=0?.28:.12));
    const nextY=p.y+fall*dt;
    if(fall<=0 && (nextY<=floor+.07 || onGround && p.y-floor<=.46) &&
      !collision(p.x,p.z,floor+.38,floor+1.69,.34)){
      p.y=floor;
      safeWalk={...p};
      onGround=true;
      fall=0;
    }else{
      const hitFloor=fall<=0 && collision(p.x,p.z,nextY+.012,p.y+.045,.09);
      const hitCeiling=fall>0 && collision(p.x,p.z,p.y+1.65,nextY+1.70,.30);
      if(!hitFloor && !hitCeiling) p.y=nextY;
      onGround=false;
      fall=hitFloor || hitCeiling?0:Math.max(-74,fall-13*dt);
      const drop=p.y-(safeWalk?.y??p.y);
      const lost=drop< -22 && (p.y-floor>33 || collision(p.x,p.z,floor+.38,floor+1.69,.34));
      if(safeWalk && (lost || hitFloor && drop< -3.5)){
        state.player={...safeWalk};
        fall=0;
        onGround=true;
        resetInput();
        notify("Возвращение на платформу");
      }
    }
  }
  dirty ||= length>.005 || fall!==0 || state.flying;
}
function visiblePlace(){
  const p=activePosition();
  let closest: { place: Position & { title: string }; distance: number } | null=null;
  for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){
    const sector=sectors.get(chunkKey(streamX+dx,streamZ+dz));
    if(!sector) continue;
    if(state.flying) for(const entry of sector.deckEntrances[levelAt(p.y)]){
      if(entry.connector || entry.walkIn && entry.type===21) continue;
      const pad=entry.pad;
      if(!pad) continue;
      const distance=Math.hypot(p.x-pad.x,p.z-pad.z,p.y-pad.y);
      const entryFloor=entry.entryFloor??0;
      const high=entryFloor>0 && entryFloor<entry.floors-1;
      if(distance<(high?285:155) && (!closest||distance<closest.distance)){
        const title=high?"Вход · этаж "+(entryFloor+1)+" · "+entry.title:"Причал · "+entry.title;
        closest={place:{...pad,title},distance};
      }
    }
    for(const place of sector.places){
      if(found.has(place.id)) continue;
      const horizontal=Math.hypot(place.x-p.x,place.z-p.z);
      const vertical=Math.abs(place.y-p.y);
      const inside=place.cx!==undefined && place.cz!==undefined && place.w!==undefined && place.d!==undefined &&
        Math.abs(p.x-place.cx)<place.w/2 && Math.abs(p.z-place.cz)<place.d/2;
      if((inside||horizontal<=20) && vertical<=16){
        found.set(place.id,place);
        notify("Открыто · "+place.title);
        dirty=true;
        save();
        continue;
      }
      const distance=Math.hypot(horizontal,vertical);
      if(distance<231 && (!closest||distance<closest.distance)) closest={place,distance};
    }
  }
  return closest;
}
let dockWaypoint: DockWaypoint | null=null,shaftWaypoint: Position | null=null;
function survey(){
  const p=activePosition();
  dockWaypoint=shaftWaypoint=null;
  if(p.y>=ORBIT_EDGE){
    surveyOrbit(p);
    const station=nearbyOrbit(p,0).sort((a,b)=>orbitDistance(p,a)-orbitDistance(p,b))[0];
    if(station && orbitDistance(p,station)<2100) dockWaypoint={...station.pad,y:station.pad.y+2};
    return;
  }
  const layer=districtBand(p);
  const gx=Math.floor(p.x/CELL),gz=Math.floor(p.z/CELL);
  for (const [dx,dz] of state.flying?[[0,0],[1,0],[-1,0],[0,1],[0,-1]]:[[0,0]]){
    const key=layer+":"+(gx+dx)+":"+(gz+dz);
    if(!seen.has(key)){seen.add(key);dirty=true;}
  }
  const cue=visiblePlace();
  const signal=$("signal");
  signal.hidden=!cue;
  if(cue) signal.textContent=guideArrow(p,cue.place)+" "+cue.place.title+" · "+Math.round(cue.distance)+" м";
  const gate=nearestShaft(state.seed,p);
  const shaft=$("shaft");
  shaft.hidden=false;
  const gallery=galleryAt(state.seed,p);
  const surfaceY=LEVELS[TOP].y+SURFACE_DECK;
  const band=layer,height=p.y-LEVELS[band].y;
  if(gate.distance<1200) shaftWaypoint={x:gate.x,y:(gallery?.y??LEVELS[band].y)+4,z:gate.z};
  let dockDistance=560;
  let nearestDock: Position | undefined;
  for(const sector of sectors.values()) for(const dock of sector.themeDocks){
    if(Math.abs(dock.y-p.y)>160 || state.flying && !sector.detailed) continue;
    const distance=Math.hypot(dock.x-p.x,dock.y-p.y,dock.z-p.z);
    if(distance<dockDistance){nearestDock=dock;dockDistance=distance;}
  }
  if(nearestDock){
    const landing={x:nearestDock.x,y:nearestDock.y+landHeight,z:nearestDock.z};
    dockWaypoint=state.flying?guideToDock(p,landing,(x,z,y)=>collision(x,z,y-.72,y+.72,1.2)):
      {...landing,y:nearestDock.y+2};
  }
  const sector=sectors.get(chunkKey(chunkCoord(p.x),chunkCoord(p.z)));
  const ramp=sector?.plans[band].accessRamp;
  if(!state.flying && sector && ramp && height>=SURFACE_DECK-41 && height< -1.8){
    const target={x:sector.ox+ramp.a.x,z:sector.oz+ramp.a.z};
    if(sector.shaft){
      const x=p.x<sector.ox?-16:16;
      const ring={x:sector.ox+x,z:sector.oz+sector.shaft.z+Math.sqrt(SHAFT_FLOOR_RADIUS**2-x*x)+37};
      if(distances(p,ring)<distances(p,target)) Object.assign(target,ring);
    }
    const distance=distances(p,target);
    shaft.textContent=distance<9?"Пандус на площадку":guideArrow(p,target)+" Подъём на площадку · "+Math.round(distance)+" м";
  }else if(state.flying && p.y>surfaceY-65 && p.y<surfaceY+42){
    const distance=Math.round(gate.distance);
    if(gate.distance<gate.r*.72) shaft.textContent=p.y<surfaceY?"▲ На поверхность":"▼ Спуск в шахту";
    else shaft.textContent=guideArrow(p,gate)+" "+(p.y<surfaceY?"Выход на поверхность":"Шахта вниз")+" · "+distance+" м";
  }else if(!state.flying && band===TOP && height>=-1.8 && height<70 && gate.distance<1600){
    const cx=chunkCoord(gate.x),cz=chunkCoord(gate.z);
    const portSector=sectors.get(chunkKey(cx,cz));
    const port=portSector?.shuttleDock??surfaceShuttlePier(cx,cz,concoursePlan(state.seed,cx,cz,TOP,gate,null,[]).dock);
    const target=port.board;
    dockWaypoint={...target,y:target.y+2};
    const distance=Math.round(distances(p,target));
    shaft.textContent=distance<10?(touch?"Посадка на шаттл":"Посадка на шаттл · E"):guideArrow(p,target)+" Причал шаттла · "+distance+" м";
  }else if(gallery && state.flying){
    const east=p.x>=gate.x?1:-1;
    const dock={x:gallery.cx*SIZE+east*(gallery.shaft.r-7),z:gallery.cz*SIZE+gallery.shaft.z};
    dockWaypoint={...dock,y:gallery.y+2};
    shaft.textContent=guideArrow(p,dock)+" Причал "+(gallery.floor+1)+" · "+gallery.y+" м";
  }else{
    shaft.textContent=gate.distance<gate.r*.65?"▲ Круглая шахта":guideArrow(p,gate)+" Шахта · "+Math.round(gate.distance)+" м";
  }
}
function guideArrow(p: Pick<Position, "x" | "z">,target: Pick<Position, "x" | "z">){
  const bearing=Math.atan2(target.x-p.x,-(target.z-p.z));
  const difference=bearing+state.yaw;
  const dot=Math.cos(difference);
  return dot>.65?"↑":dot<-.65?"↓":Math.sin(difference)>0?"→":"←";
}
function updateHUD(){
  const transport=transportAt();
  const transportButton=$("transport");
  transportButton.hidden=!transport;
  if(transport){
    const label=(transport.kind==="shuttle"?"Шаттл":transport.kind==="rail"?"Поезда":transport.kind==="orbit"?"Ангар":
      transport.spaceport?"Космопорт":"Транспорт")+(touch?"":" · F");
    if(transportButton.textContent!==label) transportButton.textContent=label;
  }
  const degree=(Math.round(-state.yaw*180/Math.PI)%360+360)%360;
  const directions=["С","СВ","В","ЮВ","Ю","ЮЗ","З","СЗ"];
  $("direction").textContent=directions[Math.round(degree/45)%8]+" • "+String(degree).padStart(3,"0")+"°";
  if(interior){
    const {building,floor}=interior;
    const action=roomAction(),liftWord="Лифт";
    $("band").textContent=building.title;
    $("coordinates").textContent=(building.orbit?"ОРБИТА · ":"")+"ЭТАЖ "+(floor+1)+" / "+building.floors+
      (building.doors?.some(door=>door.floor===floor)?" · ВЫХОД":"");
    const floorY=floorAltitude(building,floor);
    $("altitude").textContent=Math.round(building.orbit?aboveRidge(floorY):floorY).toLocaleString("ru-RU");
    $("mode").textContent="ВНУТРИ";
    $("signal").hidden=true;
    $("shaft").hidden=true;
    const passage=action==="exit" && exitNear(interior)?.door.link;
    const exitName=passage?"Переход":building.galleryExit?"Выход на галерею":building.orbit?"Выход в ангар":"Выход на улицу";
    $("prompt").textContent=action?(touch?"":"E · ")+(action==="exit"?exitName:liftWord):
      building.floors>1?guideArrow(interior.p,interior.lift)+" "+liftWord+" · "+Math.round(distances(interior.p,interior.lift))+" м":"";
    for(const id of ["touch-up","touch-down","touch-boost"]) $(id).hidden=true;
    $("touch-use").textContent=action==="exit"?passage?"Перейти":"Выйти":liftWord;
    $("touch-use").hidden=!action;
    return;
  }
  const p=activePosition();
  const layer=LEVELS[districtBand(p)];
  const gallery=galleryAt(state.seed,p);
  const orbital=p.y>=ORBIT_EDGE;
  const station=orbital?nearbyStationDeck(p):null;
  const canyon=canyonAt(p.y);
  const nearChannel=Math.abs(p.x-chunkCoord(p.x)*SIZE)<83;
  const ridgeCanyon=nearChannel && p.y>RIDGE_Y+59 && p.y<RIDGE_Y+340;
  const overCanyon=nearChannel && canyon && p.y>canyon.y+canyon.span*.23 && p.y<canyon.top-45;
  $("band").textContent=orbital?(station?.title??(p.y<VACUUM_Y?"Верхняя атмосфера":"Орбита")):
    gallery?"Галерея "+(gallery.floor+1)+" · "+LEVELS[gallery.band].title:
    ridgeCanyon?"Гребень · воздушный каньон":overCanyon?"Воздушный каньон · "+layer.title:(themedAt(p.y)?.title??layer.title);
  $("coordinates").textContent=orbital?"Сектор "+orbitCoord(p.x)+" · "+orbitCoord(p.z):"Квартал "+chunkCoord(p.x)+" · "+chunkCoord(p.z);
  $("altitude").textContent=Math.round(orbital?aboveRidge(p.y):p.y).toLocaleString("ru-RU");
  $("count").textContent=String(found.size);
  $("mode").textContent=state.flying?"АЭРОКАР • "+Math.round(flySpeed*3.6)+" км/ч":"ПЕШКОМ";
  const entry=entranceNear(p);
  const entryTitle=entry?.stationDeck===undefined?entry?.title:"Палубы станции";
  const boarding=transport?.kind==="shuttle";
  const close=canBoard(), down=state.flying&&exitHeight()!==null;
  $("prompt").textContent=state.flying?(down?(touch?"Можно выйти":"E · выйти из аэрокара"):(touch?"↑ и ↓ · высота":"Пробел / C · вверх / вниз"))
    :boarding?(touch?"Сесть в шаттл":"E · сесть в шаттл"):entryTitle?(touch?"Войти · ":"E · войти · ")+entryTitle:
    close?(touch?"Аэрокар рядом":"E · сесть в аэрокар"):"";
  for(const id of ["touch-up","touch-down","touch-boost"]) $(id).hidden=!state.flying;
  $("touch-use").textContent=state.flying?"Выйти":boarding?"Шаттл":entry?"Войти":"Сесть";
  $("touch-use").hidden=!state.flying&&!close&&!boarding&&!entry;
}
function look(dx: number,dy: number){
  if(!canMove()) return;
  state.yaw=(state.yaw-dx*.00245)%(2*Math.PI);
  state.pitch=clamp(state.pitch-dy*.00193,-1.37,1.36);
  dirty=true;
}
function resetInput(){
  keys.clear();
  stickX=stickY=0;
  stickPointer=lookPointer=null;
  dragLook=false;
  if(stickHandle) stickHandle.style.transform="";
}
function pointerLock(){
  if(touch || !engine?.domElement.requestPointerLock) return;
  try {engine.domElement.requestPointerLock()?.catch(()=>{});} catch {}
}
function migrateLayout(){
  if(state.layout===29) return;
  if((state.layout===17 || state.layout===18 || state.layout===19 || state.layout===20 || state.layout===21 || state.layout===22 || state.layout===23 || state.layout===24 || state.layout===25 || state.layout===26 || state.layout===27 || state.layout===28) && activePosition().y>=ORBIT_EDGE){
    state.layout=29;
    return;
  }
  if(state.layout===undefined || ![8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28].includes(state.layout)){
    state.player.y=newAltitude(state.player.y);
    state.ship.y=newAltitude(state.ship.y);
    const visited=new Map<string, ReturnType<typeof buildSector>>();
    for(const [id,entry] of found){
      const x=chunkCoord(entry.x),z=chunkCoord(entry.z),key=chunkKey(x,z);
      let sector=visited.get(key);
      if(!sector){
        sector=buildSector(state.seed,x,z,false);
        visited.set(key,sector);
      }
      const place=sector.places.find(item=>item.id===id);
      if(place) found.set(id,place);
      else if(Number.isFinite(entry.y)) entry.y=newAltitude(entry.y);
    }
  }
  const p=activePosition();
  const ship=state.ship;
  stream(p.x,p.y,p.z);
  const blocked=state.flying?p.y<WASTE_LIMIT || collision(p.x,p.z,p.y-.65,p.y+.65,1.05):
    collision(p.x,p.z,p.y+.42,p.y+1.69,.34) || !Number.isFinite(surface(p.x,p.z,p.y+.42)) ||
      p.y-surface(p.x,p.z,p.y+.42)>.75;
  if(blocked && state.flying){
    const center=chunkCoord(p.x)*SIZE-p.x;
    const free=[[0,21],[21,0],[0,-21],[-21,0],[0,44],[44,0],[0,-44],[-44,0],
      [center,0],[center,-44],[center,44]].find(([dx,dz])=>{
      const x=p.x+dx,z=p.z+dz;
      return p.y>=WASTE_LIMIT && surface(x,z,p.y+.20)<=p.y-landHeight+.42 && !collision(x,z,p.y-.65,p.y+.65,1.05);
    });
    if(free){
      p.x+=free[0];
      p.z+=free[1];
    }else{
      const gate=nearestShaft(state.seed,p);
      p.x=gate.x;
      p.z=gate.z;
      if(p.y<WASTE_LIMIT) p.y=landHeight+10;
    }
  }else if(!state.flying){
    stream(ship.x,ship.y,ship.z);
    const shipBlocked=collision(ship.x,ship.z,ship.y-.65,ship.y+.65,1.05) ||
      ship.y-surface(ship.x,ship.z,ship.y+.20)>landHeight+.75;
    if(blocked || shipBlocked){
      const band=levelAt(p.y),cx=chunkCoord(p.x),cz=chunkCoord(p.z);
      stream(p.x,p.y,p.z);
      const sector=sectors.get(chunkKey(cx,cz))??buildSector(state.seed,cx,cz,false);
      const pads=sector.deckEntrances[band].filter(entry=>!entry.walkIn).flatMap(entry=>entry.pad?[entry.pad]:[]);
      const pad=[...pads,...sector.themeDocks].filter(pad=>Math.abs(pad.y-p.y)<42)
        .sort((a,b)=>distances(p,a)-distances(p,b)).find(pad=>
          !collision(pad.x,pad.z,pad.y+landHeight-.65,pad.y+landHeight+.65,1.05) && standingByShip(pad,pad.y));
      const {x:lx,z:lz}=sector.plans[band].hub;
      const x=pad?.x??sector.ox+lx+4,z=pad?.z??sector.oz+lz+5,y=pad?.y??LEVELS[band].y+.14;
      state.player=(pad && standingByShip(pad,y))??{x:x-4,y,z:z-5};
      state.ship={x,y:y+landHeight,z,yaw:state.yaw};
    }
  }
  state.layout=29;
}
function migrateCity(){
  const before=state.cityLayout??0;
  if(before>=4) return;
  state.cityLayout=4;
  for(const [object,isShip] of [[state.player,false],[state.ship,true]] as const){
    if(!isShip && state.flying) continue;
    if(object.y>=RIDGE_Y+SURFACE_DECK && object.y<RIDGE_Y+640){
      stream(object.x,object.y,object.z);
      const {x,y,z}=object;
      const blocked=isShip?collision(x,z,y-.65,y+.65,1.05):collision(x,z,y+.38,y+1.69,.34);
      if(!blocked) continue;
      const sector=sectors.get(chunkKey(chunkCoord(x),chunkCoord(z)));
      if(!sector) continue;
      const dock=sector.plans[TOP].dock;
      if(isShip && state.flying && !collision(sector.ox,z,y-.65,y+.65,1.05)){
        object.x=sector.ox;
      }else{
        Object.assign(object,{x:sector.ox+dock.x+(isShip?0:4),y:RIDGE_Y+.14+(isShip?landHeight:0),z:sector.oz+dock.z});
      }
      continue;
    }
    if(before>=3) continue;
    const theme=before<2?themedAt(object.y):null;
    const canyon=canyonAt(object.y);
    if(!theme?.district && !canyon) continue;
    stream(object.x,object.y,object.z);
    const h=isShip?object.y-landHeight:object.y;
    const localX=object.x-chunkCoord(object.x)*SIZE;
    const cutDeck=canyon && Math.abs(h-canyon.y)<.8 && Math.abs(localX)<59;
    const f=surface(object.x,object.z,h+.42);
    const blocked=isShip?collision(object.x,object.z,object.y-.65,object.y+.65,1.05) || cutDeck && Math.abs(h-f)>.6:
      Math.abs(h-f)>.6 || collision(object.x,object.z,f+.38,f+1.69,.34);
    if(!blocked) continue;
    if(isShip && state.flying && canyon && h>canyon.y+90){
      const x=object.x-localX,y=canyon.y+canyon.span*.52;
      if(!collision(x,object.z,y-.65,y+.65,1.05)){
        Object.assign(object,{x,y});
        continue;
      }
    }
    if(cutDeck && !theme?.district){
      const side=localX<0?-1:1,center=object.x-localX;
      const target=[side*64,-side*64,side*76,-side*76].map(offset=>center+offset).find(x=>
        Math.abs(surface(x,object.z,h+.42)-h)<.6 && !collision(x,object.z,h+.38,h+3.45,isShip?1.05:.34));
      if(target!==undefined){
        Object.assign(object,{x:target,y:surface(target,object.z,h+.42)+(isShip?landHeight:0)});
        continue;
      }
    }
    const dock=[...sectors.values()].filter(s=>s.detailed).flatMap(s=>s.themeDocks)
      .filter(d=>theme?.district?d.theme===theme.id:canyon && d.band===canyon.band && d.canyon===canyon.index)
      .sort((a,b)=>distances(a,object)-distances(b,object))[0];
    if(dock) Object.assign(object,{x:dock.x+(isShip?0:4),y:dock.y+(isShip?landHeight:0),z:dock.z});
  }
}
function migrateDeckRelief(){
  if(state.reliefLayout===2) return;
  for(const [object,isShip] of [[state.player,false],[state.ship,true]] as const){
    if(object.y>=ORBIT_EDGE || state.flying || !isShip && state.inside) continue;
    stream(object.x,object.y,object.z);
    const {x,y,z}=object,band=levelAt(y),height=isShip?landHeight:0;
    const bottom=isShip?-.65:.38,top=isShip?.65:1.69,radius=isShip?1.05:.34;
    const recover=(x: number,z: number,above: number)=>{
      const floor=surface(x,z,y-height+above);
      if(y-height-floor>70 || collision(x,z,floor+height+bottom,floor+height+top,radius)) return false;
      Object.assign(object,{x,y:floor+height,z});
      return true;
    };
    const sector=sectors.get(chunkKey(chunkCoord(x),chunkCoord(z)));
    if(!recover(x,z,.46) && sector){
      const open=sector.bands.slice(band,band+2).some(list=>list.some(box=>
        box.shape==="streetDeckOpening" && Math.abs(y-height-box.y-box.h/2)<52 &&
        streetDeckHole((x-sector.ox-box.x)/box.w,(z-sector.oz-box.z)/box.d)));
      if(open){
        search: for(const step of [6,14,24,36]){
          for(const [dx,dz] of [[-step,0],[step,0],[0,-step],[0,step]]){
            if(recover(x+dx,z+dz,7)) break search;
          }
        }
      }
    }

    if(state.reliefLayout===1 || band!==TOP) continue;
    const dock=sector?.themeDocks.find(d=>d.canyon==="surface");
    if(!dock || Math.abs(dock.y+height-y)>1 || Math.abs(x-dock.x)>145 || Math.abs(z-dock.z+25)>10) continue;
    const bridge=surface(x,z,y-height+12);
    if(Math.abs(bridge-(y-height))<=12 && !collision(x,z,bridge+height+bottom,bridge+height+top,radius)) object.y=bridge+height;
    else Object.assign(object,{x:dock.x+(isShip?0:4),y:dock.y+height,z:dock.z});
  }
  state.reliefLayout=2;
}
function start(reset=false){
  if(reset){
    if(previous && !confirm("Начать новый город? Текущая карта и журнал будут заменены.")) return;
    for(const sector of sectors.values()) discardSector(sector);
    sectors.clear();
    preparedSectors.clear();
    resetOrbit();
    discardRoom();
    resetTransit();
    showTransit("");
    state=freshState();
    seen=new Set();
    found=new Map();
    streamX=streamZ=Infinity;
    flySpeed=fall=stepWeight=airWeight=0;
    onGround=true;
    saveError=false;
  }
  started=true;
  $("intro").hidden=true;
  $("hud").hidden=false;
  migrateLayout();
  migrateOrbit();
  migrateCity();
  migrateDeckRelief();
  const p=activePosition();
  stream(p.x,p.y,p.z);
  safeWalk=state.flying?null:{...state.player};
  survey();
  if(state.inside && !state.flying){
    const {id,cx,cz,band,floor}=state.inside;
    const sector=sectors.get(chunkKey(cx,cz));
    const building=state.inside.orbit
      ?orbitSectors.get(chunkKey(cx,cz))?.stations.flatMap(s=>s.entries).find(b=>b.id===id)
      :sector?.entrances[band]?.find(b=>b.id===id)??sector?.deckEntrances[band]?.find(b=>b.id===id);
    if(building){
      const shift=building.use==="skybridge-terminal" || building.use==="canyon-bank"?(building.entryFloor??0)-(state.inside.entryFloor??0):0;
      const target=clamp((floor|0)+shift,0,building.floors-1);
      openBuilding(building,target,!building.doors?.some(door=>door.floor===target && !door.link) && target!==(building.entryFloor??0));
    }else state.inside=null;
  }
  updateHUD();
  save();
  if(graphics.audio && !soundOn) toggleSound(null);
  pointerLock();
}
$("start").addEventListener("click",()=>start());
$("new").addEventListener("click",()=>start(true));
$("start").textContent=previous?"Продолжить экспедицию":"Войти в город";
$("new").hidden=!previous;

document.addEventListener("keydown",event=>{
  if(!started) return;
  if(!["KeyM","KeyJ","Tab","Escape","KeyE","KeyF","KeyR","KeyA","KeyD","KeyW","KeyS","KeyC","ShiftLeft","ShiftRight","Space"].includes(event.code)) return;
  if(event.code==="Tab" && panelName) return;
  if(panelName && event.code==="Space") return;
  event.preventDefault();
  if (["KeyM","KeyJ","Tab","Escape","KeyE","KeyF","KeyR"].includes(event.code)) {
    if(event.repeat) return;
    if(event.code==="KeyM") togglePanel("map");
    if(event.code==="KeyJ" || event.code==="Tab") togglePanel("log");
    if(event.code==="Escape") panelName?closePanel(false):openPanel("pause");
    if(event.code==="KeyE") use();
    if(event.code==="KeyF" && transportAt()) togglePanel("transit");
    if(event.code==="KeyR" && canMove()){
      const pad=transportAt();
      if(pad?.kind==="pad") callShip(pad);
    }
  } else if(canMove()) keys.add(event.code);
});
document.addEventListener("keyup",event=>keys.delete(event.code));
document.addEventListener("mousemove",event=>{
  if(engine && document.pointerLockElement===engine.domElement) look(event.movementX,event.movementY);
});
view.addEventListener("pointerdown",event=>{
  if(!canMove() || lookPointer!==null) return;
  if(document.pointerLockElement) return;
  lookPointer=event.pointerId;
  lookX=event.clientX;
  lookY=event.clientY;
  dragLook=true;
  view.setPointerCapture(event.pointerId);
  if(event.pointerType==="mouse") pointerLock();
});
view.addEventListener("pointermove",event=>{
  if(!dragLook || lookPointer!==event.pointerId || document.pointerLockElement) return;
  look(event.clientX-lookX,event.clientY-lookY);
  lookX=event.clientX;
  lookY=event.clientY;
});
for(const eventName of ["pointerup","pointercancel","lostpointercapture"] as const){
  view.addEventListener(eventName,event=>{if(lookPointer===event.pointerId){lookPointer=null;dragLook=false;}});
}
function dragStick(event: PointerEvent){
  const box=$("stick").getBoundingClientRect();
  const dx=event.clientX-box.x-box.width/2,dy=event.clientY-box.y-box.height/2;
  const scale=Math.max(34,Math.hypot(dx,dy));
  stickX=dx/scale;
  stickY=dy/scale;
  if(stickHandle) stickHandle.style.transform="translate("+(stickX*34)+"px,"+(stickY*34)+"px)";
}
$("stick").addEventListener("pointerdown",event=>{
  if(stickPointer!==null || !canMove()) return;
  stickPointer=event.pointerId;
  $("stick").setPointerCapture(event.pointerId);
  dragStick(event);
});
$("stick").addEventListener("pointermove",event=>{if(stickPointer===event.pointerId) dragStick(event);});
for(const eventName of ["pointerup","pointercancel","lostpointercapture"] as const){
  $("stick").addEventListener(eventName,event=>{
    if(stickPointer!==event.pointerId) return;
    stickPointer=null;
    stickX=stickY=0;
    if(stickHandle) stickHandle.style.transform="";
  });
}
for(const button of document.querySelectorAll<HTMLButtonElement>("[data-hold]")){
  button.addEventListener("pointerdown",event=>{
    if(!canMove()) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if(button.dataset.hold) keys.add(button.dataset.hold);
  });
  for(const eventName of ["pointerup","pointercancel","lostpointercapture"] as const){
    button.addEventListener(eventName,()=>{if(button.dataset.hold) keys.delete(button.dataset.hold);});
  }
}
$("touch-use").addEventListener("click",use);
$("open-map").addEventListener("click",()=>togglePanel("map"));
$("open-log").addEventListener("click",()=>togglePanel("log"));
$("pause").addEventListener("click",()=>openPanel("pause"));
$("transport").addEventListener("click",()=>togglePanel("transit"));
$("credits").addEventListener("click",()=>openPanel("credits"));
$("close").addEventListener("click",()=>closePanel(true));
window.addEventListener("blur",()=>{resetInput();if(dirty) save();});
window.addEventListener("pagehide",save);
document.addEventListener("visibilitychange",()=>{if(document.hidden){resetInput();save();}});

let previousFrame=performance.now(), elapsed=0,previousSpeederSpeed=0;
const behind=new THREE.Vector3();
function renderExterior(p: Position,dt: number,now: number,ride: Ride | null=null){
  sky.position.copy(camera.position);
  const band=levelAt(p.y);
  const gallery=galleryAt(state.seed,p);
  const theme=themedAt(p.y);
  enclosedCity.value=band<TOP?1:0;
  cityEdge.value.set(SIZE*(worldRadius-.65),SIZE*(worldRadius+1.8));
  const reachesSurface=band===TOP || gallery?.band===TOP;
  const daylight=reachesSurface?smoothstep(LEVELS[TOP].y-54,LEVELS[TOP].y+2,p.y):0;
  const sun=Math.sin(elapsed*.018+.78);
  const dusk=1-smoothstep(.04,.55,Math.abs(sun));
  const day=smoothstep(-.14,.36,sun);
  nightSky.value=daylight*(1-day*.96);
  grade.value=lerp(.025+band*.033,lerp(.64,.97,day),daylight);
  lightLevel.value=lerp(.13+band*.071,lerp(.32,.68,day),daylight);
  fogTone.copy(bandFog[band]);
  const stratum=stratumAt(p.y);
  if(stratum==="industrial") fogTone.lerp(color.setHex(0x68706a),.37);
  if(stratum==="underworld") fogTone.lerp(color.setHex(0x244348),.55);
  if(theme) fogTone.lerp(color.setHex(theme.air?.[0]??theme.color),theme.air?.[0]?.72:.09);
  if(gallery && gallery.band!==TOP) fogTone.lerp(bandFog[gallery.band],.34);
  fogTone.lerp(surfaceNightFog,daylight);
  if(daylight>0) fogTone.lerp(color.setHex(dusk>.61?0xd4a17e:0xb8c3c4),daylight*day);
  const air=theme?.air??(theme?.id==="leisure"?[theme.color,12,.23]:null);
  const mist=air && theme?air[2]*smoothstep(209,27,Math.abs(p.y-themedAltitude(theme))):0;
  cityMist.value.set(mist && theme?themedAltitude(theme)-1-origin.y:0,air?.[1]??1,mist);
  mistTime.value=elapsed;
  updateExhaustRotors(elapsed);
  spaceMix.value=smoothstep(2900,VACUUM_Y-RIDGE_Y,aboveRidge(p.y));
  skyAltitude.value=aboveRidge(p.y)/1000;
  if(orbitViewActive){
    fogTone.lerp(orbitalFog,Math.max(.35,spaceMix.value));
    lightLevel.value=lerp(lightLevel.value,.70,spaceMix.value);
  }
  updateHorizon(p);
  updateLayerAir(p.y,band,dt);
  inhabit(elapsed,started?p:{x:6,y:0,z:78});
  drawOrbitTraffic(p,elapsed,ride);
  fogDatum.value=canyonFogOrigin(p.y,origin.y);
  const showWaypoints=started && !interior && !ride;
  updateWaypoints(camera,origin,p,showWaypoints?dockWaypoint:null,showWaypoints?shaftWaypoint:null,dt);
  if(gpuEngine){
    const exhausts=updateCityVisuals(scene,sectors,p,origin,elapsed,!orbitViewActive && !interior);
    updateShaftPresentation(state.seed,p,now,ride && journey?.kind==="hyper"?ride:null);
    updateLighting(gpuEngine,scene,camera,daylight*day,spaceMix.value,origin);
    const moving=started && state.flying && !ride && !interior && vehicle.visible;
    const acceleration=moving?clamp((flySpeed-previousSpeederSpeed)/Math.max(.001,dt)/36,0,1):0;
    previousSpeederSpeed=flySpeed;
    speeder?.update(elapsed,acceleration);
    updateHeatSources(speeder?.emitters??[],exhausts,camera,elapsed,moving?1-clamp(flySpeed/22,0,1):0);
    renderLinear(gpuEngine,scene,camera,true);
    if(!interior) present(gpuEngine);
  }else engine?.render(scene,camera);
}
function updateSteps(distance: number,dt: number){
  stridePhase+=distance*2.7;
  const bob=started && cameraMotion ? clamp(distance/Math.max(.001,dt)/7.7,0,1.15):0;
  stepWeight=lerp(stepWeight,bob,1-Math.exp(-dt*11));
}

function walkingCamera(x: number,y: number,z: number,yaw: number){
  const gait=Math.sin(stridePhase),step=Math.cos(stridePhase*2);
  const motion=gait*.039*stepWeight;
  camera.position.set(x+Math.cos(yaw)*motion,y+1.68+step*.052*stepWeight,z-Math.sin(yaw)*motion);
  camera.rotation.set(state.pitch+step*.006*stepWeight,yaw,gait*.009*stepWeight,"YXZ");
}

let nextFrame=0;

function frame(now: number){
  if(webgl){
    if(now+1<nextFrame){requestAnimationFrame(frame);return;}
    const interval=1000/graphics.fps;
    nextFrame=Math.max(nextFrame+interval,now+interval/2);
  }
  const dt=Math.min(.28,Math.max(0,(now-previousFrame)/1000));
  previousFrame=now;
  elapsed+=dt;
  if(now>toastUntil) $("toast").hidden=true;
  if(started){
    updateRecall(now);
    updateFloorTrip(now);
  }
  if(started && interior){
    const p=interior.p;
    const xBefore=p.x,zBefore=p.z;
    if(canMove()){
      const steps=Math.max(1,Math.ceil(dt/.04));
      for(let i=0;i<steps;i++) move(dt/steps);
      simTick+=dt;
      saveTick+=dt;
      if(simTick>.13){simTick=0;updateHUD();}
      if(saveTick>2 && dirty){saveTick=0;save();}
    }
    updateSteps(Math.hypot(p.x-xBefore,p.z-zBefore),dt);
    renderExteriorFromRoom(dt,now);
    renderInterior(now);
    requestAnimationFrame(frame);
    return;
  }
  const ride=started?updateJourney(now):null;
  const p=ride??(started?activePosition():{x:0,y:0,z:0});
  stream(p.x,p.y,p.z);
  renderRail(ride?.train??null);
  const xBefore=p.x,yBefore=p.y,zBefore=p.z;
  if(canMove()){
    const steps=Math.max(1,Math.ceil(dt/.04));
    for(let i=0;i<steps;i++) move(dt/steps);
    simTick+=dt;
    saveTick+=dt;
    if(simTick>.13){
      simTick=0;
      survey();
      updateHUD();
    }
    if(saveTick>2 && dirty){saveTick=0;save();}
  }
  const {ship:s}=state;
  vehicle.position.set(s.x-origin.x,s.y-origin.y+.065*Math.sin(elapsed*3),s.z-origin.z);
  vehicle.rotation.set(0,s.yaw+Math.PI,0);
  vehicle.visible=started || (s.y<8 && Math.abs(s.x)<100 && Math.abs(s.z)<220);
  const travelled=Math.hypot(p.x-xBefore,p.z-zBefore);
  updateSteps(!state.flying && onGround?travelled:0,dt);
  const drifting=Math.hypot(travelled,p.y-yBefore)/Math.max(.001,dt);
  const sway=started && cameraMotion && state.flying ? clamp(drifting/85,0,1):0;
  airWeight=lerp(airWeight,sway,1-Math.exp(-dt*11));
  if(ride){
    vehicle.visible=!ride.shuttle && ride.label!=="Межъярусный гиперлифт" && distances(state.ship,p)<380;
    $("transport").hidden=true;
    $("touch-use").hidden=true;
    $("shaft").hidden=true;
    $("signal").hidden=true;
    $("prompt").textContent="";
    $("mode").textContent=ride.shuttle?"ШАТТЛ":ride.train?"ПОЕЗД":"ГИПЕРЛИФТ";
    $("band").textContent=ride.shuttle?(p.y>=VACUUM_Y?"Орбита":"Выход из атмосферы"):LEVELS[levelAt(p.y)].title;
    $("coordinates").textContent=ride.shuttle?"Орбитальный рейс":"Квартал "+chunkCoord(p.x)+" · "+chunkCoord(p.z);
    $("altitude").textContent=Math.round(ride.shuttle?aboveRidge(p.y):p.y).toLocaleString("ru-RU");
    if("view" in ride){
      const view=ride.view;
      camera.position.set(view.x-origin.x,view.y-origin.y,view.z-origin.z);
      camera.rotation.set(view.pitch,ride.viewYaw,0,"YXZ");
    }else{
      camera.position.set(p.x-origin.x,p.y-origin.y+.9,p.z-origin.z);
      camera.rotation.set(ride.pitch,ride.yaw,0,"YXZ");
    }
  }else if(started){
    if(state.flying){
      const air=Math.sin(elapsed*3.4)*airWeight;
      camera.rotation.set(state.pitch+air*.004,state.yaw,air*.008,"YXZ");
      behind.set(0,2.7+air*.07,7.8).applyEuler(camera.rotation);
      let scale=1;
      for(const fraction of [.25,.5,.75,1]){
        const y=p.y+behind.y*fraction;
        if(!collision(p.x+behind.x*fraction,p.z+behind.z*fraction,y-.34,y+.34,.34)) continue;
        scale=fraction-.20;
        break;
      }
      if(scale<.28) vehicle.visible=false;
      camera.position.set(p.x-origin.x,p.y-origin.y,p.z-origin.z).addScaledVector(behind,scale);
      if(cameraMotion){
        const vibration=clamp(flySpeed/85,0,1)*.0019;
        camera.rotation.x+=Math.sin(elapsed*41)*vibration;
        camera.rotation.z+=Math.cos(elapsed*36)*vibration;
      }
    }else{
      walkingCamera(p.x-origin.x,p.y-origin.y,p.z-origin.z,state.yaw);
    }
  }else{
    camera.position.set(6+Math.sin(elapsed*.18)*1.5,8.5+Math.sin(elapsed*.23)*.5,78);
    camera.rotation.set(.16,.15,0,"YXZ");
  }
  renderExterior(p,dt,now,ride);
  requestAnimationFrame(frame);
}

export async function initializeGame(){
  await initializeRenderer(canvasRenderer);
  $<HTMLButtonElement>("start").disabled=false;
  requestAnimationFrame(frame);
}

export {
  $, ambience, soundOn, toggleSound, cameraMotion, CELL, sectors, touch, state, seen, found, started,
  dirty, queue, streamX, streamZ, orbitViewActive, landAtPlayer, resetFlight, markDirty, toggleTouch,
  toggleCameraMotion, stream, collision, surface, activePosition, save, notify, recoverAtShip,
  survey, guideArrow, updateHUD, resetInput, pointerLock, renderExterior, walkingCamera,
};

export type { GameState };
