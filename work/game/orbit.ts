import * as THREE from "three";
import { concoursePlan } from "../world/layout.ts";
import { closePanel } from "../ui/panels.ts";
import {
  $, activePosition, cameraMotion, found, guideArrow, markDirty, notify, resetFlight, resetInput,
  save, sectors, state, touch,
} from "./play.ts";
import {
  color, discardSector, drawBands, dummy, makeGeometry, origin, renderSector, scene, webgl,
} from "../render/render.ts";
import { shuttlePier, surfaceShuttlePier } from "../world/spaceport.ts";
import { cancelRecall, journey, setJourney } from "./transit.ts";
import type { Ride } from "./transit.ts";
import { LEVELS, RIDGE_Y, SIZE, TOP } from "../world/world-constants.ts";
import {
  MAT, buildingKey, chunkCoord, chunkKey, distances, hash, landHeight, lerp, nearestShaft, randomFor,
  shaftIn, smoothstep,
} from "../world/world.ts";
import type { Building, LandingPad, Position, WorldBox } from "../world/world-types.ts";

type OrbitSite = ReturnType<typeof orbitSites>[number];
type OrbitStation = OrbitSite & {
  solids: WorldBox[];
  floors: WorldBox[];
  entries: Building[];
  pressure: Pick<LandingPad, "x" | "z" | "w" | "d">[];
};
type OrbitSector = ReturnType<typeof buildOrbitSector> & { seed: string; visible?: boolean; mesh: THREE.Group | null };
type ShuttlePier = ReturnType<typeof shuttlePier>;
type ShuttlePath = [Position, Position, Position, Position][];
type ShuttleJourney = {
  kind: "shuttle";
  depart: ShuttlePier;
  arrive: ShuttlePier;
  path: ShuttlePath;
  returning: boolean;
  end: ShuttlePier["board"];
  started: number;
  duration: number;
  title: string;
  label: string;
};
type ShuttleSchedule = {
  seed: string;
  cx: number;
  cz: number;
  path: ShuttlePath;
  duration: number;
  layover: number;
  phase: number;
};
type ShipPose = Position & { heading: number; pitch: number };
type TrafficPart = ShipPose & Pick<WorldBox, "w" | "h" | "d" | "color" | "shape"> & { glow: boolean };

const ORBIT_CELL=17800;
const STATION_VIEW_RANGE=6650;
const ORBIT_EDGE=RIDGE_Y+6450;
const VACUUM_Y=RIDGE_Y+74000;
const ORBIT_LIMIT=RIDGE_Y+614000;
const ORBIT_NAMES=["Кольцевая станция","Торговый узел","Орбитальная верфь"];
const orbitalFog=new THREE.Color(0x101d30);
const ORBIT_COLORS=[0x8feaff,0xffcb8b,0xff9273];
const orbitSectors=new Map<string, OrbitSector>();
const orbitCoord=(n: number)=>Math.floor((n+ORBIT_CELL/2)/ORBIT_CELL);
let orbitTarget: OrbitSite | null=null,orbitTrafficParts: TrafficPart[]=[];
const aboveRidge=(y: number)=>Math.max(0,y-RIDGE_Y);
const orbitalHeight=(y: number)=>(aboveRidge(y)/1000).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км над Гребнем";
const orbitDistance=(a: Position,b: Position)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const SHUTTLE_HEIGHT=4.7;

function orbitSites(seed: string,cx: number,cz: number){
  const r=randomFor(seed,cx,cz,"orbital-groups");
  const count=r()<.45?2:3;
  const phase=r()*Math.PI*2;
  const offsetX=lerp(-850,850,r()),offsetZ=lerp(-850,850,r());
  const upper=(cx+2*cz+hash(seed)%4)%4===0;
  const shelf=upper?lerp(564000,588000,r()):lerp(515000,535000,r());
  const start=(hash(seed+"/orbital-forms")+cx+cz)%3;
  return Array.from({length:count},(_,i)=>{
    const angle=phase+i*Math.PI*2/3;
    const spread=lerp(2420,3020,r());
    const x=cx*ORBIT_CELL+offsetX+Math.cos(angle)*spread;
    const z=cz*ORBIT_CELL+offsetZ+Math.sin(angle)*spread;
    const y=RIDGE_Y+Math.round(shelf+lerp(-740,740,r()));
    const type=(start+3+i)%3;
    const id="orbit-group:"+cx+":"+cz+":"+i;
    return {id,cx,cz,x,y,z,type,orbit:true,title:ORBIT_NAMES[type]+" №"+(100+hash(seed+"/"+id)%900),
      pad:{x:x+8,y:y+.08,z:z+379,w:87,d:108},shuttlePier:shuttlePier(id+":shuttle",x+109,y+.08,z+416,Math.PI,64,94)};
  });
}
function nearbyOrbit(p: Pick<Position, "x" | "z">,radius=1){
  const cx=orbitCoord(p.x),cz=orbitCoord(p.z),sites: OrbitSite[]=[];
  for(let dz=-radius;dz<=radius;dz++) for(let dx=-radius;dx<=radius;dx++){
    sites.push(...(orbitSectors.get(chunkKey(cx+dx,cz+dz))?.stations??orbitSites(state.seed,cx+dx,cz+dz)));
  }
  return sites;
}

