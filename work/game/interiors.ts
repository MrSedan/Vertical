import { buildStationRoomVisual } from "../render/station-visuals.ts";
import { present, renderLinear } from "../render/effects.ts";
import * as THREE from "three/webgpu";
import { positionLocal, uniform } from "three/tsl";
import {
  blocksInterior, buildInteriorGalleries, buildLiftCabin, buildSurfaceRooms, interiorFloor, interiorWorkers, liftDoorOffset, liftThreshold, recessLiftFloor, windowBayBlocked,
  type RoomPlatform, type RoomWorker,
} from "./interior-layout.ts";
import { createInteriorWorker } from "./interior-workers.ts";
import { buildCityInteriorVisuals, cityInteriorRole } from "./interior-visuals.ts";
import { districtRoomHeight, furnishCityRoom } from "./city-interiors.ts";
import { buildStationDeck, stationDeckHeight, stationWalkable, stationWorkers, type StationDeck } from "./station-decks.ts";
import { horizontalCandidates } from "../world/collision-index.ts";
import { storeyHeight } from "../world/districts.ts";
import { ORBIT_EDGE, VACUUM_Y, nearbyStationDeck, orbitPressurized } from "./orbit.ts";
import {
  collision, landAtPlayer, markDirty, renderExterior, resetInput, save, sectors, state, stream, surface, survey, updateHUD,
  walkingCamera,
} from "./play.ts";
import {
  camera, cityMist, drawBands, engine, fogTone, grade, hiddenOwner, layerAir, lightLevel, makeGeometry, nightSky,
  origin, removeBand, roomClipCenter, roomClipHeading, roomClipSize,
  vehicle, webgl, gpuEngine,
} from "../render/render.ts";
import { floorTrip, renderRail } from "./transit.ts";
import { TOP } from "../world/world-constants.ts";
import { MAT, chunkCoord, chunkKey, clamp, distances, hash, lerp, levelAt, randomFor } from "../world/world.ts";
import type { Building, Door, HorizontalPoint, Position, WorldBox } from "../world/world-types.ts";

type AddRoomBox = (
  x: number,y: number,z: number,w: number,h: number,d: number,color: number,material: number,
  solid?: boolean,shape?: string,angle?: number,
) => void;

type RoomExit = { door: Door; local: Position; nx: number; nz: number };

type Interior = {
  building: Building;
  floor: number;
  sector: { mesh: THREE.Group; bands: WorldBox[][] };
  boxes: WorldBox[];
  obstacles: WorldBox[];
  platforms: RoomPlatform[];
  workers: RoomWorker[];
  workerModels: ReturnType<typeof createInteriorWorker>[];
  activityTime: number;
  lift: Pick<Position, "x" | "z">;
  liftDoor: { width: number; height: number; depth: number; offset: number; y: number; z: number; mesh: THREE.Mesh | null } | null;
  width: number;
  height: number;
  depth: number;
  center: HorizontalPoint;
  exits: RoomExit[];
  deck: StationDeck | null;
  cityVisuals: ReturnType<typeof buildCityInteriorVisuals> | null;
  stationVisuals: ReturnType<typeof buildStationRoomVisual>;
  p: Position;
};

const interiorScene=new THREE.Scene();
interiorScene.add(new THREE.HemisphereLight(0xebf0f3,0x69717d,1.65));
const roomLight=new THREE.DirectionalLight(0xffe6bf,1.2);
roomLight.position.set(-5,12,6);
interiorScene.add(roomLight);
const cabinDoorTop=uniform(.5);
const cabinDoorPaint=new THREE.MeshLambertNodeMaterial({vertexColors:true,alphaTest:.5});
cabinDoorPaint.opacityNode=positionLocal.y.lessThanEqual(cabinDoorTop).select(1,0);
let interior: Interior | null=null;

function entranceNear(p: Position){
  if(state.flying) return null;
  if(p.y>=ORBIT_EDGE){
    return nearbyStationDeck(p)?.entries.find(entry=>Math.abs(p.y-entry.y)<2 && distances(p,entry)<5.8)??null;
  }
  const band=levelAt(p.y);
  const sector=sectors.get(chunkKey(chunkCoord(p.x),chunkCoord(p.z)));
  if(!sector || state.flying) return null;
  let nearest: Building | null=null,distance=5.8;
  for(const entries of [sector.entrances[band],sector.deckEntrances[band]]) for(const entry of entries){
    if(entry.connector || Math.abs(p.y-entry.y)>2) continue;
    const approach=distances(p,entry);
    if(approach<distance){nearest=entry;distance=approach;}
  }
  return nearest;
}

