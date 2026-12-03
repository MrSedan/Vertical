import { buildGrade } from "./concourses.ts";
import { OCT_DIAGONAL, OCT_EDGE, atriumWallDistance } from "./geometry.ts";
import { addDeckSlab, streetHeight } from "./structure.ts";
import {
  LEVELS, SHAFT_FLOOR_RADIUS, SHAFT_GATE, SHAFT_RADIUS, SHAFT_RAIL_RADIUS, SHAFT_WALL_RADIUS, SIZE,
  TOP,
} from "./world-constants.ts";
import {
  CITY_FLOOR, DISTRICT_DEPTH, MAT, SURFACE_DECK, SURFACE_DEPTH, chunkCoord, levelAt, shaftIn,
} from "./world.ts";
import type { AddBox, AttachBuilding, Footprint, Level, Position, Shaft, ThemeDock, WorldBox } from "./world-types.ts";

function galleryOffsets(band: number){
  const depth=LEVELS[band].depth;
  // The recessed street slab extends below the ceiling at the first terminal approach.
  return [-depth+12,-Math.round(depth*.58),-Math.max(band===1?43:0,Math.round(depth*.24)),0];
}

function galleryAt(seed: string,p: Position){
  const cx=chunkCoord(p.x),cz=chunkCoord(p.z);
  const shaft=shaftIn(seed,cx,cz);
  if(!shaft) return null;
  const x=p.x-cx*SIZE,z=p.z-cz*SIZE-shaft.z;
  if(Math.hypot(x,z)>SHAFT_FLOOR_RADIUS && (Math.abs(x)>135 || Math.abs(z)>23)) return null;
  const band=levelAt(p.y)+1;
  if(band>TOP) return null;
  const h=LEVELS[band].y;
  const offsets=galleryOffsets(band);
  for(let i=offsets.length-2;i>=0;i--){
    if(p.y>=h+offsets[i]-.10) return {band,floor:i,y:h+offsets[i],shaft,cx,cz};
  }
  return null;
}