function migrateOrbit(){
  if(state.orbitLayout===2) return;
  const oldPlaces=[...found.values()].filter(place=>place.orbit && place.id.startsWith("orbit:"));
  const moveTo=(place: Position & { type?: number })=>{
    const candidates=nearbyOrbit(place,1);
    const sameType=candidates.filter(station=>place.type!==undefined && station.type===place.type-22);
    return (sameType.length?sameType:candidates).reduce((a,b)=>orbitDistance(place,a)<orbitDistance(place,b)?a:b);
  };
  const oldStation=(p: Position)=>oldPlaces.find(place=>Math.abs(p.y-place.y)<57 &&
    Math.abs(p.x-place.x)<85 && p.z-place.z>175 && p.z-place.z<520);
  const oldPlayer=oldStation(state.player);
  const inside=state.inside?.orbit?state.inside:null;
  if(!state.flying && state.player.y>=VACUUM_Y){
    const from=oldPlayer??state.player,station=moveTo(from);
    state.player={x:station.x-23,y:station.pad.y,z:station.z+392};
    if(inside){
      const suffix=inside.id.split(":").at(-1);
      const use=suffix==="cargo" || suffix==="work"?station.type===2?"work":"cargo":suffix;
      state.inside={...inside,id:station.id+":"+use,cx:station.cx,cz:station.cz};
    }
  }
  const oldShip=oldStation(state.ship);
  if(oldShip){
    const station=moveTo(oldShip);
    const {x,y,z}=station.pad;
    state.ship={...state.ship,x,y:y+landHeight,z};
  }
  for(const place of oldPlaces){
    const station=moveTo(place);
    const {id,x,y,z,title,type}=station;
    found.delete(place.id);
    found.set(id,{...place,id,x,y,z,title,type:22+type});
  }
  state.orbitLayout=2;
}
function buildOrbitSector(seed: string,cx: number,cz: number){
  const stations=orbitSites(seed,cx,cz).map<OrbitStation>(site=>({...site,solids:[],floors:[],entries:[],pressure:[]}));
  const ox=cx*ORBIT_CELL,oz=cz*ORBIT_CELL,boxes: WorldBox[]=[];
  for(const s of stations){
    const accent=ORBIT_COLORS[s.type],paint=[0x476878,0x646276,0x765957][s.type];
    const armor=0x354858,edge=0x8199a4;
    const areas=s.pressure;
    let owner=0;
    const add=(x: number,h: number,z: number,w: number,height: number,d: number,color: number,
      material=MAT.steel,shape="",angle=0,solid=false,walk=false)=>{
      const box={x:s.x+x-ox,y:s.y+h,z:s.z+z-oz,w,h:height,d,color,material,shape,angle,roll:0,owner};
      boxes.push(box);
      if(solid) s.solids.push(box);
      if(walk) s.floors.push(box);
    };
    const beam=(ax: number,az: number,bx: number,bz: number,y: number,w: number,h: number,tint: number,
      material=MAT.steel,solid=false)=>{
      const dx=bx-ax,dz=bz-az;
      add((ax+bx)/2,y,(az+bz)/2,w,h,Math.hypot(dx,dz)+.35,tint,material,"",Math.atan2(dx,dz),solid);
    };
    const deck=(x: number,z: number,w: number,d: number,roof: number)=>{
      areas.push({x,z,w,d});
      add(x,-2.14,z,w,4.44,d,armor,MAT.deck,"",0,true,true);
      add(x,roof+1.25,z,w+.4,2.5,d,paint,MAT.panel,"",0,true);
    };
    const sideWall=(x: number,start: number,end: number,roof: number,thick: number,doors: [number, number, number][] = [])=>{
      const panel=(a: number,b: number,bottom: number)=>add(x,(bottom+roof)/2,(a+b)/2,thick,roof-bottom,b-a,paint,MAT.panel,"",0,true);
      let cursor=start;
      for(const [a,b,height] of doors){
        panel(cursor,a,0);
        panel(a,b,height);
        cursor=b;
      }
      panel(cursor,end,0);
    };
    if(s.type===0){
      const radius=473,center=-134;
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6,b=a+Math.PI/6;
        const x=Math.sin(a)*radius,z=center+Math.cos(a)*radius;
        const u=Math.sin(b)*radius,v=center+Math.cos(b)*radius;
        beam(x,z,u,v,97,88,58,paint,MAT.panel,true);
        beam(x,z,u,v,119,91,2.1,accent,MAT.light);
        beam(x,z,u,v,68.3,87,1.8,accent,MAT.light);
        if(i%3===0){
          beam(x,z,0,center,96,44,27,armor,MAT.steel,true);
          add(x,94,z,107,81,109,edge,MAT.steel,"oct",0,true);
          add(x,136,z,82,5,85,accent,MAT.light,"oct");
        }
      }
      add(0,89,center,228,173,228,paint,MAT.panel,"rotunda",0,true);
      add(0,183,center,164,45,165,edge,MAT.steel,"observatory");
      add(0,186,center,168,4,169,accent,MAT.light,"rotunda");
      add(0,96,132,51,43,261,armor,MAT.steel,"oct",0,true);
    }else if(s.type===1){
      add(0,16,-181,193,118,650,paint,MAT.panel,"oct",0,true);
      add(0,78,-191,164,15,537,accent,MAT.light,"oct");
      add(0,103,-205,88,45,488,edge,MAT.panel,"blade",0,true);
      for(const row of [-298,-51,88]) for(const dir of [-1,1]){
        const w=row===-51?452:353;
        add(dir*253,66,row,w,52,84,armor,MAT.steel,"oct",0,true);
        add(dir*(w*.44+153),78,row,w*.55,59,103,paint,MAT.glasswall,"observatory",0,true);
        add(dir*(w*.44+153),82,row,w*.57,3.8,105,accent,MAT.light,"octRim");
        add(dir*103,38,row,31,96,34,edge,MAT.panel,"oct");
      }
    }else{
      for(const dir of [-1,1]){
        add(dir*286,54,-185,88,111,817,paint,MAT.panel,"oct",0,true);
        add(dir*285,111,-194,62,18,790,edge,MAT.steel,"oct");
        add(dir*241,69,-180,2.8,4.2,788,accent,MAT.light);
        for(const z of [-531,-365,-180,36]){
          add(dir*212,46,z,139,28,38,armor,MAT.steel,"oct",0,true);
          add(dir*337,92,z,60,78,59,edge,MAT.steel,"blade",0,true);
          add(dir*215,60,z,125,2.2,34,accent,MAT.light);
        }
      }
      for(const z of [-545,218]){
        add(0,104,z,608,32,55,armor,MAT.panel,"oct",0,true);
        add(0,123,z,571,4.1,48,accent,MAT.light,"oct");
      }
      add(0,24,-194,126,69,481,0x879399,MAT.steel,"shuttle",0,true);
      add(0,-18,-377,82,22,44,0x71d9ff,MAT.light,"oct");
      for(const x of [-105,105]) add(x,48,-195,65,21,379,edge,MAT.panel,"oct");
    }

    // The projected field at the end of the pressurised bay admits ships.
    add(0,-5,351,113,10.16,196,armor,MAT.deck,"",0,true,true);
    areas.push({x:0,z:348.85,w:110,d:189.7});
    add(0,-15,343,137,19,197,paint,MAT.steel,"flare",0,true);
    add(0,49,350,119,8,195,paint,MAT.panel,"",0,true);
    for(const dir of [-1,1]) add(dir*35.5,23,253,40,46,2.4,paint,MAT.panel,"",0,true);
    add(0,27.8,253,32,36.4,2.4,paint,MAT.panel,"",0,true);
    sideWall(-55,253,447,46,4.2,[[361.8,372.2,6.6]]);
    sideWall(55,253,447,46,4.2,s.type===2?[[391,422,16]]:[[322.8,333.2,6.6],[391,422,16]]);
    for(const dir of [-1,1]){
      add(dir*54.3,24,443,5.9,48,7.8,edge,MAT.steel,"oct",0,true);
      add(dir*51,22,443,.72,43,4,0x90ebff,MAT.light);
      add(dir*23,.119,391,.46,.076,91,accent,MAT.light);
      for(let z=273;z<431;z+=23){
        add(dir*53,43,z,.58,.34,12,accent,MAT.light);
        add(dir*40,.11,z,6.1,.08,.54,0xffb276,MAT.deck);
      }
    }
    add(0,48.2,444,113,5.6,8.2,edge,MAT.steel,"",0,true);
    add(0,45.21,443,105,.31,3,0x90ebff,MAT.light);
    add(0,.15,443,100,.10,1.18,0x90ebff,MAT.light);
    for(const x of [-8,24]) for(const z of [357,402]){
      add(x,.14,z,9,.09,.43,accent,MAT.light);
      add(x+Math.sign(x)*4.2,.14,z, .43,.09,7,accent,MAT.light);
    }
    add(-28,1.37,402,4.6,2.52,2.4,edge,MAT.steel,"propPanel",0,true);
    add(-28,2.2,403.06,2.2,.65,.16,accent,MAT.light);
    for(const dir of [-1,1]){
      const x=dir*41;
      add(x,.45,292,11.8,.78,27.5,edge,MAT.deck,"",0,true);
      add(x,3.8,295,8.6,6.8,13.2,paint,MAT.steel,s.type===2?"propCargo":"propRibs",0,true);
      add(x,2.55,283,8.25,4.2,6.1,armor,MAT.steel,"propCargo",0,true);
      add(x,6.91,301.94,7.3,.27,.25,accent,MAT.light);
    }

    const pier=s.shuttlePier;
    const dockX=pier.x-s.x,dockZ=pier.z-s.z;
    deck(67,406.5,31,30.5,16);
    for(const z of [391.1,421.9]){
      add(67,7.99,z,31,15.95,1.3,armor,MAT.steel,"",0,true);
      add(67,14.9,z+(z<406.5?.71:-.71),27,.45,.2,accent,MAT.light);
    }
    deck(dockX,dockZ,64,94,34);
    add(dockX,-9,dockZ,67,13,97,paint,MAT.steel,"flare",0,true);
    add(dockX,17.1,369.3,64,34.2,1.5,armor,MAT.panel,"",0,true);
    sideWall(141.3,369,463,34.2,2.5);
    sideWall(77.1,369,463,34.2,2.2,[[391,422,16]]);
    for(const x of [78.4,139.5]){
      add(x,16.9,462.5,1.4,34,4,0x83a0af,MAT.steel,"",0,true);
      add(x+(x<dockX?.81:-.81),17,462.9,.26,32,2.7,0xa0efff,MAT.light);
    }
    add(dockX,32.8,462,61,2.4,4.1,edge,MAT.steel,"",0,true);
    add(dockX,31.54,462.2,60,.32,2.8,0xa0efff,MAT.light);
    add(dockX,.16,461,61,.12,1.1,0xa0efff,MAT.light);
    add(dockX,7.35,370.3,28,5,.3,0xffffff,MAT.sign+15);
    for(const side of [-1,1]){
      add(dockX+side*9.5,.15,dockZ,.46,.12,43,accent,MAT.light);
      add(dockX,.15,dockZ+side*21.5,19,.12,.43,accent,MAT.light);
    }
    add(dockX-16,.139,dockZ+2,13,.1,17,0xa5a2a4,MAT.grating);
    add(dockX-15,1.42,dockZ+15,1.5,2.65,1.47,edge,MAT.steel,"propPanel",0,true);
    add(dockX-15,2.69,dockZ+15.85,1.25,.25,.18,0xa0efff,MAT.light);

    deck(0,229,32,60,9.6);
    for(const x of [-15.5,15.5]){
      add(x,5.14,229,2,10.3,60,paint,MAT.steel,"",0,true);
      add(x*.95,7.25,229,.33,.41,53,accent,MAT.light);
    }

    const rooms=[
      {use:"market",title:"Торговая галерея",x:-50.8,z:367,cx:-82,cz:367,w:58,d:49,heading:Math.PI/2,sign:0},
    ];
    if(s.type===2){
      deck(0,152.5,32,94,12);
      deck(0,93,233,29.8,15.8);
      add(0,8.85,260.05,19.7,3.8,.4,0xffffff,MAT.sign+12);
      add(0,6.65,259.89,20.2,.27,.25,accent,MAT.light);
      for(const side of [-1,1]){
        add(side*15.3,6.1,153,1.5,12,93,paint,MAT.steel,"",0,true);
        add(side*14.43,4.2,153,.22,.46,87,accent,MAT.light);
        add(side*65.6,7.9,107.5,100.8,15.8,1.3,paint,MAT.steel,"",0,true);
        deck(side*100,-163,30,515.9,15.8);
        add(side*85.4,.75,-173,1,1.5,500,armor,MAT.steel,"",0,true);
        add(side*84.84,1.59,-173,.32,.21,497,accent,MAT.light);
        add(side*85.1,14.2,-173,1.45,3.8,500,paint,MAT.steel,"",0,true);
        add(side*85.35,7.2,-173,1.04,12.6,500,0x354e60,MAT.glasswall,"",0,true);
        for(const z of [-407,-345,-278,-216,-148,-75,-12,58]){
          add(side*85.2,7.8,z,1.43,15.3,2.1,armor,MAT.steel,"",0,true);
          add(side*100,12.9,z,25,.5,1.6,accent,MAT.light);
        }
        const entryZ=side>0?-127:-222;
        sideWall(side*115,-421,78.5,15.8,1.45,[[entryZ-5.2,entryZ+5.2,6.6]]);
        add(side*100,7.9,-420.5,30,15.8,1.2,armor,MAT.panel,"",0,true);
        add(side*116.2,7.9,93,1.3,15.8,29.8,armor,MAT.panel,"",0,true);
      }
      add(0,1.0,78.58,170,2,.75,armor,MAT.steel,"",0,true);
      add(0,2.08,78.58,169,.16,.29,accent,MAT.light);
      rooms.push(
        {use:"work",title:"Цех сборки кораблей",x:111.2,z:-127,cx:157,cz:-127,w:80,d:78,heading:-Math.PI/2,sign:12},
        {use:"view",title:"Смотровая галерея верфи",x:-111.2,z:-222,cx:-144,cz:-222,w:52,d:54,heading:Math.PI/2,sign:6}
      );
    }else{
      for(const side of [-1,1]) add(side*10.55,4.8,199.5,10.9,9.6,1.6,paint,MAT.panel,"",0,true);
      add(0,8.1,199.5,10.2,3,1.6,paint,MAT.panel,"",0,true);
      rooms.push(
        {use:"cargo",title:"Грузовой терминал",x:50.8,z:328,cx:82,cz:328,w:65,d:50,heading:-Math.PI/2,sign:5},
        {use:"view",title:"Обзорная галерея",x:0,z:199.6,cx:0,cz:170,w:58,d:47,heading:0,sign:6}
      );
    }
    for(const room of rooms){
      const {x,z,heading,title,use,sign,w,d}=room,rx=room.cx,rz=room.cz;
      const id=s.id+":"+use;
      owner=buildingKey(id);
      add(rx,9.3,rz,heading?d:w,20.6,heading?w:d,paint,MAT.glasswall,"",0,true);
      add(rx,21.4,rz,heading?d+3:w+3,4.0,heading?w+3:d+3,armor,MAT.steel,"oct",0,true);
      add(rx,-2.4,rz,heading?d:w,5.8,heading?w:d,edge,MAT.panel,"oct",0,true);
      owner=0;
      const axisX=Math.round(Math.sin(heading)),axisZ=Math.round(Math.cos(heading));
      const length=Math.hypot(x-rx,z-rz)-d/2;
      const mx=x-axisX*(length-.3)/2,mz=z-axisZ*(length-.3)/2;
      deck(mx,mz,axisX?length+1.5:10.4,axisX?10.4:length+1.5,6.6);
      for(const side of [-1,1]){
        add(mx+axisZ*5.0,3.28,mz-axisX*5.0,.48,6.56,length+1.04,edge,MAT.panel,"",heading,true);
        add(x+axisZ*4.74,2.58,z-axisX*4.74,.34,4.9,.55,accent,MAT.light,"",heading);
      }
      const hatchX=x-axisX*(length-.25),hatchZ=z-axisZ*(length-.25);
      add(hatchX,2.4,hatchZ,8.9,4.8,.32,0x31444c,MAT.steel,"",heading);
      add(x,5.03,z,9.55,.44,.49,accent,MAT.light,"",heading);
      add(x+axisX*1.03,7.3,z+axisZ*1.03,13.4,3.35,.49,0xffffff,MAT.sign+sign,"",heading);
      const door={x:s.x+x,y:s.y+.08,z:s.z+z,floor:0};
      s.entries.push({...door,id,title,use,orbit:true,owner:buildingKey(id),cx,cz,band:TOP,
        centerX:s.x+rx,centerZ:s.z+rz,heading,w,d,entryFloor:0,floors:1,doors:[door],type:22+s.type,
        galleryExit:s.type===2 && use!=="market"});
    }
  }
  return {cx,cz,ox,oz,renderBaseY:stations[0].y,stations,bands:LEVELS.map((_,i)=>i===TOP?boxes:[])};
}

