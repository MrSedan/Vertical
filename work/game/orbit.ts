import * as THREE from "three/webgpu";
import { buildAtmosphericStationVisual, buildOrbitalStationVisual } from "../render/station-visuals.ts";
import { lodForBounds } from "../render/lod.ts";
import { deckProfileContains } from "../world/geometry.ts";
import { concoursePlan } from "../world/layout.ts";
import { closePanel } from "../ui/panels.ts";
import {
  $, activePosition, cameraMotion, found, guideArrow, markDirty, notify, resetFlight, resetInput,
  save, sectors, state, touch,
} from "./play.ts";
import {
  color, discardSector, drawBands, dummy, makeGeometry, origin, renderSector, scene, webgl,
} from "../render/render.ts";
import { orbitGalleryWaypoint, orbitShuttleWaypoint, shuttlePier, surfaceShuttlePier } from "../world/spaceport.ts";
import { cancelRecall, journey, setJourney } from "./transit.ts";
import {
  ringCenter, ringRadius, ringSegments, shipyardDeckHatchZ, stationDeckHatchZ, stationDeckHeights, stationDecks, type StationType,
} from "./station-decks.ts";
import type { Ride } from "./transit.ts";
import { LEVELS, RIDGE_Y, SIZE, TOP } from "../world/world-constants.ts";
import {
  MAT, buildingKey, chunkCoord, chunkKey, distances, hash, landHeight, lerp, nearestShaft, randomFor,
  shaftIn, smoothstep,
} from "../world/world.ts";
import type { Building, LandingPad, Position, WalkerPath, WorldBox } from "../world/world-types.ts";