function openBuilding(building: Building,floor=building.entryFloor??0,fromLift=false,arrivalLink?: string){
  const entryFloor=building.entryFloor??0;
  const saved=state.inside?.id===building.id && state.inside.floor===floor && !interior?state.inside.position:null;
  const savedYaw=state.yaw,savedPitch=state.pitch;
  discardRoom();
  const simple=building.band===0 && building.type<0;
  const orbital=building.orbit,program=building.program;
  const station=[2,7,20].includes(building.type);
  const prison=building.type===9;
  const industrial=[1,6,8,10,14,15,21].includes(building.type) || building.band===1 || building.band===2;
  const megablock=building.type===18,canyonBank=building.use==="canyon-bank";
  const isExit=building.doors?.some(door=>door.floor===floor)??floor===entryFloor;
  const civic=building.type===3 || building.type===17;
  const use=canyonBank?["homes","work","services"][hash(building.id+"/"+floor)%3]:megablock?(isExit?"street":["homes","work","services"][floor%3])
    :industrial?"work":station?"transit":civic?"garden":floor===entryFloor?"lobby":
      ["homes","work","services"][hash(building.id+"/"+floor)%3];
  const type=station?0:industrial?1:civic?2:simple?3:hash(building.id)%4;
  const tones=[0x516a78,0x775f4c,0x66766d,0x776b66];
  const wall=orbital?0x455b70:prison?0x48515b:tones[type], metal=orbital?0x344653:prison?0x303c49:[0x435361,0x5f554d,0x50645e,0x514b4c][type];
  const light=orbital?0x9fe5fa:prison?0xc0e4ea:station?0xa9dfe4:industrial?0xffbe83:0xffd49d;
  const surfaceBuilding=building.band===TOP && !orbital;
  const section=building.section?.find(part=>floor<=part.until);
  const isStationDeck=building.stationDeck!==undefined;
  const w=isStationDeck?1100:orbital?Math.max(14,building.w*.83):section?Math.max(8,section.w-2):Math.max(14,building.w-2);
  const d=isStationDeck?1260:orbital?Math.max(17,building.d*.83):section?Math.max(9,section.d-2):Math.max(17,building.d-2);
  const roomHeight=program?districtRoomHeight(program,floor):orbital?10.3:
    isExit && (w>50 && d>50 || megablock)?12.8:megablock || building.type===21?7.55:simple?3.85:5.25;
  const pitch=building.floorHeight??(building.band===0?4.3:storeyHeight);
  const heightToNext=building.floorHeights && floor+1<building.floors?
    building.floorHeights[floor+1]-building.floorHeights[floor]:pitch;
  const h=isStationDeck?stationDeckHeight+.55:
    building.connector || section && !program?pitch-.55:
    !orbital && building.type!==20 && (section || building.floorHeight)?Math.min(roomHeight,heightToNext-.35):roomHeight;
  const width=w/2,depth=d/2;
  const sin=Math.sin(building.heading),cos=Math.cos(building.heading);
  const doors=(building.doors??[{x:building.x,y:building.y,z:building.z,floor:entryFloor}]).filter(door=>door.floor===floor);
  const entry=arrivalLink?doors.find(door=>door.link===arrivalLink):
    doors.find(door=>door.x===building.x && door.z===building.z)??doors.find(door=>!door.link)??doors[0];
  const center=section || isStationDeck || !entry?
    {x:building.centerX+(section?.x??0)*cos+(section?.z??0)*sin,
      z:building.centerZ-(section?.x??0)*sin+(section?.z??0)*cos}:
    {x:entry.x-sin*depth,z:entry.z-cos*depth};
  const exits: RoomExit[]=doors.map(door=>{
    const dx=door.x-center.x,dz=door.z-center.z;
    const relative=(door.heading??building.heading)-building.heading;
    const nx=Math.round(Math.sin(relative)),nz=Math.round(Math.cos(relative));
    const local={x:dx*cos-dz*sin,y:0,z:dx*sin+dz*cos};
    if(!isStationDeck){
      local.x=nx?nx*width:clamp(local.x,-width+2.6,width-2.6);
      local.z=nz?nz*depth:clamp(local.z,-depth+2.6,depth-2.6);
    }
    return {door,local,nx,nz};
  });
  const insideEntry=exits.find(exit=>exit.door===entry);
  const boxes: WorldBox[]=[],obstacles: Interior["obstacles"]=[];
  const add: AddRoomBox=(x,y,z,w,h,d,color,material,solid=false,shape="",angle=0)=>{
    const box={x,y,z,w,h,d,color,material,shape,angle,roll:0,storey:0};
    boxes.push(box);
    if(solid) obstacles.push(box);
  };
  const deck=building.stationDeck===undefined?null:buildStationDeck(building.stationDeck,floor,add);
  const lift=deck?.lift??{x:Math.min(megablock?9.8:5.4,width-2.7),z:depth-6};
  const platforms=deck || prison || surfaceBuilding || building.use==="skybridge" || building.connector || exits.some(exit=>exit.door.link)?[]:buildInteriorGalleries(add,width,depth,h,metal,light);
  const cityRole=webgl?cityInteriorRole(building,floor,h):null;
  const glazedRear=cityRole==="hangar" || cityRole==="concourse";
  const blockedWindows=new Set<WorldBox>();
  const finish=()=>{
    if(building.floors>1) buildLiftCabin(add,lift,h,metal,light,true);
    const roomBoxes=building.floors>1?boxes.map(box=>recessLiftFloor(box,lift)):boxes;
    const crewSeed=randomFor(state.seed,building.cx,building.cz,building.id+"/work/"+floor);
    const workers=deck?stationWorkers(deck,obstacles,crewSeed):interiorWorkers(obstacles,width,depth,crewSeed);
    const workerModels=webgl?workers.map(createInteriorWorker):[];
    const cityVisuals=cityRole?buildCityInteriorVisuals(cityRole,{width:w,depth:d,height:h}):null;
    const stationVisuals=webgl && orbital && !deck?buildStationRoomVisual(building.use,w,d,h,isExit):null;
    const dome=stationVisuals!==null && building.use==="view";
    const renderBoxes=glazedRear || dome?roomBoxes.filter(box=>{
      if(glazedRear && !blockedWindows.has(box) && box.z===-depth && (box.material===MAT.concrete || box.material===MAT.steel)) return false;
      return !dome || box.y!==h && (!platforms.length || box.y!==h*.77 && box.y!==h-(h-h*.77)/1.6);
    }):roomBoxes;
    const sector={mesh:new THREE.Group(),bands:[renderBoxes,[],[],[],[],[],[]]};
    const liftDoor=building.floors>1?{width:liftThreshold.width,height:Math.min(3.14,h-.49),depth:liftThreshold.doorDepth,
      offset:1,y:0,z:lift.z+liftThreshold.z,mesh:null as THREE.Mesh|null}:null;
    if(webgl){
      drawBands(sector,0);
      if(cityVisuals) sector.mesh.add(cityVisuals.group);
      if(stationVisuals) sector.mesh.add(stationVisuals.group);
      for(const model of workerModels) sector.mesh.add(model.group);
      if(liftDoor){
        const mesh=new THREE.Mesh(makeGeometry("liftDoor"),cabinDoorPaint);
        mesh.scale.set(liftDoor.width,liftDoor.height,liftDoor.depth);
        mesh.position.set(lift.x,0,liftDoor.z);
        mesh.visible=false;
        sector.mesh.add(mesh);
        liftDoor.mesh=mesh;
      }
      interiorScene.add(sector.mesh);
    }
    const spawn=fromLift || !insideEntry?{x:lift.x,y:0,z:lift.z+1.1}:
      {x:insideEntry.local.x-insideEntry.nx*2.1,y:0,z:insideEntry.local.z-insideEntry.nz*2.1};
    const p=saved && [saved.x,saved.y,saved.z].every(Number.isFinite) &&
      (deck?stationWalkable(deck,saved.x,saved.z):Math.abs(saved.x)<width && Math.abs(saved.z)<depth) &&
      interiorFloor(platforms,saved.x,saved.z,saved.y+.43)===saved.y &&
      !blocksInterior(obstacles,saved.x,saved.y,saved.z,.24)?{...saved}:spawn;
    interior={building,floor,sector,boxes:roomBoxes,obstacles,platforms,workers,workerModels,activityTime:0,lift,liftDoor,width,height:h,depth,center,exits,deck,cityVisuals,stationVisuals,p};
    state.inside={id:building.id,cx:building.cx,cz:building.cz,band:building.band,floor,entryFloor:building.entryFloor,orbit:building.orbit};
    resetInput();
    state.yaw=p===spawn?fromLift?Math.PI:insideEntry?Math.atan2(insideEntry.nx,insideEntry.nz):0:savedYaw;
    state.pitch=p===spawn?0:savedPitch;
    updateHUD();
    save();
  };
  if(deck){finish();return;}
  add(0,-.24,0,w+.3,.48,d+.3,metal,MAT.deck);
  if(platforms.length){
    const ceiling=h*.77,transition=(h-ceiling)/.8;
    add(0,h,0,w*.42+.3,.6,d+.3,wall,MAT.steel);
    for(const side of [-1,1]){
      add(side*w*.415,ceiling,0,w*.17+.3,.60,d+.3,metal,MAT.steel);
      add(side*w*.27,h-transition/2,0,d+.3,transition,w*.12+.15,wall,MAT.panel,false,"grade",-side*Math.PI/2);
      for(const row of [-.68,-.32,.08,.51]){
        add(side*w*.326,ceiling-.44,depth*row,.64,.15,d*.14,light,MAT.light);
      }
    }
  }else{
    add(0,h,0,w+.3,.6,d+.3,wall,MAT.steel);
  }
  const sill=orbital?.86:prison?2.04:1.04;
  const header=Math.max(sill,Math.min(h-.25,orbital?7.2:prison?2.94:program?h*.76:3.72));
  const opening=1.67,doorHeight=3.1;
  const roomY=floorAltitude(building,floor);
  for(const [nx,nz] of [[-1,0],[1,0],[0,-1],[0,1]]){
    const limit=nx?depth:width;
    const wallExits=exits.filter(exit=>exit.nx===nx && exit.nz===nz)
      .sort((a,b)=>nx?a.local.z-b.local.z:a.local.x-b.local.x);
    const strip=(start: number,end: number,bottom: number,top: number,material: number)=>{
      if(end-start<.001 || top-bottom<.001) return;
      const middle=(start+end)/2,length=end-start;
      add(nx?nx*width:middle,(top+bottom)/2,nz?nz*depth:middle,nx?.42:length,top-bottom,nx?length:.42,
        material===MAT.concrete?wall:metal,material);
    };
    const segment=(start: number,end: number)=>{
      if(simple && nx===0 || building.connector && building.floors===1 || nz>0){
        strip(start,end,0,h,MAT.concrete);
        return;
      }
      strip(start,end,0,sill,MAT.concrete);
      strip(start,end,header,h,MAT.concrete);
      for(let at=start;at<end-.001;at+=6.7){
        const edge=Math.min(at+6.7,end);
        const blocked=windowBayBlocked(at,edge,(along,outward)=>{
          const x=nx?nx*(width+outward):along,z=nz?nz*(depth+outward):along;
          return collision(center.x+x*cos+z*sin,center.z-x*sin+z*cos,
            roomY+sill+.1,roomY+header-.1,Math.min(.4,(edge-at)/2),building.owner);
        });
        if(blocked){
          // The custom rear glazing replaces the standard wall, including the sill.
          const behindGlazing=glazedRear && nz<0;
          const previousSize=boxes.length;
          strip(at,edge,behindGlazing?0:sill,behindGlazing?h:header,MAT.concrete);
          if(boxes.length>previousSize) blockedWindows.add(boxes[boxes.length-1]);
        }else strip(at,Math.min(at+.39,edge),sill,header,MAT.steel);
      }
    };
    let start=-limit;
    for(const exit of wallExits){
      const at=nx?exit.local.z:exit.local.x;
      segment(start,at-opening);
      strip(Math.max(start,at-opening),at+opening,doorHeight,h,MAT.concrete);
      start=Math.max(start,at+opening);
      const {x,z}=exit.local,angle=Math.atan2(nx,nz);
      for(const side of [-1,1]){
        add(x+side*opening*nz-nx*.26,1.54,z-side*opening*nx-nz*.26,.27,3.08,.56,metal,MAT.steel,false,"",angle);
      }
      add(x-nx*.22,1.52,z-nz*.22,3.28,3.04,.25,metal,MAT.panel,false,"",angle);
      add(x-nx*.34,3.08,z-nz*.34,3.32,.19,.38,light,MAT.light,false,"",angle);
      if(h>=3.65) add(x-nx*.36,3.36,z-nz*.36,2.55,.47,.12,0xffffff,MAT.sign+14,false,"",angle);
    }
    segment(start,limit);
  }
  if(building.use==="skybridge"){
    add(0,.026,0,w-2,.05,4,metal,MAT.grating);
    for(let x=-width+5;x<width;x+=9){
      add(x,h-.31,0,2.4,.13,1.1,light,MAT.light);
      for(const side of [-1,1]){
        add(x,.031,side*2,.18,.06,.36,light,MAT.light);
        if(!exits.some(exit=>Math.abs(x-exit.local.x)<4)){
          add(x,.63,side*(depth-2.7),2.6,1.26,.62,metal,MAT.steel,true,"propBench");
        }
      }
    }
    finish();
    return;
  }
  if(building.connector && building.floors===1){
    for(let z=-depth+4;z<depth;z+=8){
      for(const side of [-1,1]) add(side*(width-1.6),h-.37,z,.23,.12,3,light,MAT.light);
    }
    finish();
    return;
  }
  if(!simple && !prison){
    for(const side of [-1,1]){
      for(const row of [-.70,-.34,.10,.55]){
        const x=side*(width-.91),z=depth*row;
        if(exits.some(exit=>exit.nx===side && Math.abs(z-exit.local.z)<2.7)) continue;
        add(x,h*.48,z,1.56,h*.96,1.48,metal,MAT.steel,true,"facadePier");
        add(x-side*.77,h*.65,z,.24,h*.40,.49,light,MAT.light);
      }
      add(side*width*.66,h-.55,0,Math.min(w*.17,8),.54,d-.7,metal,MAT.panel);
    }
  }
  const furnishingsStart=boxes.length;
  const rng=randomFor(state.seed,building.cx,building.cz,building.id+"/inside/"+floor);
  if(canyonBank && use==="homes" || surfaceBuilding && !(program==="civic" && isExit)){
    buildSurfaceRooms(add,width,depth,h,wall,metal,light,floor);
  }else if(program && floor>2 && !isExit){
    furnishLargeFloor(add,w,d,h,["work","services","homes"][floor%3],wall,metal,light,rng);
  }else if(program){
    furnishCityRoom(add,w,d,h,building,floor,wall,metal,light,rng);
  }else if(orbital){
    furnishOrbitRoom(add,w,d,h,building.use,wall,metal,light,rng);
  }else if(canyonBank || megablock || building.type===20 || building.type===21 || (building.w>41 && building.type<0)){
    furnishLargeFloor(add,w,d,h,use,wall,metal,light,rng);
  }else if(building.type>=8){
    if(building.type===11){
      add(0,.35,-depth+5,Math.min(w-4,27),.7,7,0x854d6c,MAT.deck);
      add(0,3.8,-depth+4,Math.min(w-4,27),.18,1.8,0xffbbd0,MAT.light);
      for(const x of [-width*.47,width*.47]) for(const z of [-8,-3,2,7]){
        add(x,.47,z,6,.94,1.9,0x68435e,MAT.steel,true);
      }
    }else if(building.type===12){
      add(0,.07,-7,Math.min(w-3,19),.14,15,0x61516e,MAT.deck);
      for(const s of [-1,1]) add(s*width*.58,3.8,-7,1,.33,15,s<0?0xe591e7:0x84e8f0,MAT.light);
    }else if(building.type===13){
      add(-width*.55,.56,-4,2.4,1.12,Math.min(d-8,20),0x6a4562,MAT.steel,true);
      add(-width*.55,1.2,-4,2.7,.16,Math.min(d-8,20),0xffb98a,MAT.light);
      for(const z of [-9,-3,3]) add(width*.49,.45,z,3.2,.9,2.6,0x805666,MAT.steel,true);
    }else if(prison){
      const hall=5.8,cellW=width-hall-.55;
      if(floor===entryFloor){
        const z=4;
        for(const s of [-1,1]){
          const x=s*(hall+cellW*.43);
          add(x,.76,z,cellW*.77,1.52,4.7,0x566270,MAT.steel,true);
          add(x,1.69,z-.21,cellW*.69,.32,4.55,0x7794a1,MAT.glass);
          add(x,2.18,z,cellW*.78,.15,4.82,light,MAT.light);
        }
      }
      for(const side of [-1,1]){
        const divider=side*(hall+cellW/2);
        for(let z=-depth+7;z<depth-15;z+=7.8){
          if(floor===entryFloor && z>-.5) break;
          add(divider,1.66,z-3.65,cellW,3.32,.37,0x53616b,MAT.concrete,true);
          add(divider,1.02,z+3.45,cellW,2.04,.34,0x56616b,MAT.steel,true);
          obstacles.push({x:side*hall,y:1.75,z,w:.24,h:3.5,d:7.3,angle:0,roll:0,shape:"",color:0,material:0});
          for(let offset=-3.27;offset<3.32;offset+=.64){
            add(side*(hall-.08),1.66,z+offset,.18,3.29,.17,0x758693,MAT.steel);
          }
          for(const y of [.23,1.15,3.26]) add(side*(hall-.19),y,z,.21,.17,7.3,metal,MAT.steel);
          const bunk=side*(width-2.2);
          for(const y of [.52,1.75]){
            add(bunk,y,z-.7,2.2,.22,4.85,0x4c5f6b,MAT.steel,true);
            add(bunk,y+.16,z-.74,1.74,.22,4.39,0x92918b,MAT.deck);
          }
          add(side*(width-2.8),.64,z+2,1.3,1.28,1.7,0x697980,MAT.steel,true);
          add(side*(hall-.23),3.49,z+.9,.19,.32,1.1,0xde8f7e,MAT.light);
        }
      }
      add(0,.028,-3,3.1,.052,d-12,0x566c76,MAT.deck);
    }else if(building.type>=14){
      for(const side of [-1,1]) for(const z of [-depth*.57,-depth*.22,depth*.13]){
        const x=side*width*.55;
        if(building.type===14){
          add(x,1.26,z,6.6,2.52,5.8,0x537a83,MAT.steel,true,"tank");
          add(x,2.59,z,6.32,.16,5.48,0x8ddfd4,MAT.light,false,"rotunda");
        }else if(building.type===15){
          add(x,.91,z,7.1,1.82,5.2,0xa78463,MAT.steel,true,"propCargo");
          add(x,2.59,z,5.3,1.31,4.88,0x706860,MAT.steel,false,"propCargo");
        }else if(building.type===16 || building.type===18){
          const trim=building.type===16?0xf0abd4:0xf4c885;
          add(x,.63,z,6.6,1.26,4.2,0x6a565a,MAT.steel,true);
          add(x,3.54,z,7.7,.74,5.3,0x9b6b72,MAT.steel,false,"canopy");
          for(const s of [-1,1]) add(x+s*3.1,1.65,z,.24,3.3,.28,metal,MAT.steel);
          add(x,3.28,z+2.42,6.4,.15,.13,trim,MAT.light);
        }else if(building.type===17){
          add(x,.40,z,7.72,.80,5.2,0x577065,MAT.steel,true);
          for(const dx of [-2,0,2]) add(x+dx,1.62,z,1.82,1.69,3.7,0x8daf78,MAT.foliage,false,"vault");
        }else{
          add(x,.57,z,5.2,1.14,2.66,0x52667d,MAT.steel,true);
          add(x,1.25,z,4.2,.23,1.78,0xb0ccf6,MAT.light);
        }
      }
      if(building.type===19){
        add(0,.57,-depth*.54,7,1.14,6,0x51677e,MAT.steel,true,"rotunda");
        add(0,2.53,-depth*.54,3.6,2.53,7.1,0x829cb6,MAT.steel,true,"tank");
      }
    }else{
      for(const s of [-1,1]){
        add(s*width*.53,1.2,-6,5.5,2.4,11,0x405b68,MAT.steel,true);
        add(s*width*.53,2.45,-6,5.3,.18,2.6,building.type===10?0xacd4ff:0xb8ce87,MAT.light);
      }
    }
  }else if(building.type===0 && width>13){
    for(const side of [-1,1]) for(const z of [-depth*.59,-depth*.19,depth*.18]){
      const x=side*width*.43;
      add(x,1.03,z,5.6,2.06,4.0,0x645047,MAT.steel,true);
      add(x,2.19,z,6,.29,4.45,0x8e6d53,MAT.steel);
      add(x,3.54,z,7.36,.63,5.21,side<0?0x926863:0x688080,MAT.steel,false,"canopy");
      add(x,3.19,z+2.42,6.45,.14,.12,light,MAT.light);
      for(const dx of [-2.4,2.4]) add(x+dx,2.60,z-1.6,.15,1.45,.14,metal,MAT.steel);
    }
  }else if(station && width>12){
    const platformX=width*.43,platformZ=-depth*.36;
    add(platformX,.22,platformZ,Math.min(width*.7,15),.44,Math.min(depth*.6,26),0x52636c,MAT.grating);
    add(platformX,2.05,platformZ,4.1,2.39,8.2,0xa7bbc0,MAT.steel,true,"shuttle");
    for(const s of [-1,1]) add(platformX+s*4.2,.53,platformZ,.27,.12,11,light,MAT.light);
    add(-width*.45,3.93,-depth*.30,6.1,.12,2.5,0xffffff,MAT.sign+6);
  }else if(simple){
    const x=-width+2.3,z=-depth+4;
    add(x,.36,z,2.6,.31,4.3,0x71624e,MAT.steel,true);
    add(x,.60,z+.51,2.45,.18,2.45,0x705459,MAT.grating);
    add(x,.62,z-1.39,1.42,.25,.60,0xa49788,MAT.deck);
  }else if(width>12){
    for(const side of [-1,1]){
      add(side*width*.5,1.73,-depth*.19,.28,3.46,6.4,0x54636b,MAT.glass,true);
      add(side*width*.5,3.38,-depth*.19,.40,.41,6.47,light,MAT.light);
    }
  }
  if(!program) for(let z=depth-3;z>-depth+1;z-=simple?5.4:7.8){
    add(0,h-.37,z,Math.min(w-3,13),.16,.52,light,MAT.light);
  }
  const sideItem=(x: number,z: number,large: boolean)=>{
    if(station){
      add(x,.33,z,2.3,.65,large?6.2:3.3,0x617488,MAT.steel,true);
      add(x+.84,.80,z,.35,.55,large?6.1:3.2,0x84959c,MAT.steel);
      add(x,3.61,z,1.42,.59,3.4,0xffffff,MAT.sign+6);
    }else if(industrial || building.type===0){
      const size=large?3.15:2.2;
      add(x,1.02,z,size,2.02,size*.82,wall,MAT.steel,true);
      add(x,2.19,z,size*.88,.28,size*.72,0xaa906c,MAT.steel);
      add(x,1.33,z-size*.43,size*.67,.21,.08,light,MAT.light);
    }else if(civic){
      add(x,.42,z,2.7,.84,3.2,0x62676b,MAT.concrete,true);
      add(x,1.28,z,.43,1.7,.53,0x73684f,MAT.steel);
      add(x,2.51,z,2.3,2.25,2.5,0x778e6c,MAT.foliage,false,"flare");
    }else{
      add(x,.66,z,2.65,1.32,3.4,metal,MAT.steel,true);
      add(x-.22,1.55,z,.55,.44,2.2,0x8db3ba,MAT.glass);
    }
  };
  if(!surfaceBuilding && !program && !orbital && !prison && !megablock && building.type!==21 && building.type!==20 && !(building.w>41 && building.type<0)){
    for(const s of [-1,1]){
      for(let i=0,z=-depth+4;z<depth-11;z+=7.7,i++){
        const side=s*(width-3.1-rng()*1.1);
        sideItem(side,z,i%2===0);
        if(!simple) add(s*(width-.31),header+.15,z,.085,.20,4.2,light,MAT.light);
      }
    }
    if(!simple){
      const back=-depth+2.6;
      add(0,.35,back,Math.min(w*.67,27),.7,3.0,0x626c70,MAT.steel,true);
      for(const s of [-1,1]) add(s*w*.34,1.95,-depth+.29,.37,3.9,.37,light,MAT.light);
    }
  }
  for(let i=boxes.length-1;i>=furnishingsStart;i--){
    const box=boxes[i];
    if(box.y+box.h/2<=.08 || box.y-box.h/2>=2.1) continue;
    const blocksExit=exits.some(({local,nx,nz,door})=>{
      const reach=door.link?(nx?width:depth):4;
      const halfX=(Math.abs(Math.cos(box.angle))*box.w+Math.abs(Math.sin(box.angle))*box.d)/2;
      const halfZ=(Math.abs(Math.sin(box.angle))*box.w+Math.abs(Math.cos(box.angle))*box.d)/2;
      return Math.abs(box.x-local.x+nx*reach/2)<halfX+(nx?reach/2:1.7)
        && Math.abs(box.z-local.z+nz*reach/2)<halfZ+(nz?reach/2:1.7);
    });
    if(!blocksExit) continue;
    boxes.splice(i,1);
    const obstacle=obstacles.indexOf(box);
    if(obstacle>=0) obstacles.splice(obstacle,1);
  }
  finish();
}

