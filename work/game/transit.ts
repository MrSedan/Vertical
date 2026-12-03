import * as THREE from "three/webgpu";
import { interior, openBuilding } from "./interiors.ts";
import { complexAt } from "../world/layout.ts";
import {
  ORBIT_EDGE, ORBIT_NAMES, STATION_VIEW_RANGE, aboveRidge, nearbyOrbit, nearbyStationDeck,
  orbitDistance, orbitPressurized, orbitalHeight, portNear, sampleShuttle, startShuttle,
  startStationShuttle,
} from "./orbit.ts";
import type { OrbitSite, ShuttleJourney, ShuttlePier } from "./orbit.ts";
import { closePanel } from "../ui/panels.ts";
import {
  $, collision, landAtPlayer, notify, resetInput, save, sectors, state, stream, survey, updateHUD,
} from "./play.ts";
import type { GameState } from "./play.ts";
import { hullMesh, origin, scene, webgl } from "../render/render.ts";
import { canyonAt } from "../world/structure.ts";
import { LEVELS, RAIL_Y, RAIL_Z, SIZE, STOP_X, STOP_Z, TOP } from "../world/world-constants.ts";
import {
  MAT, THEMED_LEVELS, buildSector, chunkCoord, chunkKey, clamp, distances, landHeight, lerp, levelAt,
  nearestShaft, smoothstep, themedAltitude,
} from "../world/world.ts";
import type { Building, LandingPad, Position } from "../world/world-types.ts";

type RailStop = Position & { band: number; cx: number; cz: number };
type RailDestination = RailStop & { dir: number };
type Arrival = Position & { theme?: string; canyon?: number | "surface"; yaw?: number };
type GroundPad = Arrival & {
  kind: "pad";
  band: number;
  cx: number;
  cz: number;
  deckTower?: boolean;
  spaceport?: boolean;
};
type OrbitPad = LandingPad & { kind: "orbit"; station: OrbitSite };
type TransportLocation =
  | { kind: "shuttle"; station: OrbitSite; pier: ShuttlePier }
  | { kind: "shuttle"; station?: undefined; pier: ReturnType<typeof portNear> }
  | { kind: "rail" } & RailStop
  | GroundPad
  | OrbitPad;

type TimedTrip = { started: number; duration: number };
type RailJourney = TimedTrip & { kind: "rail"; start: RailStop; end: RailDestination };
type HyperJourney = TimedTrip & {
  kind: "hyper"; start: GroundPad; end: Arrival; shaft: Pick<Position, "x" | "z">; band: number; title: string;
};
type Journey = RailJourney | HyperJourney | ShuttleJourney;
type Recall = { points: Position[]; previous: GameState["ship"]; yaw: number; started: number };
type FloorTrip = { building: Building; floor: number; started: number; duration: number };
type TrainPose = Position & { dir: number };
type CollisionCheck = (x: number,z: number,y: number) => boolean;
type ThemedLevel = (typeof THEMED_LEVELS)[number];

let journey: Journey | null=null,recall: Recall | null=null,floorTrip: FloorTrip | null=null,trainVisual: TrainPose | null=null;
function resetTransit(){journey=recall=floorTrip=null;}
function setJourney(next: Journey | null){journey=next;}
function cancelRecall(){
  if(!recall) return;
  state.ship={...recall.previous};
  recall=null;
}
const trainParts=[
  [0,1.10,0,17.4,2.1,5.25,0x596a76,MAT.steel],
  [0,2.55,0,15.9,1.13,5.3,0x80a7ae,MAT.glass],
  [0,3.39,0,16.3,.57,5.34,0x617680,MAT.steel],
  [0,2.53,-2.69,15.65,.22,.11,0xf8c98d,MAT.light],
  [0,2.53,2.69,15.65,.22,.11,0x9fe5e7,MAT.light],
  [-8.75,1.07,0,.24,.71,3.40,0xff8167,MAT.light],
  [8.75,1.07,0,.24,.71,3.40,0xb7f5fd,MAT.light]
];
const trainGroup=new THREE.Group();
if(webgl){
  for(const offset of [0,-19.2,-38.4]) for(const [x,y,z,w,h,d,color,mat] of trainParts){
    const part=new THREE.Mesh(hullMesh,new THREE.MeshBasicMaterial({color}));
    part.position.set(x+offset,y,z);
    part.scale.set(w,h,d);
    trainGroup.add(part);
  }
  scene.add(trainGroup);
}
trainGroup.visible=false;