type OrbitSite = ReturnType<typeof orbitSites>[number];
type OrbitStation = OrbitSite & {
  solids: WorldBox[];
  floors: WorldBox[];
  entries: Building[];
  pressure: Pick<LandingPad, "x" | "z" | "w" | "d">[];
  walkers: WalkerPath[];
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
const HANGAR_LIP=464;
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
    const type=(start+3+i)%3 as StationType;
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
  if(state.orbitLayout===3) return;
  if(state.orbitLayout===2){
    const active=activePosition();
    if(active.y>=VACUUM_Y && !state.inside){
      const nearby=nearbyOrbit(active);
      const site=nearby.reduce((a,b)=>orbitDistance(active,a)<orbitDistance(active,b)?a:b);
      if(orbitDistance(active,site)<940){
        streamOrbit(active.x,active.y,active.z);
        const bottom=state.flying?-.65:.22,top=state.flying?.65:1.69;
        if(orbitCollision(active.x,active.z,active.y+bottom,active.y+top,state.flying?1.05:.34)){
          if(state.flying) Object.assign(state.ship,{x:site.pad.x,y:site.pad.y+12,z:site.z+HANGAR_LIP+56});
          else state.player={x:site.x-20,y:site.pad.y,z:site.z+392};
        }
      }
    }
    state.orbitLayout=3;
    return;
  }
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
  state.orbitLayout=3;
}
function buildOrbitSector(seed: string,cx: number,cz: number){
  const stations=orbitSites(seed,cx,cz).map<OrbitStation>(site=>({...site,solids:[],floors:[],entries:[],pressure:[],walkers:[]}));
  const ox=cx*ORBIT_CELL,oz=cz*ORBIT_CELL,boxes: WorldBox[]=[];
  for(const s of stations){
    const accent=ORBIT_COLORS[s.type],paint=[0x476878,0x646276,0x765957][s.type];
    const armor=0x354858,edge=0x8199a4;
    const areas=s.pressure;
    const shellOwner=buildingKey(s.id+":hull");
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
    owner=shellOwner;
    if(s.type===0){
      const radius=ringRadius,center=ringCenter,segments=ringSegments;
      for(let i=0;i<segments;i++){
        const a=i*Math.PI*2/segments,b=(i+1)*Math.PI*2/segments;
        const x=Math.sin(a)*radius,z=center+Math.cos(a)*radius;
        const u=Math.sin(b)*radius,v=center+Math.cos(b)*radius;
        const prow=(z+v)/2>192;
        const low=prow?63:-71,high=139;
        const dx=u-x,dz=v-z,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
        add((x+u)/2,(low+high)/2,(z+v)/2,119,high-low,length+5,paint,MAT.panel,"stationArmor",angle,true);
        beam(x,z,u,v,123,128,9,0x8c514e,MAT.steel);
        beam(x,z,u,v,111,126,1.15,accent,MAT.light);
        if(!prow){
          beam(x*.87,center+(z-center)*.87,u*.87,center+(v-center)*.87,-53,73,28,armor,MAT.steel,true);
          beam(x*.87,center+(z-center)*.87,u*.87,center+(v-center)*.87,-62,73,1.9,accent,MAT.light);
          const mx=(x+u)*.5,mz=(z+v)*.5;
          add(mx*1.10,34,center+(mz-center)*1.10,33,124,39,edge,MAT.steel,"facadePier",angle,true);
          add(mx*1.115,39,center+(mz-center)*1.115,18,3.8,31,accent,MAT.light,"oct");
        }
        if(i%4===0){
          beam(x,z,0,center,112,57,38,armor,MAT.steel,true);
          add(x,151,z,110,34,115,edge,MAT.steel,"stationCarapace");
          add(x,148,z,115,2.1,116,accent,MAT.light,"octRim");
        }
      }
      add(0,69,center,242,178,242,armor,MAT.panel,"industrialShell",0,true);
      add(0,170,center,243,79,245,paint,MAT.panel,"stationCarapace",0,true);
      add(0,205,center,109,48,109,edge,MAT.steel,"civicShell",0,true);
      add(0,222,center,112,2.5,112,accent,MAT.light,"rotundaRim");
      add(-23,250,center,27,42,27,edge,MAT.steel,"spireCrown",0,true);
      add(26,242,center,12,22,12,edge,MAT.steel,"spire");
      add(0,78,138,150,51,290,paint,MAT.panel,"stationArmor",0,true);
    }else if(s.type===1){
      add(0,76,-90,503,119,702,paint,MAT.glasswall,"stationCarapace",0,true);
      add(0,125,-122,436,86,607,0x8c949e,MAT.panel,"stationCarapace",0,true);
      add(0,-62,-120,301,112,539,armor,MAT.steel,"stationCarapace",0,true);
      add(0,-105,-110,104,121,133,paint,MAT.panel,"facadePier");
      add(0,-166,-110,84,5.5,116,accent,MAT.light,"octRim");
      add(-27,169,-141,133,50,153,edge,MAT.steel,"civicShell",0,true);
      add(-27,171,-141,139,3.6,155,accent,MAT.light,"octRim");
      for(const side of [-1,1]){
        const x=side*244;
        add(x,47,-50,176,68,479,armor,MAT.glasswall,"stationArmor",0,true);
        add(x,-16,-51,116,65,420,paint,MAT.panel,"bridgeKeel",0,true);
        add(x,89,-48,164,29,306,edge,MAT.steel,"towerShoulder",0,true);
        add(x,162,-107,78,157,120,side<0?0x879baa:0x667c91,MAT.panel,"spireCrown",0,true);
        add(x+side*22,120,-78,2.6,48,33,accent,MAT.light);
        add(x,40,89,109,4,126,accent,MAT.light,"octRim");
        for(const z of [-240,-54,116]){
          add(x+side*47,22,z,22,41,62,edge,MAT.steel,"facadePier");
          add(x+side*58,33,z,4,1.8,35,accent,MAT.light);
        }
      }
      add(0,72,194,228,38,247,paint,MAT.panel,"stationArmor",0,true);
    }else{
      for(const side of [-1,1]){
        add(side*268,11,-192,203,75,813,armor,MAT.panel,"stationArmor",0,true);
        add(side*291,57,-199,152,45,767,edge,MAT.steel,"towerShoulder",0,true);
        add(side*218,46,-194,62,33,719,paint,MAT.steel,"stationArmor",0,true);
        add(side*267,84,-193,21,12,736,0x9e665c,MAT.steel,"bridgeKeel",0,true);
        add(side*283,91,-192,11,2,732,accent,MAT.light);
        for(const z of [-509,-347,-153,39]){
          const x=side*320;
          add(x,94,z,87,116,123,paint,MAT.panel,"industrialShell",0,true);
          add(x,141,z,87,8,105,edge,MAT.steel,"stationArmor");
          add(x-side*42,106,z,154,26,48,0x98695d,MAT.steel,"stationArmor",0,true);
          add(x-side*107,86,z,37,42,35,armor,MAT.steel,"facadePier",0,true);
          add(x-side*107,67,z,25,2.8,23,accent,MAT.light,"octRim");
          add(side*343,-31,z,48,41,89,armor,MAT.steel,"industrialShell",0,true);
        }
      }
      for(const [z,y] of [[-542,60],[209,73]]){
        add(0,y,z,651,67,92,armor,MAT.panel,"stationArmor",0,true);
        add(0,y+35,z,588,9,79,edge,MAT.steel,"bridgeKeel");
        add(0,y+21,z+46,483,3,3,accent,MAT.light);
      }
      add(0,36,-189,125,70,481,0xaab5bb,MAT.steel,"orbitalFreighter",0,true);
      for(const x of [-35,35]){
        add(x,26,-405,39,33,75,armor,MAT.steel,"oct",0,true);
        add(x,26,-443,28,21,4,0x71d9ff,MAT.light,"oct");
      }
      for(const x of [-106,106]) add(x,49,-186,68,17,374,edge,MAT.panel,"stationArmor",0,true);
    }
    owner=0;

    // One hull contains both flight bays and their side corridors.
    const pier=s.shuttlePier,dockX=pier.x-s.x,dockZ=pier.z-s.z;
    const lip=HANGAR_LIP,back=252,mainRoof=48,sideRoof=38;
    add(12,-5,(lip+back)/2,308,10.16,lip-back,armor,MAT.deck,"",0,true,true);
    areas.push({x:0,z:(back+lip)/2,w:110,d:lip-back-1});
    areas.push({x:67,z:406.5,w:32,d:30.5});
    areas.push({x:dockX,z:(369+lip)/2,w:64,d:lip-369-1});
    add(12,-39,346,322,62,229,paint,MAT.panel,"stationArmor",0,true);
    add(12,-68,337,196,16,167,armor,MAT.steel,"bridgeKeel",0,true);
    add(12,65,345,322,32,240,paint,MAT.panel,"stationArmor",0,true);
    add(12,86,334,217,22,214,edge,MAT.steel,"towerShoulder",0,true);
    add(12,94,332,135,13,181,armor,MAT.glasswall,"civicShell",0,true);
    for(const side of [-1,1]){
      const width=s.type===0?140:s.type===1?116:99;
      const shoulder=side*(width/2+(side<0?114:143));
      const length=s.type===2?244:348;
      const z=HANGAR_LIP+12-length/2;
      add(shoulder,21,z,width,119,length,paint,MAT.panel,"stationArmor",0,true);
      add(shoulder,63,z-16,width*1.03,29,length-6,edge,MAT.steel,"stationArmor",0,true);
      add(shoulder+side*width*.47,12,z-21,8.5,50,length*.69,armor,MAT.glasswall,"stationArmor",0,true);
      add(shoulder+side*width*.49,27,z-21,2.1,1.8,length*.62,accent,MAT.light);
      add(shoulder,29,HANGAR_LIP+9,width*.56,31,9,armor,MAT.steel,"bulkhead");
      for(const row of [-1,1]){
        add(shoulder+row*width*.16,27,HANGAR_LIP+13,3,13,2.6,edge,MAT.steel,"facadePier");
        add(shoulder+row*width*.16,35,HANGAR_LIP+14,3.8,1.1,1.3,accent,MAT.light);
      }
    }

    add(0,mainRoof+1.5,(lip+back)/2,118,3,lip-back,armor,MAT.steel,"",0,true);
    add(dockX,sideRoof+1.5,416.5,65,3,95,armor,MAT.steel,"",0,true);
    for(const dir of [-1,1]) add(dir*35.5,24,back,40,48,2.4,paint,MAT.panel,"",0,true);
    add(0,29,back,32,38,2.4,paint,MAT.panel,"",0,true);
    sideWall(-55,back,lip,mainRoof,4.2,[[361.8,372.2,6.6]]);
    sideWall(55,back,lip,mainRoof,4.2,s.type===2?[[391,422,16]]:[[322.8,333.2,6.6],[391,422,16]]);
    sideWall(141.3,369,lip,sideRoof,2.5);
    sideWall(77.1,369,lip,sideRoof,2.2,[[391,422,16]]);
    add(dockX,sideRoof/2,369.3,64,sideRoof,1.5,armor,MAT.panel,"",0,true);
    add(67,17.4,406.5,31,2.6,30.5,armor,MAT.panel,"",0,true);
    for(const z of [391.1,421.9]){
      add(67,7.99,z,31,15.95,1.3,armor,MAT.steel,"",0,true);
      add(67,14.9,z+(z<406.5?.71:-.71),27,.45,.2,accent,MAT.light);
    }

    for(const [x,w] of [[-100,90],[64,27],[156,29]]){
      add(x,20,454,w,60,34,edge,MAT.panel,"stationArmor",0,true);
      add(x,22,470,w*.71,39,3,armor,MAT.steel,"bulkhead",0);
      add(x,19,472,w*.51,1.1,1.3,accent,MAT.light);
    }
    for(const [x,w,h] of [[0,107,45],[dockX,61,36]]){
      add(x,h+2.6,462,w+2,5.2,9,edge,MAT.steel,"",0,true);
      add(x,h-.16,462,w-1,.31,3,0x91e8ff,MAT.light);
      add(x,.14,461,w-2,.10,.9,0x91e8ff,MAT.light);
    }
    for(const dir of [-1,1]){
      add(dir*23,.119,392,.46,.076,104,accent,MAT.light);
      add(dockX+dir*9.5,.15,dockZ,.46,.12,43,accent,MAT.light);
      add(dockX,.15,dockZ+dir*21.5,19,.12,.43,accent,MAT.light);
      for(const z of [271,303,337,377,430]){
        add(dir*51,25,z,4.7,47,5.7,armor,MAT.steel,"facadePier",0,true);
        add(dir*48.4,22,z,.42,26,1.35,accent,MAT.light);
        add(dir*23,44,z,16,1.5,4,edge,MAT.panel,"bridgeKeel");
        add(dir*23,43.15,z,12,.19,.82,0xc0eaff,MAT.light);
        add(dir*40,.11,z,6.1,.08,.54,0xffb276,MAT.deck);
      }
      add(dir*43,15,320,11,2.0,137,paint,MAT.steel,"bridgeKeel",0,true);
      add(dir*37.6,16.9,320,.47,1.8,133,edge,MAT.steel,"",0,true);
      add(dir*37.4,17.83,320,.45,.13,130,accent,MAT.light);
    }
    for(const x of [-8,24]) for(const z of [357,402]){
      add(x,.14,z,9,.09,.43,accent,MAT.light);
      add(x+Math.sign(x)*4.2,.14,z,.43,.09,7,accent,MAT.light);
    }
    add(-28,1.37,402,4.6,2.52,2.4,edge,MAT.steel,"propPanel",0,true);
    add(-28,2.2,403.06,2.2,.65,.16,accent,MAT.light);
    add(dockX,7.35,370.3,28,5,.3,0xffffff,MAT.sign+15);
    add(dockX-16,.139,dockZ+2,13,.1,17,0xa5a2a4,MAT.grating);
    add(dockX-15,1.42,dockZ+15,1.5,2.65,1.47,edge,MAT.steel,"propPanel",0,true);
    add(dockX-15,2.69,dockZ+15.85,1.25,.25,.18,0xa0efff,MAT.light);
    for(const side of [-1,1]){
      if(s.type===0){
        add(side*43,22,302,9.1,43,9.5,armor,MAT.steel,"oct",0,true);
        add(side*43,16.3,302,11,2.5,11,0x865365,MAT.steel,"rotunda");
        add(side*43,18.1,302,11.3,.28,11.3,0xff8c79,MAT.light,"rotundaRim");
        add(side*38.5,23,302,.2,18.5,2.2,accent,MAT.light);
      }else if(s.type===1){
        for(const z of [271,282,315]){
          add(side*43,2.8,z,8.4,5.4,7.1,paint,MAT.steel,"propCargo",0,true);
          add(side*39,3.8,z,.41,1.65,3.3,accent,MAT.light);
        }
      }else{
        for(const z of [283,322]){
          add(side*39,24,z,7.8,25,6,armor,MAT.steel,"facadePier",0,true);
          add(side*35,27,z,15.2,4.7,7,0xa16a58,MAT.steel,"bridgeKeel",0,true);
          add(side*29,23.2,z,3.1,3.5,4.2,edge,MAT.steel,"oct",0,true);
          add(side*29,21.32,z,2.7,.34,3.8,0x9fe5ff,MAT.light);
        }
      }
    }

    deck(0,229,32,60,9.6);
    for(const x of [-15.5,15.5]){
      add(x,5.14,229,2,10.3,60,paint,MAT.steel,"",0,true);
      add(x*.95,7.25,229,.33,.41,53,accent,MAT.light);
    }

    const rooms=[
      {use:"market",title:"Торговая галерея",x:-50.8,z:367,cx:-82,cz:367,w:58,d:49,heading:Math.PI/2,sign:0},
    ];
    if(s.type===2){
      const windowZ=78.58,windowSpan=170,windowBays=12,bayWidth=windowSpan/windowBays;
      const gallerySpan=windowZ+423,galleryMid=(windowZ-423)/2;
      deck(0,152.5,32,94,12);
      deck(0,93,233,29.8,15.8);
      add(0,8.85,260.05,19.7,3.8,.4,0xffffff,MAT.sign+12);
      add(0,6.65,259.89,20.2,.27,.25,accent,MAT.light);
      for(const side of [-1,1]){
        add(side*15.3,6.1,153,1.5,12,93,paint,MAT.steel,"",0,true);
        add(side*14.43,4.2,153,.22,.46,87,accent,MAT.light);
        add(side*65.6,7.9,107.5,100.8,15.8,1.3,paint,MAT.steel,"",0,true);
        deck(side*100,-163,30,515.9,15.8);
        add(side*85.4,.75,galleryMid,1,1.5,gallerySpan,armor,MAT.steel,"",0,true);
        add(side*84.84,1.59,galleryMid,.32,.21,gallerySpan-3,accent,MAT.light);
        add(side*85.1,14.2,galleryMid,1.45,3.8,gallerySpan,paint,MAT.steel,"",0,true);
        add(side*85.35,7.2,galleryMid,1.04,12.6,gallerySpan,0x74afc1,MAT.glazing,"",0,true);
        add(side*85.35,7.95,windowZ,1.65,15.9,1.85,armor,MAT.steel,"",0,true);
        add(side*103,.116,-160.5,.31,.072,507,0x91e5ff,MAT.light);
        add(side*51,.116,93,104,.072,.31,0x91e5ff,MAT.light);
        for(const z of [-407,-345,-278,-216,-148,-75,-12,58]){
          add(side*85.2,7.8,z,1.43,15.3,2.1,armor,MAT.steel,"",0,true);
          add(side*100,12.9,z,25,.5,1.6,accent,MAT.light);
        }
        const entryZ=side>0?-127:-222;
        sideWall(side*115,-421,107.9,15.8,1.45,[[entryZ-5.2,entryZ+5.2,6.6]]);
        add(side*100,7.9,-420.5,30,15.8,1.2,armor,MAT.panel,"",0,true);
      }
      add(0,.116,170,.31,.072,154,0x91e5ff,MAT.light);
      add(0,1,windowZ,windowSpan,2,.75,armor,MAT.steel,"",0,true);
      add(0,2.08,windowZ+.38,windowSpan-1,.16,.29,accent,MAT.light);
      add(0,15.45,windowZ,windowSpan,1.1,1.1,armor,MAT.steel,"",0,true);
      for(let i=0;i<windowBays;i++){
        const x=i*bayWidth-windowSpan/2;
        add(x+bayWidth/2,8.52,windowZ,bayWidth,13.16,.64,0x74afc1,MAT.glazing,"",0,true);
        if(i>0) add(x,8.52,windowZ,.55,13.16,1.04,edge,MAT.steel,"",0,true);
      }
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
      const stationDeck=s.type!==2 && use==="view"?s.type:undefined;
      owner=stationDeck===undefined?buildingKey(id):shellOwner;
      add(rx,9.3,rz,heading?d:w,20.6,heading?w:d,paint,MAT.glasswall,"",0,true);
      add(rx,21.4,rz,heading?d+3:w+3,4.0,heading?w+3:d+3,armor,MAT.steel,"oct",0,true);
      add(rx,-2.4,rz,heading?d:w,5.8,heading?w:d,edge,MAT.panel,"oct",0,true);
      owner=0;
      const axisX=Math.round(Math.sin(heading)),axisZ=Math.round(Math.cos(heading));
      const length=Math.hypot(x-rx,z-rz)-d/2;
      const mx=x-axisX*(length-.3)/2,mz=z-axisZ*(length-.3)/2;
      deck(mx,mz,axisX?length+1.5:10.4,axisX?10.4:length+1.5,6.6);
      for(const side of [-1,1]){
        add(mx+axisZ*side*5.0,3.36,mz-axisX*side*5.0,.48,6.72,length+1.04,edge,MAT.panel,"",heading,true);
        add(x+axisZ*side*4.74,2.58,z-axisX*side*4.74,.34,4.9,.55,accent,MAT.light,"",heading);
      }
      const hatchX=x-axisX*(length-.25),hatchZ=z-axisZ*(length-.25);
      add(hatchX,2.4,hatchZ,8.9,4.8,.53,0x526a75,MAT.steel,"bulkhead",heading);
      for(const side of [-1,1]){
        add(hatchX+axisZ*side*1.72+axisX*.27,2.18,hatchZ-axisX*side*1.72+axisZ*.27,
          3.25,4.05,.26,0x9aaab0,MAT.panel,"bulkheadDoor",heading);
      }
      add(x,5.03,z,9.55,.44,.49,accent,MAT.light,"",heading);
      add(x+axisX*1.03,7.3,z+axisZ*1.03,13.4,3.35,.49,0xffffff,MAT.sign+(stationDeck===undefined?sign:12),"",heading);
      const door={x:s.x+hatchX+axisX*.6,y:s.y+.08,
        z:s.z+(stationDeck===undefined?hatchZ+axisZ*.6:stationDeckHatchZ),floor:0};
      s.entries.push({...door,id,title:stationDeck===undefined?title:s.title,use,orbit:true,
        owner:stationDeck===undefined?buildingKey(id):shellOwner,cx,cz,band:TOP,
        centerX:s.x+(stationDeck===undefined?rx:0),centerZ:s.z+(stationDeck===undefined?rz:0),heading,w,d,entryFloor:0,
        floors:stationDeck===undefined?1:stationDecks[stationDeck].length,doors:[door],type:22+s.type,stationDeck,
        floorHeights:stationDeck===undefined?undefined:stationDeckHeights,galleryExit:s.type===2 && use!=="market"});
    }
    if(s.type===2){
      const doors=[-100,100].map(x=>({x:s.x+x,y:s.y+.08,z:s.z+shipyardDeckHatchZ,floor:0}));
      for(const door of doors){
        const x=door.x-s.x;
        add(x,4.52,-416,8.2,.55,.72,edge,MAT.steel);
        add(x,4.10,-415.7,6.1,.19,.3,accent,MAT.light);
        add(x,5.61,-415.5,6.3,1.4,.31,0xffffff,MAT.sign+12);
        for(const side of [-1,1]) add(x+side*3.93,2.38,-416,.54,4.76,.72,edge,MAT.steel);
        s.entries.push({...door,id:s.id+":decks",title:s.title,orbit:true,owner:shellOwner,cx,cz,band:TOP,
          centerX:s.x,centerZ:s.z,heading:0,w:550,d:590,entryFloor:0,floors:stationDecks[2].length,
          doors,floorHeights:stationDeckHeights,type:24,stationDeck:2,galleryExit:true});
      }
    }
    const r=randomFor(seed,cx,cz,s.id+"/walkers");
    const lanes=[[-28,295,365],[25,278,367],[36,382,438]];
    if(s.type===2) lanes.push([96,-112,70],[-98,-199,60]);
    for(const [x,near,far] of lanes){
      const length=far-near,kind=s.type===2?2+Math.floor(r()*2):2+Math.floor(r()*4);
      s.walkers.push({segments:[{x:s.x+x,y:s.y,z:s.z+near,start:0,end:length,dx:0,dy:0,dz:1}],
        length,kind,offset:r()*length*2,speed:1.04+r()*.62});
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
  visit: (top: number,bottom: number) => boolean,ignoreOwner?: number){
  const cx=orbitCoord(x),cz=orbitCoord(z);
  for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){
    const sector=orbitSectors.get(chunkKey(cx+dx,cz+dz));
    if(!sector) continue;
    for(const s of sector.stations){
      if(Math.abs(x-s.x)>620+r || Math.abs(z-s.z)>685+r || maxY<s.y-172 || minY>s.y+280) continue;
      for(const b of s[list]){
        if(ignoreOwner!==undefined && b.owner===ignoreOwner) continue;
        const top=b.y+b.h/2,bottom=b.y-b.h/2;
        if(top<minY || bottom>maxY) continue;
        const u=x-sector.ox-b.x,v=z-sector.oz-b.z;
        const c=b.angle?Math.cos(b.angle):1,j=b.angle?Math.sin(b.angle):0;
        const across=u*c-v*j,forward=u*j+v*c;
        if(Math.abs(across)<b.w/2+r && Math.abs(forward)<b.d/2+r &&
          deckProfileContains(b.shape,across,forward,b.w,b.d,(maxY-b.y)/b.h,r) && visit(top,bottom)) return true;
      }
    }
  }
  return false;
}
function orbitCollision(x: number,z: number,bottom: number,top: number,r: number,ignoreOwner?: number){
  return orbitSpans(x,z,bottom,top,r,"solids",(roof,base)=>bottom<roof-.012 && top>base+.012,ignoreOwner);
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
type StationVisual=ReturnType<typeof buildOrbitalStationVisual>;
const stationVisuals=new Map<string,{visual:StationVisual;position:Position;bounds:THREE.Box3}>();
function updateStationVisuals(p: Position,now: number){
  if(!webgl) return;
  const keep=new Set<string>();
  const draw=(id: string,position: Position,create: ()=>StationVisual)=>{
    if(orbitDistance(p,position)>STATION_VIEW_RANGE) return;
    keep.add(id);
    let entry=stationVisuals.get(id);
    if(!entry){
      const visual=create();
      const bounds=visual.bounds.clone().translate(new THREE.Vector3(position.x,position.y,position.z));
      scene.add(visual.group);
      stationVisuals.set(id,entry={visual,position,bounds});
    }
    const {x,y,z}=entry.position;
    entry.visual.group.position.set(x-origin.x,y-origin.y,z-origin.z);
    entry.visual.update(lodForBounds(p,entry.bounds),now);
  };
  if(p.y>=VACUUM_Y) for(const sector of orbitSectors.values()){
    if(!sector.visible) continue;
    for(const station of sector.stations) draw(station.id,station,()=>buildOrbitalStationVisual(station,HANGAR_LIP));
  }
  if(Math.abs(p.y-ORBIT_EDGE)<5100){
    const port=state.orbitPort;
    const position={x:(port?.cx??0)*SIZE+960,y:ORBIT_EDGE,z:(port?.cz??0)*SIZE-1250};
    const id=`mooring:${port?.cx??0}:${port?.cz??0}:5127`;
    draw(id,position,()=>buildAtmosphericStationVisual(id));
  }
  for(const [id,entry] of stationVisuals) if(!keep.has(id)){
    entry.visual.dispose();
    stationVisuals.delete(id);
  }
}

function drawOrbitTraffic(p: Position,now: number,ride: Ride | null){
  updateStationVisuals(p,now);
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
    const shape=variant===1?"orbitalCourier":variant===2?"orbitalFreighter":"shuttle";
    part(0,0,0,w,h,d,tint,shape);
    if(variant===2){
      for(const z of [-.30,-.10,.10]) part(0,h*.41,d*z,w*.59,h*.19,d*.14,0x778893,"bulkhead");
    }else{
      part(0,h*.36,-d*.22,w*.56,h*.31,d*.25,0x627f94,"towerShoulder");
    }
    for(const dir of [-1,1]){
      part(dir*w*.34,-h*.13,-d*.13,w*.36,h*.33,d*.55,tint,"bridgeKeel");
      part(dir*w*.43,-h*.15,-d*.23,w*.24,h*.56,d*.54,0x435769,"oct");
      part(dir*w*.43,-h*.15,-d*.505,w*.17,h*.39,d*.032,0x8be4ff,"oct",true);
      part(dir*w*.23,h*.04,d*.39,w*.052,h*.071,d*.10,0xffb08e,"",true);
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
    orbitalMeshes=new Map(["","oct","shuttle","orbitalCourier","orbitalFreighter","bridgeKeel","bulkhead","towerShoulder",
      "emissive","emissive-oct"].map(key=>{
      const glow=key.startsWith("emissive");
      const mesh=new THREE.InstancedMesh(makeGeometry(glow?(key.endsWith("oct")?"oct":""):key),
        new THREE.MeshBasicMaterial({vertexColors:!glow}),224);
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
    const waypoint=orbitShuttleWaypoint({x,z},{x:board.x-station.x,z:board.z-station.z},yard);
    const shuttle={x:station.x+waypoint.x,z:station.z+waypoint.z};
    label.textContent=toPier<10?(touch?"Посадка на шаттл":"Посадка на шаттл · E"):
      guideArrow(p,shuttle)+" Причал шаттла · "+toPier+" м";
    const entry=station.entries.reduce((a,b)=>distances(p,a)<=distances(p,b)?a:b);
    let target={x:entry.x,z:entry.z,title:entry.stationDeck===undefined?entry.title:"Палубы станции"};
    if(yard && z>111){
      const local=x>55 && z>390?{x:49,z:406}:z>260?{x:0,z:249}:{x:0,z:94};
      target={x:station.x+local.x,z:station.z+local.z,title:"Проход на верфь"};
    }else if(yard && z> -340){
      const door=station.entries.find(entry=>entry.use===(x< -12?"view":"work"));
      if(door){
        const point=orbitGalleryWaypoint({x,z},{x:door.x-station.x,z:door.z-station.z});
        target={x:station.x+point.x,z:station.z+point.z,title:door.title};
      }
    }
    const distance=Math.round(distances(p,target));
    if(distance>6){
      signal.hidden=false;
      signal.textContent=guideArrow(p,target)+" "+target.title+" · "+distance+" м";
    }
    return;
  }
  if(guide){
    const inside=station?.id===guide.id && p.y<guide.y+40 && p.y>guide.y-.25;
    const target=inside?guide.pad:{x:guide.pad.x,y:guide.pad.y+9,z:guide.z+HANGAR_LIP+28};
    const distance=orbitDistance(p,target),vertical=target.y-p.y;
    const direction=Math.abs(vertical)>Math.max(28,distances(p,target)*.5)?vertical>0?"↑":"↓":guideArrow(p,target);
    const unit=distance>999?(distance/1000).toLocaleString("ru-RU",{maximumFractionDigits:1})+" км":Math.round(distance)+" м";
    label.textContent=direction+(inside?" Ангар · ":" Вход в ангар · ")+guide.title+" · "+unit;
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
  for(const entry of stationVisuals.values()) entry.visual.dispose();
  stationVisuals.clear();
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