function furnishLargeFloor(add: AddRoomBox,w: number,d: number,h: number,use: string,
  wall: number,metal: number,light: number,rng: () => number){
  const half=w/2,end=d/2;
  for(const s of [-1,1]) for(let z=-end+10;z<end-13;z+=w>95?14:11){
    const x=s*half*.59,span=Math.min(half*.56,21);
    if(use==="street"){
      const tint=[0xa98668,0x748e86,0x9a6970][Math.floor(rng()*3)];
      add(x,.74,z,span,1.48,6.1,metal,MAT.steel,true);
      add(x,h*.58,z,span+1.5,.9,8.4,tint,MAT.steel,false,"canopy");
      add(x,h*.52,z+4,span*.88,.24,.25,light,MAT.light);
      for(const post of [-1,1]) add(x+post*span*.44,h*.27,z-2,.35,h*.54,.47,wall,MAT.steel,true);
    }else if(use==="homes"){
      add(x,1.8,z,span,3.6,.31,wall,MAT.concrete,true);
      add(x+s*span*.4,1.8,z+3.1,.37,3.6,6.3,wall,MAT.concrete,true);
      add(x+s*span*.22,.48,z+3.7,2.5,.96,1.5,0xa18b69,MAT.steel,true);
      add(x,3.83,z,span*.72,.16,.28,light,MAT.light);
    }else if(use==="work"){
      add(x,1.55,z,span*.85,3.1,6.9,wall,MAT.steel,true,rng()<.5?"tank":"oct");
      add(x,3.18,z,span*.69,.28,6.15,0x9a7652,MAT.steel);
      add(x,2.10,z+3.48,span*.51,.32,.13,light,MAT.light);
      add(x,h-.90,z,1.6,.73,10.8,0x6d7978,MAT.steel);
    }else{
      add(x,.51,z,span*.78,1.02,4.2,metal,MAT.steel,true);
      add(x+s*span*.14,1.26,z,span*.35,.49,2.3,0x829fa8,MAT.glass);
      if(use==="services" && rng()>.47) add(x,2.89,z-2.22,span*.67,3.1,.37,wall,MAT.concrete,true);
    }
    const edge=s*Math.min(6,half*.30);
    add(edge,.021,z,1.2,.04,8,light,MAT.deck);
  }
  if(use==="street"){
    const plaza=-end*.12;
    add(0,.026,plaza,18,.052,17,0x597781,MAT.deck);
    for(const side of [-1,1]){
      const x=side*12.5;
      for(const z of [plaza-16,plaza+16]){
        add(x,.64,z,8.7,1.28,7.3,0x65727a,MAT.steel,true);
        add(x,3.8,z,9.3,.52,8.6,side<0?0x9a6b75:0x688d85,MAT.steel,false,"canopy");
        for(const offset of [-3.6,3.6]) add(x+offset,1.96,z-2.6,.37,3.9,.37,metal,MAT.steel,true);
        add(x,3.56,z+4.25,8.15,.17,.22,side<0?0xffba87:0x9edbcf,MAT.light);
      }
      add(side*8.85,2.4,plaza,.55,4.8,1.05,wall,MAT.steel,true);
      add(side*8.52,3.55,plaza,.18,2.2,2.1,0x9bc7ce,MAT.glass);
      add(side*19,1.06,plaza,9,2.12,2.1,0x687b82,MAT.deck,true);
    }
  }
  for(const z of [-end*.66,-end*.21,end*.24]){
    add(0,h-.68,z,Math.min(w-3,36),.23,1.08,metal,MAT.steel);
    add(0,h-.84,z,Math.min(w-4,33),.13,.53,light,MAT.light);
  }
}