function transportAt(p=state.player): TransportLocation | null{
  if(interior || state.flying || journey) return null;
  const atShuttle=(pier: ShuttlePier)=>Math.abs(p.y-pier.y)<1.9 && distances(p,pier.board)<10;
  if(p.y>=ORBIT_EDGE){
    const station=nearbyStationDeck(p);
    if(!station || !orbitPressurized(p)) return null;
    if(atShuttle(station.shuttlePier)) return {kind:"shuttle",station,pier:station.shuttlePier};
    const pad=station.pad;
    return Math.abs(p.x-pad.x)<pad.w/2 && Math.abs(p.z-pad.z)<pad.d/2?{kind:"orbit",station,...pad}:null;
  }
  const cx=chunkCoord(p.x),cz=chunkCoord(p.z);
  const sector=sectors.get(chunkKey(cx,cz));
  if(!sector) return null;
  if(sector.shuttleDock && atShuttle(sector.shuttleDock)) return {kind:"shuttle",pier:sector.shuttleDock};
  const band=levelAt(p.y),y=LEVELS[band].y;
  const plan=sector.plans[band],dock=plan.dock;
  const pad={x:sector.ox+dock.x,y:y+.14,z:sector.oz+dock.z,dock,band,cx,cz};
  if(Math.abs(p.y-pad.y)<1.9 && Math.abs(p.x-pad.x)<=dock.w/2 && Math.abs(p.z-pad.z)<=dock.d/2){
    return {kind:"pad",...pad,spaceport:band===TOP && Boolean(sector.shaft)};
  }
  for(const place of sector.themeDocks){
    if(Math.abs(p.y-place.y)<1.9 && Math.abs(p.x-place.x)<=place.w/2 && Math.abs(p.z-place.z)<=place.d/2){
      return {kind:"pad",...place,band,cx,cz};
    }
  }
  for(const {pad,walkIn} of sector.deckEntrances[band]){
    if(pad && !walkIn && Math.abs(p.y-pad.y)<1.9 && Math.abs(p.x-pad.x)<=pad.w/2 && Math.abs(p.z-pad.z)<=pad.d/2){
      return {kind:"pad",...pad,band,cx,cz,deckTower:true};
    }
  }
  const station={x:sector.ox+STOP_X,y:y+RAIL_Y,z:sector.oz+STOP_Z,band,cx,cz};
  if(!plan.complex && Math.abs(p.y-station.y)<1.25 && Math.abs(p.x-station.x)<25 && Math.abs(p.z-station.z)<11){
    return {kind:"rail",...station};
  }
  return null;
}

function segmentClear(a: Position,b: Position,hit: CollisionCheck){
  const count=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/2.4);
  for(let i=0;i<=count;i++){
    const t=i/Math.max(1,count),y=lerp(a.y,b.y,t);
    if(hit(lerp(a.x,b.x,t),lerp(a.z,b.z,t),y)) return false;
  }
  return true;
}

function approachPlan(pad: GroundPad,hit: CollisionCheck){
  const land={x:pad.x,y:pad.y+landHeight,z:pad.z};
  const heights=pad.deckTower?[38,20,9,65,112,185,300]:[63,117,185,300,388];
  for(const height of heights){
    const approach={...land,y:land.y+height};
    if(!segmentClear(approach,land,hit)) continue;
    for(let i=0;i<16;i++){
      const a=Math.PI+i*Math.PI/8;
      const far={x:land.x+Math.sin(a)*332,y:approach.y+(pad.deckTower?0:28),z:land.z+Math.cos(a)*332};
      if(segmentClear(far,approach,hit)) return [far,approach,land];
    }
  }
  return null;
}