function streamOrbit(x: number,y: number,z: number){
  const cx=orbitCoord(x),cz=orbitCoord(z);
  const radius=1;
  for(const [key,sector] of orbitSectors){
    if(sector.seed===state.seed && Math.abs(sector.cx-cx)<=radius && Math.abs(sector.cz-cz)<=radius) continue;
    if(sector.mesh) discardSector(sector);
    orbitSectors.delete(key);
  }
  if(y>=RIDGE_Y+498000){
    for(let dz=-radius;dz<=radius;dz++) for(let dx=-radius;dx<=radius;dx++){
      const key=chunkKey(cx+dx,cz+dz);
      if(orbitSectors.has(key)) continue;
      const sector={...buildOrbitSector(state.seed,cx+dx,cz+dz),seed:state.seed,mesh:null};
      orbitSectors.set(key,sector);
    }
  }
  for(const sector of orbitSectors.values()){
    const visible=sector.stations.some(s=>Math.hypot(s.x-x,s.y-y,s.z-z)<STATION_VIEW_RANGE+620);
    sector.visible=visible;
    if(visible && !sector.mesh){
      sector.mesh=renderSector(sector);
      if(webgl) drawBands({...sector,mesh:sector.mesh},TOP);
    }
    if(!sector.mesh) continue;
    sector.mesh.visible=visible;
    sector.mesh.position.set(sector.ox-origin.x,sector.renderBaseY-origin.y,sector.oz-origin.z);
  }
}