function furnishOrbitRoom(add: AddRoomBox,w: number,d: number,h: number,use: Building["use"],
  wall: number,metal: number,light: number,rng: () => number){
  const half=w/2,end=d/2;
  for(const s of [-1,1]){
    for(const z of [-end+7,-end*.25,end*.27]){
      add(s*(half-3.1),.47,z,4.7,.94,2.1,metal,MAT.steel,true,"propBench");
      add(s*(half-.39),.25,z,.15,.25,6.1,light,MAT.light);
    }
    add(s*4.6,.022,0,.24,.04,d-1,0x88cbd4,MAT.deck);
  }
  if(use==="market"){
    for(const s of [-1,1]) for(const lane of [-1,1]){
      const x=s*12,z=lane*7;
      const tint=[0xd08366,0x7ca7b2,0xb0916b,0x907aa8][Math.floor(rng()*4)];
      add(x,1.02,z,8.4,2.04,5.5,metal,MAT.steel,true);
      add(x,4.45,z,9.3,.46,6.6,tint,MAT.steel,false,"canopy");
      add(x,4.14,z+3.16,8.3,.19,.16,tint,MAT.light);
      for(const delta of [-2.7,.15,2.6]) add(x+delta,2.46,z,1.28,.73,1.75,tint,MAT.steel,false,"propCargo");
    }
  }else if(use==="work" || use==="cargo"){
    const yard=use==="work";
    for(const side of [-1,1]){
      add(side*12.3,1.43,-3,6.1,2.85,18,wall,MAT.steel,true);
      add(side*12.3,2.96,-3,6.3,.31,18.3,0xdc9067,MAT.light);
      add(side*12.3,7,-4,1.3,4.2,21,metal,MAT.steel);
      for(const z of [-7,6]) add(side*12.4,1.2,z,4.9,2.4,3.8,0x7e8382,MAT.steel,false,"propCargo");
    }
    add(0,yard?3.5:2.5,-end*.38,10.2,yard?5:3.2,13,0x6a909e,MAT.steel,true,yard?"shuttle":"propCargo");
    add(0,7.92,-end*.38,w-8,.80,2.1,0xa5825f,MAT.steel);
    add(0,7.35,-end*.38,w-9,.31,.32,0xffbd8c,MAT.light);
  }else{
    add(0,.68,-end*.37,7.1,1.35,7.1,0x536d86,MAT.steel,true,"rotunda");
    add(0,1.92,-end*.37,4.39,1.05,4.39,0x73c1e6,MAT.glass,false,"observatory");
    add(0,1.44,-end*.37,6.92,.17,6.92,light,MAT.light,false,"rotundaRim");
    for(const s of [-1,1]) add(s*8,.61,-end*.67,4.7,1.22,2.9,metal,MAT.steel,true,"propPanel");
  }
  for(const z of [-end*.72,-end*.22,end*.27,end*.74]){
    add(0,h-.74,z,w-4,.44,1.32,wall,MAT.steel);
    add(0,h-1.02,z,w-8,.18,.44,light,MAT.light);
  }
}