function buildDeck(add: AddBox,band: number,shaft: Shaft | null,detailed: boolean){
  const level=LEVELS[band];
  if(band===0){
    addDeckSlab(add,null,CITY_FLOOR,16,0x46484b,false);
  }
  if(!shaft) return;
  if(band===0){
    add(0,-2.36,shaft.z,42,5,51,level.metal,MAT.steel,true,true,0,"",0,true);
    add(0,.181,shaft.z,26,.06,31,0x586e71,MAT.grating);
    if(detailed){
      for(const side of [-1,1]){
        add(side*19,3.8,shaft.z,.7,7.3,.7,level.metal,MAT.steel);
        add(side*17,.27,shaft.z,1,.20,25,0x93e2e0,MAT.light);
      }
      add(0,7.4,shaft.z,39,.63,.74,level.metal,MAT.steel);
      add(0,5.3,shaft.z,22,4.2,.36,0xffffff,MAT.sign+3);
    }
    return;
  }
  const rim: Footprint={kind:"wall",x:shaft.x,z:shaft.z,r:shaft.r-.24,outer:SHAFT_FLOOR_RADIUS};
  const sleeve: Footprint={kind:"wall",x:shaft.x,z:shaft.z,r:shaft.r-.24,outer:SHAFT_WALL_RADIUS};
  const rail={...sleeve,outer:SHAFT_RAIL_RADIUS};
  const floors=galleryOffsets(band);
  const portal=0x9fe0db;
  const last=floors.length-1;
  const topRimDepth=-SURFACE_DECK;
  for(const x of [-16,16]){
    const edge=shaft.z+Math.sqrt(SHAFT_FLOOR_RADIUS**2-x*x);
    const z=edge+37;
    const y=streetHeight(x,z,SURFACE_DECK,band===TOP?SURFACE_DEPTH:DISTRICT_DEPTH,shaft);
    buildGrade(add,{x,z,y},{x,z:edge-1.6,y:0},7.8,level.metal,portal,detailed);
  }
  for(const [i,y] of floors.entries()){
    const thickness=i===0?12:i===last?topRimDepth:8;
    add(shaft.x,y-thickness/2,shaft.z,SHAFT_FLOOR_RADIUS*2,thickness,SHAFT_FLOOR_RADIUS*2,
      level.wall,MAT.concrete,true,true,0,"shaftFloor",0,true,rim);
    if(i===last){
      add(shaft.x,1.05,shaft.z,SHAFT_RAIL_RADIUS*2,2.1,SHAFT_RAIL_RADIUS*2,level.metal,MAT.steel,true,false,0,"shaftRail",0,false,{...rail,gates:true});
      if(detailed) add(shaft.x,2.15,shaft.z,SHAFT_RAIL_RADIUS*2+.18,.18,SHAFT_RAIL_RADIUS*2+.18,portal,MAT.light,false,false,0,"shaftRail");
      buildDocks(add,shaft,y,level,portal,detailed,true,i);
      continue;
    }
    const ceiling=i===last-1?SURFACE_DECK-(band===TOP?SURFACE_DEPTH:DISTRICT_DEPTH):floors[i+1]-8;
    const floorClear=ceiling-y;
    const portalHeight=Math.min(32,floorClear-6);
    add(shaft.x,y+portalHeight/2,shaft.z,SHAFT_WALL_RADIUS*2,portalHeight,SHAFT_WALL_RADIUS*2,level.metal,MAT.steel,true,false,0,"shaftGate",0,false,{...sleeve,gates:true});
    const lintel= floorClear-portalHeight;
    if(lintel>0){
      add(shaft.x,y+portalHeight+lintel/2,shaft.z,SHAFT_WALL_RADIUS*2,lintel,SHAFT_WALL_RADIUS*2,level.wall,MAT.concrete,true,false,0,"shaftWall",0,false,sleeve);
    }
    if(detailed){
      const trim=SHAFT_WALL_RADIUS*2-.42;
      add(shaft.x,y+portalHeight-.45,shaft.z,trim,.42,trim,portal,MAT.light,false,false,0,"shaftGate");
      add(shaft.x,y+1.4,shaft.z,trim,.42,trim,level.light,MAT.light,false,false,0,"shaftGate");
    }
    buildDocks(add,shaft,y,level,portal,detailed,true,i);
    if(detailed) for(const side of [-1,1]){
      const doorZ=shaft.z+side*(SHAFT_RADIUS+.5);
      add(side*9,y+8.9,doorZ,16,17.8,.72,0x47535b,MAT.panel);
      add(side*9,y+11.8,doorZ-side*.5,12,1.15,.32,0xc38d5a,MAT.light);
      for(const off of [-7,7]) add(side*9+off,y+9.7,doorZ-side*.64,.42,17.4,.55,level.metal,MAT.steel);
    }
  }
  if(detailed){
    const z=shaft.z+shaft.r+15;
    for(const s of [-1,1]) add(s*12,4,z,.58,8,.58,level.metal,MAT.steel);
    add(0,8.0,z,24.8,.55,.6,level.metal,MAT.steel);
    add(0,5,z,17,4.1,.28,0xffffff,MAT.sign+3);
  }
}

function buildDocks(add: AddBox,shaft: Shaft,y: number,level: Level,portal: number,detailed: boolean,indoors: boolean,index=0){
  const r=shaft.r,z=shaft.z;
  for(const s of [-1,1]){
    const x=s*(r+2);
    const dockTop=y+.20;
    add(x,dockTop-.8,z,45,1.6,35,level.metal,MAT.steel,true,true);
    for(const p of [-1,1]){
      add(x,dockTop+.28,z+p*16.5,43,.38,.43,portal,MAT.light);
    }
    if(indoors){
      const joint=r+24.5,edge=134.5;
      add(s*(joint+edge)/2,y-2.30,z,edge-joint,4.9,43,0x697778,MAT.deck,true,true,0,"",0,true);
      for(const wing of [-1,1]){
        add(s*(91.5+joint)/2,y-2.30,z+wing*19.5,joint-91.5,4.9,4,0x697778,MAT.deck,true,true,0,"",0,true);
      }
      add(s*113,y-9.3,z,38,10,37,level.wall,MAT.concrete,true,false,0,"flare");
    }
    if(!detailed) continue;
    for(const p of [-1,1]){
      add(s*(r+11),y+9,z+p*17,.86,18,.76,level.wall,MAT.steel);
      add(s*(r+10),y+8.6,z+p*17,.44,16.9,.45,portal,MAT.light);
      add(s*(r-10),y+1.1,z+p*16,13,1.35,.6,level.metal,MAT.steel,true);
    }
    add(s*(r+11),y+18,z,3.8,1.5,36,level.wall,MAT.steel);
    add(s*(r+8.8),y+17,z,.36,.51,33,portal,MAT.light);
    add(s*(r+8.5),y+15.2,z,.33,3.4,19,0xffffff,MAT.sign+3);
    add(s*(r-9),dockTop+.08,z,18,.16,18,0x334c54,MAT.deck);
    for(const p of [-1,1]) add(s*(r-9),dockTop+.29,z+p*8.6,18,.14,.4,portal,MAT.light);
    if(indoors){
      const hall=s*113;
      add(hall,y+15.5,z,40,1.25,36,level.metal,MAT.steel);
      add(hall,y+14.75,z,33,.22,1.35,portal,MAT.light);
      for(const p of [-1,1]){
        if(index!==3 || p<0){
          add(hall,y+6.6,z+p*20,42,13.2,3,level.metal,MAT.steel,true);
          add(hall,y+8.4,z+p*18.4,28,2.8,.40,0x56939e,MAT.glass);
        }
        if(index===1){
          for(let j=0;j<3;j++){
            add(s*(113+j*6.2),y+1.63,z+p*17,4.6,3.2,5.2,j%2?0x9b7c54:0x5d727c,MAT.steel,true);
          }
          add(s*122,y+5.1,z+p*17,4.6,3,5.2,0x807b60,MAT.steel);
        }else if(index===0){
          add(s*127,y+2.55,z+p*16,4.9,5.1,5.4,0x6d857e,MAT.steel,true,false,0,"tank");
          add(s*127,y+8.8,z+p*16,1.3,8.4,1.4,0x98a39b,MAT.steel,false,false,0,"oct");
        }else if(index!==3 || p<0){
          add(s*119,y+.66,z+p*16,13,1.3,2.8,level.metal,MAT.steel,true);
          add(s*128,y+1.25,z+p*12,3,2.5,4.1,0x8caaa9,MAT.steel,true,false,0,"module");
        }
        add(s*99,y+5.4,z+p*23,1.1,10.8,1.1,level.wall,MAT.concrete);
        add(s*99,y+8,z+p*22.2,.69,4.4,.4,portal,MAT.light);
      }
    }
  }
}