function callShip(pad: GroundPad | OrbitPad){
  if(recall){
    notify("Аэрокар уже на подлёте");
    return;
  }
  if(distances(state.ship,pad)<10 && Math.abs(state.ship.y-pad.y-landHeight)<4){
    notify("Аэрокар уже на площадке");
    return;
  }
  const clear: CollisionCheck=(x,z,y)=>collision(x,z,y-.72,y+.72,1.2);
  let points;
  if(pad.kind==="orbit"){
    const land={x:pad.x,y:pad.y+landHeight,z:pad.z};
    const approach={...land,y:land.y+12,z:land.z+102};
    const far={...land,y:land.y+23,z:land.z+412};
    if(segmentClear(far,approach,clear) && segmentClear(approach,land,clear)) points=[far,approach,land];
  }else points=approachPlan(pad,clear);
  if(!points){
    notify("Диспетчер не нашёл свободный заход. Вызови аэрокар с соседней площадки.");
    return;
  }
  const previous={...state.ship};
  const yaw=Math.atan2(points[0].x-pad.x,points[0].z-pad.z);
  state.ship={...points[0],yaw};
  recall={points,previous,yaw,started:performance.now()};
  notify("Аэрокар вызван · посадка через 8 с");
}

function updateRecall(now: number){
  if(!recall) return;
  const {points,started,yaw}=recall;
  const t=(now-started)/1000;
  const horizontal=t<5.4;
  const a=points[horizontal?0:1],b=points[horizontal?1:2];
  const pct=smoothstep(0,horizontal?5.4:2.6,horizontal?t:t-5.4);
  Object.assign(state.ship,{x:lerp(a.x,b.x,pct),y:lerp(a.y,b.y,pct),z:lerp(a.z,b.z,pct),yaw});
  if(t>=8){
    recall=null;
    notify("Аэрокар сел на площадку");
    save();
  }
}

function railDestinations(stop: RailStop){
  return [-1,1].flatMap(dir=>{
    const candidates: RailDestination[]=[];
    for(let i=1;i<=9 && candidates.length<2;i++){
      const cx=stop.cx+i*dir;
      if(complexAt(state.seed,cx,stop.cz,stop.band)) continue;
      candidates.push({...stop,cx,x:cx*SIZE+STOP_X,dir});
    }
    return candidates;
  });
}

function startTrain(stop: RailStop,destination: RailDestination){
  journey={kind:"rail",start:stop,end:destination,started:performance.now(),duration:4.7+Math.min(4,Math.abs(destination.cx-stop.cx)*.92)};
  closePanel(false);
  resetInput();
}

function hyperliftDestination(shaft: Pick<Position, "x" | "z">,band: number,theme: ThemedLevel | null){
  const cx=chunkCoord(shaft.x),cz=chunkCoord(shaft.z);
  const sectorAt=(x: number,z: number)=>sectors.get(chunkKey(x,z))??buildSector(state.seed,x,z,false);
  if(!theme){
    const sector=sectorAt(cx,cz),{dock}=sector.plans[band];
    return {x:sector.ox+dock.x,y:LEVELS[band].y+.14,z:sector.oz+dock.z};
  }
  for(let distance=0;distance<=2;distance++){
    for(let dx=-distance;dx<=distance;dx++) for(let dz=-distance;dz<=distance;dz++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==distance) continue;
      const dock=sectorAt(cx+dx,cz+dz).themeDocks.find(d=>d.theme===theme.id);
      if(dock) return dock;
    }
  }
  return null;
}
function canyonDestination(pad: GroundPad){
  const band=pad.band;
  const cx=chunkCoord(pad.x),cz=chunkCoord(pad.z);
  const index=band===TOP?"surface":canyonAt(pad.y)?.index??0;
  for(let distance=0;distance<=2;distance++){
    const candidates: ReturnType<typeof buildSector>["themeDocks"]=[];
    for(let dx=-distance;dx<=distance;dx++) for(let dz=-distance;dz<=distance;dz++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==distance) continue;
      const x=cx+dx,z=cz+dz;
      const sector=sectors.get(chunkKey(x,z))??buildSector(state.seed,x,z,false);
      candidates.push(...sector.themeDocks.filter(d=>d.band===band && d.canyon===index));
    }
    if(candidates.length) return candidates.sort((a,b)=>distances(a,pad)-distances(b,pad))[0];
  }
  return null;
}

function startHyperlift(pad: GroundPad,band: number,theme: ThemedLevel | null=null,destination: Arrival | null=null){
  const shaft=nearestShaft(state.seed,pad);
  const end=destination??hyperliftDestination(shaft,band,theme);
  if(!end) return;
  journey={kind:"hyper",start:pad,end,shaft,band,title:destination?"Причал над каньоном":theme?.title??LEVELS[band].title,started:performance.now(),
    duration:4.2+Math.min(2.3,Math.abs(end.y-pad.y)/22000)};
  closePanel(false);
  resetInput();
}