function discardRoom(){
  if(!interior) return;
  if(webgl){
    interior.cityVisuals?.group.removeFromParent();
    interior.cityVisuals?.dispose();
    interior.stationVisuals?.dispose();
    for(const node of [...interior.sector.mesh.children]) if(node instanceof THREE.Group) removeBand(interior.sector.mesh,node);
    interiorScene.remove(interior.sector.mesh);
  }
  interior=null;
}

function exitNear(room: Interior){
  return room.p.y<=.45?room.exits.find(exit=>distances(room.p,exit.local)<4):undefined;
}

function leaveBuilding(){
  const room=interior,exit=room && exitNear(room);
  if(!exit) return;
  const {door}=exit;
  if(door.link){
    const {building}=room;
    const sector=sectors.get(chunkKey(building.cx,building.cz));
    const destination=sector?.entrances[building.band].find(entry=>entry.id===door.link)
      ??sector?.deckEntrances[building.band].find(entry=>entry.id===door.link);
    const arrival=destination?.doors?.find(candidate=>candidate.link===building.id);
    if(destination && arrival) openBuilding(destination,arrival.floor,false,building.id);
    return;
  }
  const heading=door.heading??room.building.heading,sin=Math.sin(heading),cos=Math.cos(heading);
  stream(door.x,door.y,door.z);
  for(const distance of [.56,1.15,1.7]){
    const x=door.x+sin*distance,z=door.z+cos*distance;
    const y=surface(x,z,door.y+.50);
    if(y<door.y-.62 || collision(x,z,y+.38,y+1.69,.34) || y>=VACUUM_Y && !orbitPressurized({x,y,z})) continue;
    state.player={x,y,z};
    landAtPlayer();
    discardRoom();
    state.inside=null;
    state.yaw+=heading;
    resetInput();
    survey();
    updateHUD();
    save();
    return;
  }
}