function nearbyStationDeck(p: Position){
  const sector=orbitSectors.get(chunkKey(orbitCoord(p.x),orbitCoord(p.z)));
  return sector?.stations.find(s=>Math.abs(p.y-s.y)<55 &&
    s.pressure.some(a=>Math.abs(p.x-s.x-a.x)<a.w/2 && Math.abs(p.z-s.z-a.z)<a.d/2))??null;
}
function orbitPressurized(p: Position){
  const s=nearbyStationDeck(p);
  return Boolean(s && Math.abs(p.y-s.y)<6);
}
function orbitSpans(x: number,z: number,minY: number,maxY: number,r: number,list: "solids" | "floors",
  visit: (top: number,bottom: number) => boolean){
  const cx=orbitCoord(x),cz=orbitCoord(z);
  for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){
    const sector=orbitSectors.get(chunkKey(cx+dx,cz+dz));
    if(!sector) continue;
    for(const s of sector.stations){
      if(Math.abs(x-s.x)>620+r || Math.abs(z-s.z)>685+r || maxY<s.y-115 || minY>s.y+240) continue;
      for(const b of s[list]){
        const top=b.y+b.h/2,bottom=b.y-b.h/2;
        if(top<minY || bottom>maxY) continue;
        const u=x-sector.ox-b.x,v=z-sector.oz-b.z;
        const c=b.angle?Math.cos(b.angle):1,j=b.angle?Math.sin(b.angle):0;
        if(Math.abs(u*c-v*j)<b.w/2+r && Math.abs(u*j+v*c)<b.d/2+r && visit(top,bottom)) return true;
      }
    }
  }
  return false;
}
function orbitCollision(x: number,z: number,bottom: number,top: number,r: number){
  return orbitSpans(x,z,bottom,top,r,"solids",(roof,base)=>bottom<roof-.012 && top>base+.012);
}
function orbitSurface(x: number,z: number,maxY: number){
  let y=-Infinity;
  orbitSpans(x,z,maxY-380,maxY,0,"floors",top=>{if(top<=maxY && top>y) y=top;return false;});
  return y;
}