function startFloorTrip(floor: number){
  if(!interior) return;
  const {building,floor:currentFloor}=interior;
  if(!Number.isInteger(floor) || floor<0 || floor>=building.floors) return;
  if(building.sections && !building.sections.some(section=>section.includes(currentFloor) && section.includes(floor))) return;
  if(floor===currentFloor){closePanel(true);return;}
  const duration=850+Math.min(850,Math.abs(floor-currentFloor)*24);
  floorTrip={building,floor,started:performance.now(),duration};
  Object.assign(interior.p,{x:interior.lift.x,y:0,z:interior.lift.z+.45});
  state.yaw=Math.PI;
  closePanel(false);
  resetInput();
}

function showTransit(label: ""): void;
function showTransit(label: string,detail: string,pct: number): void;
function showTransit(label: string,detail?: string,pct?: number){
  const el=$("journey");
  el.hidden=!label;
  if(!label || detail===undefined || pct===undefined) return;
  const title=$("journey-label"),subtitle=$("journey-detail");
  if(title.textContent!==label) title.textContent=label;
  if(subtitle.textContent!==detail) subtitle.textContent=detail;
  $<HTMLProgressElement>("journey-progress").value=pct;
}

function updateFloorTrip(now: number){
  if(!floorTrip) return;
  const {building,floor,started,duration}=floorTrip;
  const progress=clamp((now-started)/duration,0,1);
  if(progress===1){
    floorTrip=null;
    showTransit("");
    openBuilding(building,floor,true);
    return;
  }
  showTransit(building.stationDeck===undefined?"Лифт здания":"Лифт станции","Этаж "+(floor+1),progress);
}

type GroundRide = {
  x: number; y: number; z: number; yaw: number; pitch: number; label: string;
  train: TrainPose | null;
  shuttle?: false;
  remaining?: number;
};

type Ride = GroundRide | ReturnType<typeof sampleShuttle>;

function sampleJourney(j: Journey,t: number): Ride{
  if(j.kind==="shuttle") return sampleShuttle(j,t);
  if(j.kind==="hyper"){
    const {start,end}=j;
    const y=lerp(start.y+19,end.y+19,smoothstep(0,1,t));
    return {x:j.shaft.x,y,z:j.shaft.z,train:null,yaw:0,pitch:end.y>start.y?.18:-.18,label:"Межъярусный гиперлифт"};
  }
  const {start,end}=j,dir=end.dir,board=.34;
  const trainX=t<board?lerp(start.x-dir*245,start.x,smoothstep(0,board,t)):
    lerp(start.x,end.x,smoothstep(board,1,t));
  const train={x:trainX,y:start.y-.24,z:start.cz*SIZE+RAIL_Z,dir};
  if(t<board){
    const player=state.player;
    const yaw=Math.atan2(player.x-train.x,player.z-train.z);
    const remaining=Math.abs(train.x-j.end.x)-Math.abs(j.end.x-j.start.x);
    return {...player,train,yaw,pitch:-.025,label:"Поезд подходит к платформе",remaining};
  }
  return {x:trainX-dir*25,y:train.y+8.8,z:train.z-13,train,yaw:-dir*Math.PI*.65,pitch:-.19,label:"Поезд · квартал "+end.cx};
}

function updateJourney(now: number){
  if(!journey) return null;
  const t=clamp((now-journey.started)/(journey.duration*1000),0,1);
  if(t===1){
    const {end,kind}=journey;
    const arrival=kind==="rail"?"квартал "+end.cx+" / "+end.cz:journey.title;
    state.player={x:end.x,y:end.y,z:end.z};
    if(kind==="shuttle" || kind==="hyper" && (end.theme || end.canyon!==undefined)){
      state.yaw=end.yaw??state.yaw;
      state.pitch=.06;
    }
    landAtPlayer();
    journey=null;
    showTransit("");
    stream(end.x,end.y,end.z);
    survey();
    updateHUD();
    notify("Прибытие · "+arrival);
    save();
    return null;
  }
  const p=sampleJourney(journey,t);
  const detail=journey.kind==="shuttle"?orbitalHeight(p.y)+" · "+journey.title:journey.kind==="hyper"?
    Math.round(p.y).toLocaleString("ru-RU")+" м · "+journey.title:
    Math.round(("remaining" in p?p.remaining:undefined)??Math.abs(journey.end.x-p.train!.x)).toLocaleString("ru-RU")+" м до станции";
  showTransit(p.label,detail,t);
  return p;
}