function buildShaftTerminal(add: AddBox,attach: AttachBuilding,shaft: Shaft,band: number,cx: number,cz: number,detailed: boolean,docks: ThemeDock[]){
  const level=LEVELS[band],z=shaft.z;
  const levels=galleryOffsets(band);
  for(const s of [-1,1]){
    const x=s*166,id=cx+":"+cz+":"+band+":shaft-terminal:"+s;
    const doors=levels.map((y,floor)=>({x:s*(floor===levels.length-1?130:142),y:y+.18,z,floor}));
    const pad={x:s*77,y:levels[0]+.20,z,w:29,d:28};
    attach({id,title:"Пересадочный терминал шахты",x:doors[0].x,y:doors[0].y,z,
      centerX:x,centerZ:z,heading:-s*Math.PI/2,floors:levels.length,
      floorHeights:levels.map(y=>y-levels[0]),w:36,d:39,type:20,pad,doors,walkIn:true},put=>{
      put(x,levels[0]/2-.35,z,40,-levels[0]-.70,38,level.wall,MAT.steel,true);
      for(const y of levels.slice(0,-1)){
        put(s*144,y-1.42,z,19,3.2,29,level.metal,MAT.deck,true,true,0,"",0,true);
        put(s*144,y+3.1,z,7,6.2,12,0x40525e,MAT.steel);
        put(s*140.4,y+6.05,z,.45,.53,12.3,level.light,MAT.light);
        if(detailed) put(s*139.9,y+8.1,z,.23,2.1,10,0xffffff,MAT.sign+13);
      }
    });
    for(const y of levels.slice(0,-1)){
      docks.push({x:cx*SIZE+s*77,y:level.y+y+.20,z:cz*SIZE+z,w:29,d:28,deckTower:true});
    }
  }
}

function footprintHit(box: WorldBox,x: number,z: number,padding: number){
  const foot=box.footprint;
  if(foot?.kind==="oct"){
    const u=(Math.abs(x-box.x)-padding)/box.w,v=(Math.abs(z-box.z)-padding)/box.d;
    return u<=OCT_EDGE && v<=OCT_EDGE && u+v<=OCT_DIAGONAL;
  }
  if(foot && foot.kind!=="ramp" && foot.kind!=="terrace"){
    const dx=x-foot.x,dz=z-foot.z;
    if(foot.kind==="atrium") return atriumWallDistance(dx,dz)+padding>=0;
    const distance=Math.hypot(dx,dz);
    if(foot.kind==="hole") return distance+padding>=foot.r;
    if(distance+padding<foot.r || distance-padding>foot.outer) return false;
    return !foot.gates || Math.abs(dz)+padding>=foot.r*Math.sin(SHAFT_GATE);
  }
  return true;
}

export { galleryOffsets, galleryAt, buildDeck, buildShaftTerminal, footprintHit };