function vacuumRespawn(){
  const p=activePosition();
  cancelRecall();
  if(state.ship.y<VACUUM_Y){
    const s=nearbyOrbit(p).sort((a,b)=>orbitDistance(p,a)-orbitDistance(p,b))[0];
    state.ship={x:s.pad.x,y:s.pad.y+landHeight,z:s.pad.z,yaw:0};
  }
  state.flying=true;
  state.player={x:state.ship.x,y:state.ship.y-landHeight,z:state.ship.z};
  resetFlight();
  resetInput();
  if(cameraMotion) $("view").animate?.([{opacity:.32},{opacity:1}],{duration:480});
  notify("Гибель · Разгерметизация. Ты снова в аэрокаре");
  save();
}

let orbitalMeshes: Map<string, THREE.InstancedMesh> | null=null;
const shuttleSchedules=new Map<string, ShuttleSchedule>();
function scheduledShuttles(p: Position,now: number){
  if(p.y<RIDGE_Y-180) return [];
  const cx=orbitCoord(p.x),cz=orbitCoord(p.z);
  const ships=[];
  for(const [key,record] of shuttleSchedules){
    if(record.seed!==state.seed || Math.abs(record.cx-cx)>1 || Math.abs(record.cz-cz)>1) shuttleSchedules.delete(key);
  }
  for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++){
    const sx=cx+dx,sz=cz+dz;
    const key=chunkKey(sx,sz);
    let route=shuttleSchedules.get(key);
    if(!route){
      const r=randomFor(state.seed,sx,sz,"shuttle-schedule");
      const sites=orbitSites(state.seed,sx,sz);
      const station=sites[Math.floor(r()*sites.length)];
      const port=orbitalPort({x:station.x+lerp(-1800,1800,r()),z:station.z+lerp(-1700,1700,r())});
      route={seed:state.seed,cx:sx,cz:sz,path:shuttlePath(port,station),
        duration:lerp(49,67,r()),layover:lerp(62,94,r()),phase:Math.floor(r()*540)};
      shuttleSchedules.set(key,route);
    }
    const leg=route.duration+route.layover;
    const cycle=(now+route.phase)%(2*leg);
    const returning=cycle>=leg;
    const t=(cycle%leg)/route.duration;
    if(t>1) continue;
    const pose=shuttlePose(route.path,t,returning);
    if(orbitDistance(p,pose)<5950) ships.push(pose);
  }
  return ships.sort((a,b)=>orbitDistance(p,a)-orbitDistance(p,b)).slice(0,2);
}
function drawOrbitTraffic(p: Position,now: number,ride: Ride | null){
  orbitTrafficParts=[];
  const room=aboveRidge(p.y);
  const addShip=({x,y,z,heading,pitch}: ShipPose,w: number,h: number,d: number,tint: number,variant: number)=>{
    const c=Math.cos(heading),s=Math.sin(heading),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const part=(ox: number,oy: number,oz: number,a: number,b: number,e: number,color: number,shape="",glow=false)=>{
      const up=oy*cp-oz*sp,forward=oy*sp+oz*cp;
      orbitTrafficParts.push({
        x:x+ox*c+forward*s,y:y+up,z:z+forward*c-ox*s,w:a,h:b,d:e,color,shape,heading,pitch,glow
      });
    };
    part(0,0,0,w,h,d,tint,variant===2?"oct":"shuttle");
    part(0,h*.36,-d*.13,w*.53,h*.49,d*.28,0x627f94,"blade");
    for(const dir of [-1,1]){
      part(dir*w*.40,-h*.19,-d*.20,w*.23,h*.66,d*.56,0x435769,"oct");
      part(dir*w*.40,-h*.18,-d*.49,w*.18,h*.42,d*.047,0x8be4ff,"oct",true);
      part(dir*w*.32,h*.16,d*.20,w*.046,h*.085,d*.26,0xffb08e,"",true);
    }
  };
  const parked=(pier: ShuttlePier)=>{
    if(ride?.shuttle && journey?.kind==="shuttle" && (journey.depart.id===pier.id || journey.arrive.id===pier.id)) return;
    addShip({...pier,y:pier.y+SHUTTLE_HEIGHT,heading:pier.yaw,pitch:0},12,7,34,0xaab8c5,0);
    for(const side of [-1,1]) for(const z of [-8,8]){
      orbitTrafficParts.push({x:pier.x+side*3.6,y:pier.y+.84,z:pier.z+z,w:.84,h:1.68,d:2.4,
        color:0x455b68,shape:"oct",heading:pier.yaw,pitch:0,glow:false});
    }
  };
  if(p.y>RIDGE_Y-20 && p.y<RIDGE_Y+1200){
    for(const sector of sectors.values()){
      if(sector.shuttleDock && distances(p,sector.shuttleDock)<960) parked(sector.shuttleDock);
    }
  }
  if(p.y>=VACUUM_Y){
    for(const sector of orbitSectors.values()) for(const station of sector.stations){
      if(orbitDistance(p,station.shuttlePier)<1800) parked(station.shuttlePier);
    }
  }
  if(ride?.shuttle) addShip(ride,12,7,34,0xaab8c5,0);
  for(const shuttle of scheduledShuttles(p,now)) addShip(shuttle,19,10,53,0x9ea9b7,0);
  if(room>2400){
    const belt=Math.floor(room/2400),laneWidth=3600;
    for(let lane=-1;lane<=1;lane++) for(let row=-1;row<=1;row++){
      const k=Math.round(p.x/laneWidth)+row,hashLane=hash(state.seed+"/freight-lane/"+(belt+lane)+"/"+k);
      const shelf=RIDGE_Y+(belt+lane+.53)*2400;
      if(shelf<RIDGE_Y+2200 || Math.abs(shelf-p.y)>3500) continue;
      const sign=hashLane%2===0?1:-1,spacing=4600;
      const travel=sign*(now*(32+hashLane%18)+hashLane%spacing);
      const slot=Math.floor((p.z-travel)/spacing);
      const center=k*laneWidth+((hashLane>>>5)%701)-350;
      for(let offset=0;offset<=1;offset++){
        const z=travel+(slot+offset)*spacing;
        const bend=z/1650+(hashLane%4096)*.003;
        const x=center+310*Math.sin(bend);
        const y=shelf+126*Math.sin(bend*.72);
        const dx=sign*310/1650*Math.cos(bend),dy=sign*126*.72/1650*Math.cos(bend*.72);
        const heading=Math.atan2(dx,sign),pitch=-Math.atan2(dy,Math.hypot(dx,sign));
        addShip({x,y,z,heading,pitch},103+hashLane%73,29+hashLane%16,217+hashLane%242,0x91a3ae,(hashLane+offset)%3);
      }
    }
  }
  if(!webgl) return;
  if(!orbitalMeshes && orbitTrafficParts.length){
    orbitalMeshes=new Map(["","oct","blade","shuttle","emissive","emissive-oct"].map(key=>{
      const glow=key.startsWith("emissive");
      const mesh=new THREE.InstancedMesh(makeGeometry(glow?(key.endsWith("oct")?"oct":""):key),
        new THREE.MeshBasicMaterial({color:0xffffff}),224);
      mesh.frustumCulled=false;
      scene.add(mesh);
      return [key,mesh];
    }));
  }
  if(!orbitalMeshes) return;
  for(const m of orbitalMeshes.values()) m.count=0;
  for(const b of orbitTrafficParts){
    const m=orbitalMeshes.get(b.glow?(b.shape==="oct"?"emissive-oct":"emissive"):b.shape);
    if(!m) continue;
    dummy.position.set(b.x-origin.x,b.y-origin.y,b.z-origin.z);
    dummy.rotation.set(b.pitch,b.heading,0,"YXZ");
    dummy.scale.set(b.w,b.h,b.d);
    dummy.updateMatrix();
    m.setMatrixAt(m.count,dummy.matrix);
    m.setColorAt(m.count++,color.setHex(b.color));
  }
  for(const m of orbitalMeshes.values()) if(m.count){
    m.instanceMatrix.needsUpdate=true;
    if(m.instanceColor) m.instanceColor.needsUpdate=true;
  }
}