function roomAction(){
  if(!interior || interior.p.y>.45) return "";
  const {p,lift,building}=interior;
  if(exitNear(interior)?.door.link) return "exit";
  if(building.floors>1 && Math.abs(p.x-lift.x)<2.05 && p.z>=lift.z-1.3 && p.z<=lift.z+3.1) return "lift";
  if(exitNear(interior)) return "exit";
  return "";
}

function moveInterior(x: number,z: number){
  if(!interior || !x && !z) return;
  const {p,width,depth,obstacles,platforms,deck}=interior;
  const xBefore=p.x,zBefore=p.z;
  const move=(x: number,z: number)=>{
    if(deck && !stationWalkable(deck,x,z)) return;
    const y=interiorFloor(platforms,x,z,p.y+.43);
    if(blocksInterior(horizontalCandidates(obstacles,x,z,.34),x,y,z,.24)) return;
    Object.assign(p,{x,y,z});
  };
  move(deck?p.x+x:clamp(p.x+x,-width+.35,width-.35),p.z);
  move(p.x,deck?p.z+z:clamp(p.z+z,-depth+.35,depth-.42));
  if(xBefore!==p.x || zBefore!==p.z) markDirty();
}

function floorAltitude(building: Building,floor: number){
  const entry=building.doors?.[0];
  if(building.floorHeights && entry) return entry.y+building.floorHeights[floor];
  if(building.baseY!==undefined) return building.baseY+floor*(building.floorHeight??storeyHeight);
  const door=building.doors?.find(door=>door.floor===floor && !door.link);
  if(door) return door.y;
  return building.y+(floor-(building.entryFloor??0))*(building.floorHeight??(building.band===0?4.3:storeyHeight));
}