function renderRail(train: TrainPose | null){
  trainVisual=train;
  trainGroup.visible=Boolean(train);
  if(!train) return;
  trainGroup.position.set(train.x-origin.x,train.y-origin.y,train.z-origin.z);
  trainGroup.rotation.y=train.dir>0?0:Math.PI;
}

function transportPanel(body: HTMLElement){
  const location=transportAt();
  if(!location){
    body.textContent="Подойди к посадочной площадке или к платформе поезда.";
    return;
  }
  const list=document.createElement("div");
  list.className="transport-list";
  const action=(title: string,detail: string,run: () => void)=>{
    const button=document.createElement("button");
    const text=document.createElement("strong"),sub=document.createElement("small");
    text.textContent=title;
    sub.textContent=detail;
    button.append(text,sub);
    button.addEventListener("click",run);
    list.append(button);
  };
  if(location.kind==="shuttle"){
    const {station,pier}=location;
    const distance=station?orbitDistance:distances;
    const sites=nearbyOrbit(pier,station?1:2).sort((a,b)=>distance(a,pier)-distance(b,pier));
    if(station){
      action("Шаттл · Космопорт Гребня","Спуск на поверхность",()=>startShuttle(portNear(pier),station,true));
      for(const site of sites.filter(s=>s.id!==station.id && orbitDistance(s,station)<=STATION_VIEW_RANGE)){
        action("Шаттл · "+site.title,orbitalHeight(site.y),()=>startStationShuttle(station,site));
      }
    }else{
      const routes=[...ORBIT_NAMES.map((_,type)=>sites.find(site=>site.type===type && aboveRidge(site.y)<540000)),
        sites.find(site=>aboveRidge(site.y)>=560000)];
      for(const site of routes.filter(site=>site!==undefined)){
        action("Шаттл · "+site.title,orbitalHeight(site.y),()=>startShuttle(location.pier,site));
      }
    }
  }else if(location.kind==="orbit"){
    action("Вызвать аэрокар","Заход через защитное поле и посадка в ангаре",()=>{
      closePanel(true);
      callShip(location);
    });
  }else if(location.kind==="pad"){
    if(location.spaceport){
      action("Причал шаттла","Отдельная площадка к югу от посадки",()=>closePanel(true));
    }
    action("Вызвать аэрокар","Аэрокар зайдёт издалека и сядет на эту площадку",()=>{
      closePanel(true);
      callShip(location);
    });
    if(!location.deckTower){
      action("Гиперлифт · Причал над каньоном","Мост над воздушными трассами",()=>{
        const dock=canyonDestination(location);
        if(dock) startHyperlift(location,location.band,null,dock);
        else notify("На этом участке ближайшие причалы закрыты");
      });
    }
    if(!location.deckTower || location.canyon!==undefined){
      const destinations: { band: number; y: number; title: string; theme?: (typeof THEMED_LEVELS)[number] }[]=[
        ...LEVELS.map((level,band)=>({...level,band})),...THEMED_LEVELS.map(theme=>({...theme,y:themedAltitude(theme),theme})),
      ];
      for(const {band,y,title,theme} of destinations.sort((a,b)=>a.y-b.y)){
        if(theme?location.theme===theme.id:!location.theme && location.canyon===undefined && band===location.band) continue;
        action("Гиперлифт · "+title,Math.round(y).toLocaleString("ru-RU")+" м над основанием",()=>startHyperlift(location,band,theme));
      }
    }
  }else{
    for(const stop of railDestinations(location)){
      action("Поезд · квартал "+stop.cx+" / "+stop.cz,
        (stop.dir>0?"На восток":"На запад")+" · "+Math.abs(stop.x-location.x).toLocaleString("ru-RU")+" м",
        ()=>startTrain(location,stop));
    }
  }
  body.append(list);
}

export {
  journey, recall, floorTrip, trainVisual, resetTransit, setJourney, cancelRecall, trainParts,
  transportAt, callShip, updateRecall, startFloorTrip, showTransit, updateFloorTrip, updateJourney,
  renderRail, transportPanel,
};

export type { Ride };