function surveyOrbit(p: Position){
  let guide: OrbitSite | null=null,best=Infinity;
  for(const s of nearbyOrbit(p)){
    const gap=orbitDistance(p,s.pad);
    if(gap<best){guide=s;best=gap;}
    if(gap<370 && !found.has(s.id)){
      found.set(s.id,{id:s.id,x:s.x,y:s.y,z:s.z,title:s.title,type:22+s.type,level:TOP,orbit:true});
      notify("Открыто · "+s.title);
      markDirty();
    }
  }
  guide=orbitTarget??guide;
  const station=nearbyStationDeck(p),label=$("shaft"),signal=$("signal");
  signal.hidden=true;
  label.hidden=false;
  if(station && !state.flying){
    const {board}=station.shuttlePier;
    const toPier=Math.round(distances(p,board)),z=p.z-station.z,x=p.x-station.x;
    const yard=station.type===2;
    const shuttle=z<257 && yard?{x:station.x,z:station.z+(z<91?92:263)}:
      x<54 && z<393?{x:station.x+49,z:station.z+406}:board;
    label.textContent=toPier<10?(touch?"Посадка на шаттл":"Посадка на шаттл · E"):
      guideArrow(p,shuttle)+" Причал шаттла · "+toPier+" м";
    let target: Pick<Building, "x" | "z" | "title">=station.entries.slice().sort((a,b)=>distances(p,a)-distances(p,b))[0];
    if(yard && z>111){
      const local=x>55 && z>390?{x:49,z:406}:z>260?{x:0,z:249}:{x:0,z:94};
      target={x:station.x+local.x,z:station.z+local.z,title:"Проход на верфь"};
    }else if(yard && z>77 && x>-18 && x<86){
      target={x:station.x+100,z:station.z+92,title:"Цех сборки кораблей"};
    }
    const distance=Math.round(distances(p,target));
    if(distance>6){
      signal.hidden=false;
      signal.textContent=guideArrow(p,target)+" "+target.title+" · "+distance+" м";
    }
    return;
  }
  if(guide){
    const target=guide.pad;
    const distance=orbitDistance(p,target),vertical=target.y-p.y;
    const direction=Math.abs(vertical)>Math.max(28,distances(p,target)*.5)?vertical>0?"↑":"↓":guideArrow(p,target);
    const unit=distance>999?(distance/1000).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км":Math.round(distance)+" м";
    label.textContent=direction+" Ангар · "+guide.title+" · "+unit;
  }else label.hidden=true;
}