function roomView(room: Interior){
  const {p,building,floor,center}=room;
  const cos=Math.cos(building.heading),sin=Math.sin(building.heading);
  return {x:center.x+p.x*cos+p.z*sin,
    y:floorAltitude(building,floor)+p.y,
    z:center.z+p.z*cos-p.x*sin};
}

function roomContainsWalker(x: number,z: number,padding=.65){
  if(!interior) return false;
  const {building,width,depth,center,deck}=interior;
  const dx=x-center.x,dz=z-center.z;
  const cos=Math.cos(building.heading),sin=Math.sin(building.heading);
  if(deck) return stationWalkable(deck,dx*cos-dz*sin,dx*sin+dz*cos);
  return Math.abs(dx*cos-dz*sin)<width+padding && Math.abs(dx*sin+dz*cos)<depth+padding;
}

function renderExteriorFromRoom(dt: number,now: number){
  if(!interior) return;
  const p=roomView(interior);
  const {building,width,height,depth,center,deck}=interior;
  stream(p.x,p.y,p.z);
  walkingCamera(p.x-origin.x,p.y-origin.y,p.z-origin.z,state.yaw+interior.building.heading);
  const s=state.ship;
  const roomY=p.y-interior.p.y;
  const shipOverlapsRoom=s.y>roomY-.85 && s.y<roomY+height+.85 && roomContainsWalker(s.x,s.z,2.4);
  vehicle.visible=!shipOverlapsRoom && distances(s,p)<430 && Math.abs(s.y-p.y)<300;
  vehicle.position.set(s.x-origin.x,s.y-origin.y,s.z-origin.z);
  vehicle.rotation.set(0,s.yaw+Math.PI,0);
  renderRail(null);
  hiddenOwner.value=building.owner;
  // The trade hall's hull is hidden by owner. Its rectangular bounds also contain the hangar.
  if(!deck?.areas.some(area=>area.ellipse)){
    const underfloor=interior.liftDoor?liftThreshold.height:0;
    roomClipCenter.value.set(center.x-origin.x,roomY-origin.y+(height-underfloor)/2,center.z-origin.z);
    roomClipSize.value.set(width+.04,(height+underfloor)/2+.03,depth+.04);
    roomClipHeading.value.set(Math.cos(building.heading),Math.sin(building.heading));
  }
  renderExterior(p,dt,now);
  roomClipSize.value.y=0;
  hiddenOwner.value=0;
}