function orbitMapPanel(body: HTMLElement){
  const p=activePosition(), note=document.createElement("p"),list=document.createElement("div");
  note.textContent="Выбери станцию, чтобы поставить указатель на её посадочный ангар.";
  list.className="transport-list";
  const sites=nearbyOrbit(p,1).sort((a,b)=>orbitDistance(p,a.pad)-orbitDistance(p,b.pad));
  for(const site of sites){
    const button=document.createElement("button"),title=document.createElement("strong"),sub=document.createElement("small");
    title.textContent=site.title+(site.id===orbitTarget?.id?" · цель":"");
    sub.textContent=orbitalHeight(site.y)+" · "+(orbitDistance(p,site.pad)/1000).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км до ангара";
    button.append(title,sub);
    button.addEventListener("click",()=>{orbitTarget=site;surveyOrbit(p);closePanel(true);});
    list.append(button);
  }
  if(orbitTarget){
    const button=document.createElement("button");
    button.textContent="Снять указатель";
    button.addEventListener("click",()=>{orbitTarget=null;surveyOrbit(p);closePanel(true);});
    body.append(button);
  }
  body.append(note,list);
}

function portNear(p: Pick<Position, "x" | "z">){
  const last=state.orbitPort;
  const port=orbitalPort(p,last);
  const {cx,cz,dock}=port;
  return surfaceShuttlePier(cx,cz,dock);
}

function orbitalPort(p: Pick<Position, "x" | "z">,last?: { cx: number; cz: number }){
  let cx: number,cz: number;
  if(last){
    ({cx,cz}=last);
  }else{
    const gate=nearestShaft(state.seed,p);
    cx=chunkCoord(gate.x);
    cz=chunkCoord(gate.z);
  }
  const shaft=shaftIn(state.seed,cx,cz);
  const {dock}=concoursePlan(state.seed,cx,cz,TOP,shaft,null,[]);
  return {x:cx*SIZE+dock.x,y:RIDGE_Y+.14,z:cz*SIZE+dock.z,cx,cz,yaw:0,dock};
}

function startShuttle(port: ReturnType<typeof surfaceShuttlePier>,station: OrbitSite,returning=false){
  const depart=returning?station.shuttlePier:port,arrive=returning?port:station.shuttlePier;
  if(!returning) state.orbitPort={cx:port.cx,cz:port.cz};
  shuttleJourney(depart,arrive,shuttlePath(port,station,true),returning,returning?14:15,
    returning?"Космопорт Гребня":station.title,returning?"Возвращение на Гребень":"Выход на орбиту");
}

function startStationShuttle(from: OrbitSite,to: OrbitSite){
  const depart=from.shuttlePier,arrive=to.shuttlePier;
  const start={x:depart.x,y:depart.y+SHUTTLE_HEIGHT,z:depart.z};
  const exit={x:depart.x,y:depart.y+145,z:depart.z+538};
  const end={x:arrive.x,y:arrive.y+SHUTTLE_HEIGHT,z:arrive.z};
  const approach={...end,y:end.y+114,z:end.z+1130};
  const cruise=Math.max(start.y,end.y)+1685;
  const path: ShuttlePath=[
    [start,{...start,z:start.z+90},{...exit,y:start.y+32,z:exit.z-155},exit],
    [exit,{...exit,y:cruise,z:exit.z+782},{...approach,y:cruise,z:approach.z+860},approach],
    [approach,{...approach,z:end.z+817,y:end.y+70},{...end,z:end.z+163},end]
  ];
  shuttleJourney(depart,arrive,path,false,12,to.title,"Перелёт между станциями");
}

function shuttleJourney(depart: ShuttlePier,arrive: ShuttlePier,path: ShuttlePath,returning: boolean,
  duration: number,title: string,label: string){
  cancelRecall();
  orbitTarget=null;
  setJourney({kind:"shuttle",depart,arrive,path,returning,end:arrive.board,started:performance.now(),duration,title,label});
  closePanel(false);
  resetInput();
}

function resetOrbit(){
  for(const sector of orbitSectors.values()) if(sector.mesh) discardSector(sector);
  orbitSectors.clear();
  orbitTarget=null;
}

function shuttlePath(port: Position,station: OrbitSite,passenger=false){
  const dock=passenger?station.shuttlePier:station.pad;
  const launch={x:port.x,y:RIDGE_Y+8200,z:port.z+(passenger?37:0)};
  const approach={x:dock.x,y:dock.y+96,z:dock.z+1230};
  const finish={x:dock.x,y:dock.y+(passenger?SHUTTLE_HEIGHT:5.6),z:dock.z-(passenger?0:3)};
  const start={x:port.x,y:port.y+(passenger?SHUTTLE_HEIGHT:29),z:port.z};
  const climb={...start,y:port.y+43};
  const path: ShuttlePath=[
    [passenger?climb:start,{...launch,y:passenger?RIDGE_Y+175:port.y+100},{...launch,y:RIDGE_Y+3500},launch],
    [launch,{...launch,y:RIDGE_Y+146000},{...approach,z:dock.z+14000},approach],
    [approach,{...approach,z:dock.z+960},{...finish,z:dock.z+332},finish]
  ];
  if(passenger) path.unshift([start,{...start,y:start.y+6},{...climb,y:climb.y-13},climb]);
  return path;
}

function shuttlePose(path: ShuttlePath,t: number,returning: boolean){
  const u=returning?1-t:t;
  const cuts=path.length===4?[0,.075,.22,.75,1]:[0,.19,.75,1];
  const index=Math.min(path.length-1,cuts.findLastIndex(time=>time<=u));
  const [a,b,c,d]=path[index];
  const v=(u-cuts[index])/(cuts[index+1]-cuts[index]);
  const q=1-v;
  const position=(k: keyof Position)=>q*q*q*a[k]+3*q*q*v*b[k]+3*q*v*v*c[k]+v*v*v*d[k];
  const direction=(k: keyof Position)=>(q*q*(b[k]-a[k])+2*q*v*(c[k]-b[k])+v*v*(d[k]-c[k]))*(returning?-1:1);
  const dx=direction("x"),dy=direction("y"),dz=direction("z");
  const flat=Math.hypot(dx,dz);
  // Retain a bearing in the vertical part of the flight.
  const [launch,,link]=path[path.length-2],sign=returning?-1:1;
  const hover=path.length===4 && index===0;
  const heading=hover?(returning?Math.PI:0):flat>1e-8?Math.atan2(dx,dz):Math.atan2((link.x-launch.x)*sign,(link.z-launch.z)*sign);
  const y=position("y");
  // Lift clear of the pad before pitching the long hull into the climb.
  const vtol=hover?smoothstep(7,32,y-path[0][0].y):1;
  const pitch=-Math.atan2(dy,flat)*vtol;
  return {x:position("x"),y,z:position("z"),heading,pitch};
}

function sampleShuttle(j: { returning: boolean; label?: string } &
  ({ path: ShuttlePath } | { path?: undefined; port: Position; station: OrbitSite }),t: number){
  const path=j.path??shuttlePath(j.port,j.station);
  const pose=shuttlePose(path,t,j.returning);
  const {x,y,z,heading,pitch}=pose;
  const fx=Math.sin(heading),fz=Math.cos(heading);
  const rise=-Math.sin(pitch),turn=smoothstep(.22,.91,Math.abs(rise));
  const tail=lerp(47,55,turn);
  const view={x:x-fx*tail+fz*25*turn,y:y+lerp(12,9,turn)-rise*14,z:z-fz*tail-fx*25*turn,pitch:0};
  view.y=Math.max(RIDGE_Y+2.25,view.y);
  const yaw=Math.atan2(view.x-x,view.z-z);
  view.pitch=Math.atan2(y-view.y+1.6,Math.hypot(x-view.x,z-view.z));
  return {...pose,view,viewYaw:yaw,train:null,shuttle:true as const,
    label:"Шаттл · "+(j.label??(j.returning?"Возвращение на Гребень":"Выход на орбиту"))};
}

export {
  ORBIT_CELL, STATION_VIEW_RANGE, ORBIT_EDGE, VACUUM_Y, ORBIT_LIMIT, ORBIT_NAMES, orbitalFog,
  orbitSectors, orbitCoord, orbitTrafficParts, aboveRidge, orbitalHeight, orbitDistance, nearbyOrbit,
  migrateOrbit, streamOrbit, nearbyStationDeck, orbitPressurized, orbitCollision, orbitSurface,
  vacuumRespawn, drawOrbitTraffic, surveyOrbit, orbitMapPanel, portNear, startShuttle,
  startStationShuttle, resetOrbit, sampleShuttle,
};

export type { OrbitSite, ShuttleJourney, ShuttlePier };