function renderInterior(now: number){
  if(!interior || !engine) return;
  lightLevel.value=.49;
  grade.value=.22;
  nightSky.value=0;
  layerAir.value.set(-1e6,1e6);
  fogTone.setHex(0x26373e);
  cityMist.value.z=0;
  interior.activityTime=now;
  interior.cityVisuals?.update(now);
  interior.stationVisuals?.update(now/1000);
  const {building,floor,sector,workerModels,center,liftDoor}=interior;
  if(liftDoor){
    liftDoor.offset=floorTrip?liftDoorOffset((now-floorTrip.started)/floorTrip.duration):1;
    // The Forma door skin starts .16 m above the tooth tips in the 3.14 m model.
    liftDoor.y=liftDoor.height*(.5+liftDoor.offset-.16/3.14);
    if(liftDoor.mesh){
      liftDoor.mesh.visible=liftDoor.offset<1;
      liftDoor.mesh.position.y=liftDoor.y;
      cabinDoorTop.value=1-liftDoor.y/liftDoor.height;
    }
  }
  for(const model of workerModels) model.update(now);
  if(gpuEngine){
    sector.mesh.position.set(center.x-origin.x,floorAltitude(building,floor)-origin.y,center.z-origin.z);
    sector.mesh.rotation.y=building.heading;
    renderLinear(gpuEngine,interiorScene,camera,false);
    present(gpuEngine);
  }else engine.render(interiorScene,camera);
}

export {
  interiorScene, interior, entranceNear, exitNear, openBuilding, discardRoom, leaveBuilding, roomAction,
  moveInterior, floorAltitude, roomContainsWalker, renderExteriorFromRoom, renderInterior,
};

export type { AddRoomBox };
