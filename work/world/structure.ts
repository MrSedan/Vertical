import { addExhaust } from "./ventilation.ts";
import { buildSkylaneTunnel, dressCanyonFacade, tunnel } from "./canyon-exteriors.ts";
import type { TunnelSite } from "./canyon-exteriors.ts";
import { buildCityDistrict, buildLeisurePromenade, buildThemedStreet, districtRoad, districtSpan } from "./city-districts.ts";
import { buildDeckServices, buildGrade, buildRaisedStreet } from "./concourses.ts";
import { dressTower, storeyHeight, towerStyles } from "./districts.ts";
import { atriumWallDistance, streetDeckHeight, streetDepth, TOWER_SHOULDER_ROOF_EDGE } from "./geometry.ts";
import { complexAt, groundStreetInset, namedStreetZ, sectorRoad } from "./layout.ts";
import { buildThemedDistrict } from "./themed-districts.ts";
import {
  LEVELS, RAIL_Y, RAIL_Z, SHAFT_FOUNDATION_FRONT, SHAFT_FOUNDATION_HALF_WIDTH, SHAFT_Z, SHAFT_WALL_RADIUS, SIZE, SKYLANE_HEIGHTS, STAIRS_BASE, STAIRS_DEPTH, STAIRS_END, STAIRS_START, STOP_X,
  STOP_Z, TOP,
} from "./world-constants.ts";
import {
  CITY_FLOOR, DISTRICT_DEPTH, MAT, SURFACE_DECK, SURFACE_DEPTH, THEMED_LEVELS, WASTE_LIMIT, buildingKey, hash,
  lerp, levelAt, randomFor, shaftIn,
} from "./world.ts";
import type {
  AddBox, AttachBuilding, ClearanceBounds, DistrictStreet, Door, Footprint, HorizontalPoint,
  LandingPad, Level, Place, PowerTerminal, Shaft, ThemeDock, WorldBox,
} from "./world-types.ts";

type Atrium = Extract<Footprint, { kind: "atrium" }>;

function supportSite(seed: string,cx: number,cz: number){
  const gx=Math.floor(cx/2),gz=Math.floor(cz/2);
  const r=randomFor(seed,gx,gz,"structural-core");
  if(cx!==gx*2+Math.floor(r()*2) || cz!==gz*2+Math.floor(r()*2)) return null;
  return {x:(r()<.5?-1:1)*166,z:(r()<.5?-1:1)*159};
}

function buildSupport(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,band: number,core: HorizontalPoint | null,detailed: boolean){
  if(!core) return;
  const level=LEVELS[band],{x,z}=core;
  const height=level.y-(band===0?CITY_FLOOR:LEVELS[band-1].y);
  const tint=band<=2?0x515358:0x5d6771;
  const id=cx+":"+cz+":"+band+":spanning-tower";
  if(band>0 && hash(seed+"/"+id)%4===0){
    const deckY=[0,...intermediateDecks(seed,cx,cz,band-1).map(deck=>deck.y),height];
    const mid=deckY.slice(1).map((y,i)=>(y+deckY[i])*.5).reduce((a,b)=>Math.abs(a-height/2)<Math.abs(b-height/2)?a:b);
    const sx=Math.sign(x),face=x-sx*23,pad={x:face-sx*22,y:mid-height,z,w:45,d:27};
    const floorHeight=8.4,floors=Math.floor(height/floorHeight);
    const style=towerStyles[band-1];
    const technical=band<=3;
    const title=(technical?"Техническая шахта №":"Межъярусная башня №")+(hash(id)%900+100);
    attach({id,title,x:face-sx*2.7,y:pad.y,z,centerX:x,centerZ:z,heading:-sx*Math.PI/2,
      floors,entryFloor:Math.floor(mid/floorHeight),floorHeight,w:52,d:42,type:technical?21:4,pad},build=>{
      for(let part=0;part<5;part++){
        const span=height/5;
        build(x,-height+(part+.5)*span-.09,z,46,span,58,style.wall[part%4],technical?MAT.steel:MAT.tower,true,false,
          0,"",0,false,null,technical?0:style.warm?-floorHeight:floorHeight);
      }
      for(const depth of [.035,.24,.68,.94]){
        build(x,-height*depth,z,59,27,73,level.metal,MAT.steel,true);
      }
      if(technical && detailed){
        for(const offset of [-20,20]){
          build(x-sx*23.4,-height/2,z+offset,1.4,height-32,3.8,0x405561,MAT.steel);
        }
        for(const h of deckY.slice(1,-1)){
          build(x,h-height+7,z,52,15,64,level.metal,MAT.panel,true);
          build(x-sx*26.2,h-height+9,z,.32,1.5,23,level.light,MAT.light);
        }
      }
      if(detailed) buildTowerLanding(build,pad,face,sx,level.metal,style.trim);
    });
    return;
  }
  add(x,-height/2-.16,z,46,height,58,tint,MAT.steel,true);
  add(x,-21,z,59,33,73,level.metal,MAT.steel,true);
  if(detailed){
    const face=x-Math.sign(x)*23.2;
    add(face,-height/2,z,1.3,height*.82,3.8,0x354956,MAT.steel);
    add(face,-59,z,.55,10,10,level.light,MAT.light);
  }
}

function buildScrapyard(add: AddBox,seed: string,cx: number,cz: number,detailed: boolean){
  const r=randomFor(seed,cx,cz,"scrapyard");
  const colors=[0x554340,0x685044,0x5d5c51,0x474f4c,0x704d41,0x4e4541];
  const scrapColors=[0xa18879,0xb19a84,0xada895,0x879995,0xc1917d,0x97857c];
  for(let ix=-1;ix<=1;ix++) for(let iz=-1;iz<=1;iz++){
    const x=ix*143+lerp(-17,17,r()),z=iz*143+lerp(-17,17,r());
    const height=lerp(16,32,r()),width=lerp(121,175,r()),depth=lerp(119,168,r());
    const floor=streetHeight(x,z,CITY_FLOOR,16,null);
    add(x,floor+height/2-2,z,width,height,depth,colors[Math.floor(r()*colors.length)],MAT.concrete,
      false,false,(r()-.5)*.51,detailed?"scrapHeap":"flare");
    if(!detailed) continue;
    for(let i=0;i<13;i++){
      const dx=lerp(-.46,.46,r()),dz=lerp(-.46,.46,r());
      const base=height*(.84-Math.max(Math.abs(dx),Math.abs(dz))*.95);
      const h=lerp(1,8,r()),w=lerp(3,19,r()),d=lerp(3,20,r());
      const shape=["scrapPlating","scrapEngine","scrapTank","scrapCrate"][i%4];
      add(x+width*dx,Math.min(WASTE_LIMIT-2,floor+base+h*.3),z+depth*dz,w,h,d,
        scrapColors[Math.floor(r()*scrapColors.length)],MAT.steel,false,false,r()*6.28,shape,lerp(-.25,.25,r()));
    }
  }
}

const streetColumns=[-SIZE/2,-SHAFT_FOUNDATION_HALF_WIDTH,SHAFT_FOUNDATION_HALF_WIDTH,SIZE/2];
const streetRows=[-SIZE/2,SHAFT_FOUNDATION_FRONT,112,SIZE/2];
const streetTileHeight=(depth: number)=>Math.min(56,Math.max(42,depth+15));

function streetHeight(x: number,z: number,y: number,depth: number,shaft: Shaft | null){
  const column=streetColumns.findIndex(edge=>x<=edge),row=streetRows.findIndex(edge=>z<=edge);
  if(column<1 || row<1 || shaft && column===2 && row===1) return y;
  const left=streetColumns[column-1],right=streetColumns[column],back=streetRows[row-1],front=streetRows[row];
  const sign=(column+row)%2===0?1:-1;
  return y+streetTileHeight(depth)*(streetDeckHeight(sign*((x-left)/(right-left)-.5),sign*((z-back)/(front-back)-.5))-.5);
}

function addStreetDeck(add: AddBox,x: number,z: number,w: number,d: number,y: number,depth: number,tint: number,reverse: boolean,walkable=true,open=false){
  const h=streetTileHeight(depth);
  add(x,y-h/2,z,w,h,d,tint,MAT.deck,true,walkable,reverse?Math.PI:0,
    open?"streetDeckOpening":"streetDeck",0,true);
  if(open){
    for(const u of [0,.25]){
      const bottom=y+h*(streetDeckHeight(u,.125)-.5);
      add(x+u*w,bottom+.59,z+d*.125,.53,1.18,d*.25,0x596c74,MAT.steel,true);
      add(x+u*w,bottom+1.23,z+d*.125,.35,.10,d*.246,0xffbb78,MAT.light);
    }
  }
}

function addDeckSlab(add: AddBox,shaft: Shaft | null,y: number,depth: number,tint: number,walkable=true){
  for(let row=1;row<streetRows.length;row++) for(let column=1;column<streetColumns.length;column++){
    const left=streetColumns[column-1],right=streetColumns[column];
    const back=streetRows[row-1],front=streetRows[row];
    const x=(left+right)/2,z=(back+front)/2,w=right-left,d=front-back;
    if(shaft && row===1 && column===2){
      const cutout: Footprint={kind:"hole",x:shaft.x,z:shaft.z,r:shaft.r-.25};
      add(x,y-depth/2,z,w,depth,d,tint,MAT.panel,true,true,0,"shaftFoundation",0,true,cutout);
    }else{
      const open=walkable && column===2 && row===2 && Boolean(shaft) && (depth===SURFACE_DEPTH || depth===48);
      addStreetDeck(add,x,z,w,d,y,depth,tint,(column+row)%2!==0,walkable,open);
      if(walkable && column!==2) deckHaunch(add,x,y-streetTileHeight(depth)*.54,z,w*.64,d*.67,depth,tint);
    }
  }
}

function deckHaunch(add: AddBox,x: number,y: number,z: number,w: number,d: number,depth: number,tint: number){
  const drop=Math.min(22,depth*.72);
  add(x,y-drop/2+.24,z,w,drop,d,tint,MAT.panel,true,false,0,"deckHaunch");
  add(x,y-drop+.28,z,w*.28,.23,d*.56,0x829ba6,MAT.steel);
  for(const offset of [-.21,.21]){
    add(x,y-drop-.01,z+d*offset,w*.24,.34,2.1,0x7cc3d1,MAT.light);
  }
}

function buildSurface(add: AddBox,seed: string,cx: number,cz: number,shaft: Shaft | null,detailed: boolean){
  addDeckSlab(add,shaft,SURFACE_DECK,SURFACE_DEPTH,0x646e73);

  const r=randomFor(seed,cx,cz,"surface");
  const side=randomFor(seed,cx,cz,"surface-services")()<.5?-1:1;
  for(const sz of [-1,1]){
    // The seams stay open above the roof for the air corridors.
    const sx=side*sz;
    const x=sx*lerp(112,157,r()),z=sz*lerp(175,185,r());
    const light=0xf5c794;
    const tint=[0xa7a291,0x8c9391,0x99978c,0x9c9b8a][Math.floor(r()*4)];
    add(x,-18,z,51,32,14,0x4c5e65,MAT.steel,true,false,0,"towerShoulder");
    add(x,-.86,z,69,2.9,19,0x586974,MAT.deck,true,true,0,"bridgeKeel",0,true);
    for(const offset of [-21,0,20]){
      const h=lerp(3.2,12.5,r()),w=lerp(12,17,r());
      add(x+offset,h/2+.48,z,w,h,13,tint,MAT.panel,true,true,0,"oct",0,true,{kind:"oct"});
      if(!detailed) continue;
      add(x+offset,h+1.10,z,w*.83,1.3,11.8,0x556b77,MAT.steel,false,false,0,"towerShoulder");
      add(x+offset,h*.65,z-sz*6.53,w*.59,.52,.19,light,MAT.light);
      for(const side of [-1,1]){
        add(x+offset+side*w*.27,h*.42,z-sz*6.53,w*.075,h*.52,.31,0x4c616d,MAT.grating);
      }
    }
    if(detailed) add(x,-.79,z-sz*9.53,64,.28,.16,light,MAT.light);
  }
}

function ridgeBankFootprint(side: number,front: number,back: number,z: number,depth: number,occupied: WorldBox[],passages: ClearanceBounds[]){
  // Keep one coherent bank in the space left by the authored lots.
  let spaces:[number,number,number,number][]=[[front,back,z-depth/2,z+depth/2]];
  const obstacles=occupied.map<[number,number,number,number]>(box=>{
    const c=Math.abs(Math.cos(box.angle)),s=Math.abs(Math.sin(box.angle));
    const halfW=(box.w*c+box.d*s)/2+5,halfD=(box.d*c+box.w*s)/2+5;
    const x=side*box.x;
    return [x-halfW,x+halfW,box.z-halfD,box.z+halfD];
  });
  for(const [left,right,,,near,far] of passages){
    obstacles.push(side>0?[left,right,near,far]:[-right,-left,near,far]);
  }
  for(const [left,right,back,front] of obstacles){
    spaces=spaces.flatMap(([l,r,n,f])=>{
      const a=Math.max(l,left),b=Math.min(r,right),near=Math.max(n,back),far=Math.min(f,front);
      if(a>=b || near>=far) return [[l,r,n,f]];
      const clear:[number,number,number,number][]=[[l,a,n,f],[b,r,n,f],[a,b,n,near],[a,b,far,f]];
      return clear.filter(([l,r,n,f])=>r-l>=34 && f-n>=34);
    });
  }
  return spaces.sort(([a,b,c,d],[e,f,g,h])=>(f-e)*(h-g)-(b-a)*(d-c))[0];
}

function buildRidgeCanyon(add: AddBox,access: ClearanceBounds[],solids: WorldBox[],seed: string,cx: number,cz: number,shaft: Shaft | null,detailed: boolean,docks: ThemeDock[],places: Place[]){
  const r=randomFor(seed,cx,cz,"ridge-canyon");
  const level=LEVELS[TOP],accent=level.light;
  const seam=lerp(-32,33,r());
  const banks=[];
  for(const s of [-1,1]) for(const dir of [-1,1]){
    const front=shaft && dir<0?lerp(120,136,r()):lerp(57,85,r());
    const back=lerp(193,212,r()),z=dir*lerp(103,125,r());
    const d=Math.min(lerp(151,192,r()),2*(215-Math.abs(z)));
    const podium=lerp(33,58,r()),height=lerp(262,585,r());
    const paint=[0x8c9497,0xa69b91,0x899ca1,0x9a8d83][Math.floor(r()*4)];
    banks.push({s,front,back,z,d,podium,height,paint});
  }
  const z=shaft?4:seam-22,y=shaft?163:lerp(112,162,r());
  const bridgeHeight=level.y+y;
  const span=[-1,1].map(side=>{
    let end=100;
    for(const box of solids){
      if(box.y+box.h/2<bridgeHeight-9 || box.y-box.h/2>bridgeHeight+14) continue;
      const cos=Math.abs(Math.cos(box.angle)),sin=Math.abs(Math.sin(box.angle));
      const halfD=(box.d*cos+box.w*sin)/2,halfW=(box.w*cos+box.d*sin)/2;
      if(Math.abs(z-box.z)>halfD+12 || side*box.x+halfW<=21) continue;
      end=Math.min(end,side*box.x-halfW-2);
    }
    return {side,end};
  });
  const bridgeClearance: ClearanceBounds[]=[
    [-105,105,level.y+y-12,level.y+y+25,z-13,z+13],
    [-24,24,level.y+y-3,level.y+y+16,z+8,z+43]
  ];
  const passages=[...access,...bridgeClearance];
  const bankVolume=canyonVolumes(add,passages,level.y,level.y-6,level.y+640);
  const occupied=solids.filter(box=>box.owner && box.h>=8 &&
    box.y+box.h/2>level.y+4 && box.y-box.h/2<level.y+640);
  const firstBank=Math.floor(randomFor(seed,cx,cz,"ridge-bank")()*banks.length);
  for(let i=0;i<banks.length;i++){
    const bank=banks[(firstBank+i)%banks.length];
    const {s,podium,height,paint}=bank;
    const base=podium+18;
    const routes=passages.filter(([, ,bottom,top])=>bottom<level.y+height && top>level.y+base);
    const bounds=ridgeBankFootprint(s,bank.front,bank.back,bank.z,bank.d,occupied,routes);
    if(!bounds) continue;
    const [front,back,near,far]=bounds,x=s*(front+back)/2,z=(near+far)/2;
    const w=Math.min(back-front,(far-near)*2.15),d=Math.min(far-near,(back-front)*2.15);
    const top=Math.min(height,7*Math.min(w,d));
    bankVolume(x,(SURFACE_DECK+base)/2,z,w,base-SURFACE_DECK,d,level.metal,MAT.steel,true,false,0,"oct");
    add(x,(base+top)/2,z,w,top-base,d,paint,MAT.tower,true,false,0,"ridgeBankTower",0,false,null,-storeyHeight);
    if(detailed) bankVolume(x-s*w*.498,base-5.9,z,.46,1.32,d*.62,accent,MAT.light);
    break;
  }
  add(0,y-1.6,z,43,3.2,17,level.metal,MAT.deck,true,true,0,"bridgeKeel",0,true);
  for(const side of [-1,1]){
    const runs=side>0?[[-21,-5],[5,21]]:[[-21,21]];
    for(const [a,b] of runs){
      add((a+b)/2,y+.7,z+side*8.15,b-a,1.4,.42,level.metal,MAT.steel,true);
      if(detailed) add((a+b)/2,y+1.42,z+side*8.15,b-a,.12,.31,accent,MAT.light);
    }
  }
  for(const {side,end} of span){
    if(end<42){
      add(side*21,y+.8,z,.52,1.6,16.3,level.metal,MAT.steel,true);
      continue;
    }
    const terraceWidth=Math.min(33,(end-21)*.48),start=end-terraceWidth,center=(start+end)/2;
    const terraceY=y+(side<0?-8:11)*(start-21)/47;
    districtSpan(add,{x:side*21,y,z},{x:side*start,y:terraceY,z},10.8,level.metal,level.wall,accent,detailed);
    add(side*center,terraceY-1.34,z,terraceWidth+.4,2.68,22,level.metal,MAT.deck,true,true,0,"bridgeKeel",0,true);
    for(const dir of [-1,1]){
      add(side*center,terraceY+.80,z+dir*10.6,terraceWidth,1.6,.47,level.metal,MAT.steel,true);
      add(side*center,terraceY+1.65,z+dir*10.6,terraceWidth,.14,.33,accent,MAT.light);
      add(side*center,terraceY-7,z+dir*6,7,12,4,0x687a80,MAT.steel);
    }
    add(side*end,terraceY+.80,z,.52,1.6,21,level.metal,MAT.steel,true);
  }
  const bay={x:0,z:z+25,w:44,d:32};
  districtSpan(add,{x:0,y,z:z+7},{x:0,y,z:z+11},10,level.metal,level.wall,accent,detailed,false);
  add(bay.x,y-1.6,bay.z,bay.w,3.2,bay.d,level.metal,MAT.deck,true,true,0,"",0,true);
  if(detailed) for(const side of [-1,1]){
    add(side*18,y+.068,bay.z,.44,.10,24,accent,MAT.light);
    add(0,y+.069,bay.z+side*11,35,.10,.41,accent,MAT.light);
  }
  const x=cx*SIZE,worldZ=cz*SIZE+bay.z,altitude=level.y+y;
  docks.push({...bay,x,y:altitude,z:worldZ,deckTower:true,canyon:"surface",band:TOP,yaw:0});
  places.push({id:cx+":"+cz+":ridge-canyon",x,z:worldZ,y:altitude,title:"Мост над каньоном Гребня",type:28,
    level:TOP,w:bay.w,d:bay.d,cx:x,cz:worldZ});
}

function atriumCell(seed: string,cx: number,cz: number,band: number,index: number): Atrium | null{
  if(index===0 || band<=2) return null;
  const gx=Math.floor(cx/4),gz=Math.floor(cz/4);
  const r=randomFor(seed,gx,gz,"atrium-"+band+"/"+index);
  const x=gx*4+Math.floor(r()*3),z=gz*4+Math.floor(r()*3);
  if(cx<x || cx>=x+2 || cz<z || cz>=z+2) return null;
  const sx=cx===x?-1:1,sz=cz===z?-1:1;
  return {kind:"atrium",x:-sx*SIZE/2,z:-sz*SIZE/2,angle:sx>0?(sz>0?0:Math.PI/2):(sz>0?-Math.PI/2:Math.PI)};
}

function deckAltitude(band: number,index: number){
  return 430+Math.round(deckSpacing(band)*index/16)*16;
}

function intermediateDecks(seed: string,cx: number,cz: number,band: number){
  if(band===TOP) return [];
  const count=Math.ceil((LEVELS[band+1].y-LEVELS[band].y)/1380);
  const shaft=shaftIn(seed,cx,cz);
  return Array.from({length:count},(_,index)=>({y:deckAltitude(band,index),depth:index===0?32:48,index,
    atrium:shaft?null:atriumCell(seed,cx,cz,band,index)}));
}

function deckSpacing(band: number){
  const gap=LEVELS[band+1].y-LEVELS[band].y;
  return (gap-430)/Math.ceil(gap/1380);
}

function canyonSection(band: number,index: number){
  const y=LEVELS[band].y+deckAltitude(band,index);
  const next=LEVELS[band+1].y;
  const intermediate=index+1<Math.ceil((next-LEVELS[band].y)/1380);
  const ceilingDepth=intermediate?48:band+1===TOP?SURFACE_DEPTH:DISTRICT_DEPTH;
  const ceilingDeck=intermediate?LEVELS[band].y+deckAltitude(band,index+1):next+SURFACE_DECK;
  const top=ceilingDeck-ceilingDepth;
  return {band,index,y,top,span:top-y,ceilingDepth};
}

function canyonAt(y: number){
  const band=levelAt(y);
  if(band===TOP || y<LEVELS[band].y+deckAltitude(band,0)) return null;
  const index=Math.min(Math.ceil((LEVELS[band+1].y-LEVELS[band].y)/1380)-1,
    Math.floor((y-LEVELS[band].y-430+8)/deckSpacing(band)));
  return canyonSection(band,index);
}

function canyonTheme(y: number){
  const section=canyonAt(y);
  return section && THEMED_LEVELS.find(theme=>theme.band===section.band && theme.index===section.index);
}

function canyonJunction(seed: string,edge: number,cz: number,band: number,index: number){
  const r=randomFor(seed,edge,cz,"canyon-junction/"+band+"/"+index);
  return r()<.37?lerp(-17,17,r()):null;
}

function canyonVolumes(add: AddBox,access: ClearanceBounds[],base: number,bottom: number,top: number,staggerWalls=false): AddBox{
  const passages=access.filter(box=>box[2]<top && box[3]>bottom)
    .map<ClearanceBounds>(([l,r,b,t,n,f])=>[l,r,b-base,t-base,n,f]);
  const cutOffsets=new Map<string, number>();
  return (x,y,z,w,h,d,color,mat,solid,walkable,angle,shape,roll,deck,footprint,storey,bridgeFloor)=>{
    if(footprint?.kind==="wall" || footprint?.kind==="hole" || footprint?.kind==="atrium"){
      add(x,y,z,w,h,d,color,mat,solid,walkable,angle,shape,roll,deck,footprint,storey,bridgeFloor);
      return;
    }
    const full: ClearanceBounds=[x-w/2,x+w/2,y-h/2,y+h/2,z-d/2,z+d/2];
    let insets: Map<string, number> | undefined;
    const inset=(face: number,at: number,step: number,altitude=0)=>{
      const key=face+":"+at+":"+altitude;
      const offsets=insets??=new Map();
      const current=offsets.get(key);
      if(current!==undefined) return current;
      const next=(cutOffsets.get(key)??0)+step;
      cutOffsets.set(key,next);
      offsets.set(key,next);
      return next;
    };
    let segments=[full];
    for(let [x0,x1,y0,y1,z0,z1] of passages){
      if(x1<=full[0] || x0>=full[1] || y1<=full[2] || y0>=full[3] || z1<=full[4] || z0>=full[5]) continue;
      if(solid && staggerWalls){
        // Offset overlapping wall faces before splitting the box, so the pieces still meet.
        if(x0>full[0]) x0-=inset(0,x0,.03,y0);
        if(x1<full[1]) x1+=inset(1,x1,.03,y0);
        if(z0>full[4]) z0-=inset(4,z0,.03,y0);
        if(z1<full[5]) z1+=inset(5,z1,.03,y0);
      }
      segments=segments.flatMap(box=>{
        const [l,r,b,t,n,f]=box;
        const a=Math.max(x0,l),e=Math.min(x1,r),low=Math.max(y0,b),high=Math.min(y1,t),near=Math.max(z0,n),far=Math.min(z1,f);
        if(e<=a || high<=low || far<=near) return [box];
        const pieces: ClearanceBounds[]=[[l,a,b,t,n,f],[e,r,b,t,n,f],[a,e,b,low,n,f],[a,e,high,t,n,f],
          [a,e,low,high,n,near],[a,e,low,high,far,f]];
        return pieces.filter(([l,r,b,t,n,f])=>r-l>.01 && t-b>.01 && f-n>.01);
      });
    }
    if(segments.length===1 && segments[0]===full){
      add(x,y,z,w,h,d,color,mat,solid,walkable,angle,shape,roll,deck,footprint,storey,bridgeFloor);
      return;
    }
    for(const [l,r,b,t,n,f] of segments){
      // Overlapping banks must not share a visible cap at a passage cut.
      const low=solid && b!==full[2]?b+inset(2,b,.38):b;
      const high=solid && t!==full[3]?t-inset(3,t,.38):t;
      if(high-low<=.01) continue;
      add((l+r)/2,(low+high)/2,(n+f)/2,r-l,high-low,f-n,color,mat,solid,walkable && t===full[3],0,"",0,deck,null,storey);
    }
  };
}

function buildStreetWall(add: AddBox,entry: HorizontalPoint,corner: HorizontalPoint,bottom: number,height: number,width: number,level: Level){
  const vertical=entry.x===corner.x;
  const across=vertical?corner.x:corner.z,along=vertical?corner.z:corner.x;
  const forward=Math.sign(along-(vertical?entry.z:entry.x));
  const reach=width+74;
  const left=Math.max(-218,across-reach),right=Math.min(218,across+reach);
  const face=along+forward*(width+2),back=Math.max(-218,Math.min(218,face+forward*112));
  const u=(left+right)/2,v=(face+back)/2,w=right-left,d=Math.abs(face-back);
  add(vertical?u:v,bottom+height/2,vertical?v:u,vertical?w:d,height,vertical?d:w,level.wall,MAT.tower,
    true,false,0,"",0,false,null,8.4);
}

function buildCanyonCanopy(add: AddBox,seed: string,cx: number,cz: number,band: number,ceiling: number,detailed: boolean,shaft: Shaft | null){
  const level=LEVELS[band],r=randomFor(seed,cx,cz,"canyon-canopy/"+band);
  const technical=band<=2;
  const sides=band===5?[r()<.5?-1:1]:[-1,1];
  for(const s of sides){
    const face=Math.max(shaft?SHAFT_WALL_RADIUS+2:0,lerp(64,92,r())),z=lerp(-32,33,r());
    const depth=lerp(298,351,r()),drop=lerp(97,151,r());
    const color=technical?level.metal:towerStyles[band].wall[s<0?0:2];
    add(s*(216+face)/2,ceiling-15,z,216-face,30.2,depth,color,MAT.steel,true);
    add(s*(210+face+13)/2,ceiling-drop/2-9,z+8,197-face,drop-16,depth*.81,color,
      technical?MAT.panel:MAT.glasswall,true,false,0,technical?"blade":"oct",technical?Math.PI:0);
    add(s*(face+13),ceiling-43,z+8,.51,1.58,depth*.73,level.light,MAT.light);
    if(detailed){
      for(const pos of [-.26,.24]){
        add(s*(face+38),ceiling-drop*.71,z+depth*pos,43,drop*.50,31,level.wall,MAT.steel,true,false,0,"blade",Math.PI);
      }
    }
  }
}

function buildCanyonDeck(add: AddBox,y: number,depth: number,tint: number,level: Level,detailed: boolean,services: boolean){
  const sideWidth=SIZE/2-58;
  for(const s of [-1,1]){
    const edge=s*58;
    for(let i=1;i<streetRows.length;i++){
      const back=streetRows[i-1],front=streetRows[i];
      addStreetDeck(add,s*(SIZE/2-sideWidth/2),(back+front)/2,sideWidth,front-back,y,depth,tint,(i+s)%2===0);
    }
    for(const z of [-108,108]) deckHaunch(add,s*134,y-streetTileHeight(depth)*.54,z,104,150,depth,tint);
    if(!services) continue;
    for(const [from,to] of [[-SIZE/2,-166],[166,SIZE/2]]){
      add(edge,y+1.06,(from+to)/2,.41,2.12,to-from,level.metal,MAT.steel,true);
      if(detailed) add(edge,y+2.16,(from+to)/2,.37,.11,to-from,level.light,MAT.light);
    }
  }
  if(services){
    // Keep the services hall and its two ramps on a real bridge between the two banks.
    add(0,y-depth/2,48,116,depth,138,tint,MAT.concrete,true,true,0,"bridgeKeel",0,true);
    for(const z of [-20.6,116.6]){
      add(0,y+1.06,z,37,2.12,.41,level.metal,MAT.steel,true);
      if(detailed) add(0,y+2.16,z,37,.11,.37,level.light,MAT.light);
    }
  }
}

type CanyonBank={side: number;inner: number;outer: number;z: number;d: number;bottom: number;top: number;boxes: WorldBox[]};

function findTunnelSites(roads: ReturnType<typeof sectorRoad>,banks: CanyonBank[],sectionY: number,
    passages: ClearanceBounds[],solids: WorldBox[]): TunnelSite[]{
  const sites: TunnelSite[]=[];
  const half=tunnel.width/2+12;
  for(const route of [roads.primary,roads.branch]) for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],vertical=a.x===b.x;
    const center=vertical?a.x:a.z;
    const start=Math.min(vertical?a.z:a.x,vertical?b.z:b.x),end=Math.max(vertical?a.z:a.x,vertical?b.z:b.x);
    const junction=vertical?roads.center.z:roads.center.x;
    // Keep both tunnel mouths clear of the curves at a junction.
    const spans=roads.primary.length===3 || roads.branch.length?
      [[start,Math.min(end,junction-90)],[Math.max(start,junction+90),end]]:[[start,end]];
    const edges=banks.map(({side,inner,outer,z,d})=>{
      const west=Math.min(side*inner,side*outer),east=Math.max(side*inner,side*outer);
      return vertical?{left:west,right:east,from:z-d/2,to:z+d/2}:{left:z-d/2,right:z+d/2,from:west,to:east};
    });
    for(const l of edges) for(const r of edges){
      if(l.left>center-half || (l.left+l.right)/2>=center || r.right<center+half || (r.left+r.right)/2<=center) continue;
      for(const [spanFrom,spanTo] of spans){
        const from=Math.max(spanFrom,l.from,r.from,-212)+2,to=Math.min(spanTo,l.to,r.to,212)-2;
        if(to-from<=69) continue;
        const x0=vertical?center-half:from-5,x1=vertical?center+half:to+5;
        const z0=vertical?from-5:center-half,z1=vertical?to+5:center+half;
        if(passages.some(([l,r,b,t,n,f])=>l<x1 && r>x0 && n<z1 && f>z0 && b<sectionY+240 && t>sectionY+76)) continue;
        const hits=solids.some(box=>{
          const across=vertical?box.x:box.z,along=vertical?box.z:box.x;
          const width=vertical?box.w:box.d,depth=vertical?box.d:box.w;
          return Math.abs(across-center)<width/2+30 && along+depth/2>from-3 && along-depth/2<to+3 &&
            SKYLANE_HEIGHTS.some(height=>Math.abs(box.y-sectionY-height)<box.h/2+4);
        });
        if(hits) continue;
        sites.push({vertical,center,from,to,left:l.left+6,right:r.right-6});
      }
    }
  }
  sites.sort((a,b)=>(b.to-b.from)-(a.to-a.from));
  // Each separated wing can carry a tunnel, including along the through road at a junction.
  const selected: TunnelSite[]=[];
  for(const site of sites){
    if(selected.every(other=>site.vertical!==other.vertical || site.to+20<=other.from || site.from>=other.to+20)){
      selected.push(site);
    }
  }
  return selected;
}

function buildAirCanyon(add: AddBox,fitTunnel: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,section: ReturnType<typeof canyonSection>,lowerAtrium: Atrium | null,upperAtrium: Atrium | null | undefined,shaft: Shaft | null,detailed: boolean,docks: ThemeDock[],places: Place[],streets: DistrictStreet[],passages: ClearanceBounds[],solids: WorldBox[]){
  const {band,index,span}=section;
  const level=LEVELS[band],y=section.y-level.y;
  const r=randomFor(seed,cx,cz,"air-canyon/"+band+"/"+index);
  const technical=band<=2;
  const style=towerStyles[band];
  const accent=level.light;
  const shell=technical?MAT.panel:MAT.tower;
  const seam=lerp(-38,38,r());
  const depth=1-band/TOP;
  const exterior=randomFor(seed,cx,cz,"canyon-exteriors/"+band+"/"+index);
  const theme=canyonTheme(section.y);
  const roads=sectorRoad(seed,cx,cz,namedStreetZ(theme?.id));
  const banks: CanyonBank[]=[];
  for(const s of [-1,1]){
    const junction=canyonJunction(seed,cx+Number(s>0),cz,band,index);
    const opening=junction??(seam+s*13);
    const openingWidth=junction===null?lerp(18,6,depth):lerp(38,28,depth);
    for(const end of [-1,1]){
      if(band===5 && end<0 && !shaft) continue;
      const start=end<0?-217:opening+openingWidth;
      const finish=end<0?opening-openingWidth:217;
      const d=finish-start;
      const z=(start+finish)/2;
      const meets=(foot: Atrium | null | undefined)=>!foot || atriumWallDistance(s*193-foot.x,end*201-foot.z)>8;
      const foot=meets(lowerAtrium),roof=meets(upperAtrium);
      if(!foot && !roof) continue;
      const height=r(),bankFace=lerp(54,82,r())-depth*7,back=lerp(201,215,r())+depth*4;
      const byShaft=shaft && start<shaft.z+SHAFT_WALL_RADIUS && finish>shaft.z-SHAFT_WALL_RADIUS;
      // Leave space for the circular liner and the projecting facade equipment.
      const face=byShaft?Math.max(SHAFT_WALL_RADIUS+18,bankFace):bankFace;
      const inset=lerp(4,17,r());
      const faceColor=technical?level.wall:style.wall[(end+2+s+index)%style.wall.length];
      const frame=technical?level.metal:style.wall[(end+4+s+index)%style.wall.length];
      const wall=(inner: number,outer: number,from: number,to: number,center: number,length: number,color: number,mat: number,shape="")=>{
        add(s*(inner+outer)/2,y+span*(from+to)/2,center,outer-inner,span*(to-from),length,color,mat,true,
          false,0,shape,0,false,null,mat===MAT.tower?7.4:0);
      };
      // The service cores touch the deck. The wider blocks leave the lower access ways clear.
      if(foot) wall(176,216,-.001,.43,end*204,25,frame,MAT.steel);
      const lower=foot?.18:.36;
      const shoulder=lower+lerp(.074,.10,height);
      const inner=face+inset;
      wall(inner,back,shoulder-.008,.61,z,d,faceColor,shell,technical?"industrialShell":"civicShell");
      if(height>.42){
        // The two bearing blocks leave a recessed service bay between them.
        for(const side of [-1,1]){
          const root=inner+(side===end?14:7);
          const base=lower+(side===end?0:.024);
          const at=z+side*d*.245;
          wall(root,back-3,base,shoulder,at,d*(side===end?.42:.37),frame,MAT.steel,"canyonButtress");
          if(detailed){
            const lampY=y+span*lerp(base,shoulder,.77);
            add(s*(root-.36),lampY,at,.7,.74,d*.20,accent,MAT.light);
          }
        }
      }else{
        wall(inner+3,back-2,lower,shoulder,z+end*d*.04,d*.83,frame,shell,"canyonUndercroft");
      }
      const first=solids.length,base=foot?.36:.375;
      const belt=base+.057;
      wall(face+2,back+1,base,belt,z+end*4,d-16,frame,shell,"canyonUndercroft");
      wall(face,back+2,belt-.008,.78,z+end*4,d-14,frame,shell,height>.55?"facadePier":"towerShoulder");
      banks.push({side:s,inner:face,outer:back+2,z:z+end*4,d:d-14,bottom:y+span*base,top:y+span*.78,boxes:solids.slice(first)});
      wall(face+17,back+2,.75,roof?1.002:.91,z-end*8,d-21,faceColor,technical?MAT.steel:MAT.glasswall,height>.55?"spireCrown":"civicShell");
      if(roof){
        wall(face-9,216,.941,1.001,z,d+2,frame,MAT.steel);
        add(s*(face-9.2),y+span*.952,z,.47,1.9,d*.85,accent,MAT.light);
      }
      const apron=technical?.47:.58;
      const nose=Math.max(52,face-14);
      const apronZ=z+end*d*.09;
      const apronColor=technical?[0x766658,0x596f72,0x6a6774][band]:style.wall[(index+end+6)%style.wall.length];
      wall(nose,face+42,apron-.026,apron+.018,apronZ,d*.70,apronColor,MAT.steel,"oct");
      wall(nose+3,face+29,apron+.018,apron+.035,apronZ,d*.61,apronColor,technical?MAT.panel:MAT.glasswall);
      add(s*(nose-.26),y+span*(apron-.016),apronZ,.54,1.34,d*.54,accent,MAT.light);
      if(detailed){
        const facade=randomFor(seed,cx,cz,"canyon-facade/"+band+"/"+index+"/"+s+"/"+end);
        dressCanyonFacade(add,band,s,face,y,span,z,d,facade);
        const x=s*(face-.24);
        add(x,y+span*.375,z,.52,1.52,d*.83,accent,MAT.light);
        add(x,y+span*.746,z,.53,1.16,d*.61,accent,MAT.light);
        for(const offset of [-.32,.30]){
          add(x+s*.18,y+span*.56,z+offset*d,1.9,span*.33,3.8,level.metal,MAT.steel);
          if(technical) add(x-s*.9,y+span*.49,z+offset*d,.51,span*.13,1.7,accent,MAT.light);
        }
        for(const offset of [-.19,.20]){
          const endZ=apronZ+offset*d;
          add(s*(nose+11),y+span*(apron-.044),endZ,24,span*.047,11,apronColor,MAT.steel,false,false,0,"blade",Math.PI);
        }
      }
    }
    if(band<5 && junction===null && !lowerAtrium && !upperAtrium){
      // A recessed loading alley reaches a bulkhead where the adjacent sector offers no crossing.
      const shutter=s*(195+(hash(seed+"/"+cx+"/"+cz+"/"+band+"/"+index+"/"+s)%80)*.1);
      const width=openingWidth*2+4;
      add(shutter,y+span*.555,opening,18,span*.37,width,level.metal,MAT.panel,true);
      if(detailed){
        const face=shutter-s*9.2;
        add(face,y+span*.54,opening,.5,span*.21,width*.84,0x35454b,MAT.panel,false,false,0,"propRibs");
        add(face-s*.3,y+span*.646,opening,.35,1.4,width*.79,accent,MAT.light);
        add(face-s*.35,y+span*.664,opening,.29,3.8,Math.min(width*.7,15),0xffffff,MAT.sign+5);
      }
    }
    if(band<5 && junction!==null && !lowerAtrium && !upperAtrium && (!shaft || junction-51>shaft.z+SHAFT_WALL_RADIUS)){
      add(s*141,y+span*.788,junction,146,34,102,level.metal,technical?MAT.steel:MAT.glasswall,true,false,0,"oct");
      add(s*67.7,y+span*.788-14,junction,.48,1.23,74,accent,MAT.light);
    }
  }
  if(lowerAtrium || upperAtrium) return;

  const tunnelSites=!shaft && (theme?.id==="water" || exterior()<lerp(.18,.79,depth))?
    findTunnelSites(roads,banks,section.y,passages,solids):[];

  const crossing=(z: number,at: number,d: number,thickness: number,color: number,material: number,width=201,lightHeight=.76)=>{
    const bottom=y+span*at-thickness;
    add(0,bottom+thickness/2,z,width,thickness,d,color,material,true,true,0,"bridgeKeel",0,true);
    if(detailed){
      for(const side of [-1,1]){
        add(0,bottom+thickness*lightHeight,z+side*d*.5,width-7,.73,.28,accent,MAT.light);
        for(const x of [-.37,-.19,0,.19,.37]){
          add(width*x,bottom+thickness*.63,z+side*d*.466,2.3,thickness*.64,d*.068,level.wall,MAT.steel);
        }
      }
    }
  };
  const top=y+span*.70,landing=top+.021,absoluteTop=level.y+top;
  const bridgeWidth=201,bridgeDepth=31,bridgeThickness=18;
  const open=(z: number,front: number,back: number,minX: number,maxX: number)=>!passages.some(([l,r,b,t,n,f])=>
    absoluteTop+6>b && absoluteTop<t && l<maxX && r>minX && n<z+back && f>z-front) &&
    !solids.some(box=>box.y-box.h/2<absoluteTop+2.2 && box.y+box.h/2>absoluteTop+.08 &&
      box.x-box.w/2<maxX && box.x+box.w/2>minX && box.z-box.d/2<z+back && box.z+box.d/2>z-front);
  const bridgeClear=(z: number)=>!passages.some(([l,r,b,t,n,f])=>
    l<bridgeWidth/2 && r>-bridgeWidth/2 && b<absoluteTop && t>absoluteTop-bridgeThickness &&
    n<z+bridgeDepth/2 && f>z-bridgeDepth/2);
  const reachesBothBanks=(z: number)=>[-1,1].every(side=>banks.some(bank=>
    bank.side===side && Math.abs(z-bank.z)<bank.d/2-5));
  const preferred=seam+80;
  const sites=[preferred,preferred+21,preferred-21,139,49,22,157];
  const stop=!shaft && (cx+cz+index)%3===0?sites.find(test=>
    reachesBothBanks(test) && bridgeClear(test) && open(test,8,8,-47,43) && open(test,0,50,-29,29)):undefined;
  const z=stop??[...sites,-110].find(test=>
    reachesBothBanks(test) && bridgeClear(test) && (!shaft || test-16>shaft.z+SHAFT_WALL_RADIUS))??preferred;
  const hasDock=stop!==undefined;
  if(tunnelSites.length){
    const edge=bridgeDepth/2+1;
    const tunnelAccess: ClearanceBounds[]=[
      [-bridgeWidth/2-2,bridgeWidth/2+2,absoluteTop-7,absoluteTop+7,z-edge,z+edge],
    ];
    if(hasDock){
      tunnelAccess.push([-110,-36,absoluteTop-7,absoluteTop+22,z-16,z+45],
        [-32,32,absoluteTop-.12,absoluteTop+160,z-edge,SIZE/2]);
    }
    const base=y-streetTileHeight(index===0?32:48)*(1-streetDepth)-.25;
    const {ceilingDepth}=section;
    const roof=section.top+ceilingDepth-streetTileHeight(ceilingDepth)*streetDepth+.25;
    const volume=canyonVolumes(add,tunnelAccess,level.y,level.y+base,roof);
    for(const site of tunnelSites){
      buildSkylaneTunnel(volume,fitTunnel,band,y,base,top-7,roof-level.y,site,theme?.color??accent,detailed);
    }
  }
  crossing(shaft?187:seam-86,.25,17,10,level.metal,MAT.steel,229);
  const drawBridge=()=>crossing(z,.70,bridgeDepth,bridgeThickness,level.metal,technical?MAT.panel:MAT.glasswall,bridgeWidth,.35);
  const crossingId=cx+":"+cz+":"+band+":air-canyon:"+index;
  const bridgeId=crossingId+":bridge",hallId=crossingId+":hall";
  const galleryY=top-6;
  const towers=banks.filter(bank=>Math.abs(z-bank.z)<bank.d/2-5);
  const west=towers.find(bank=>bank.side<0),east=towers.find(bank=>bank.side>0);
  const hatch=west && east && bridgeClear(z)?[-20,20,0,-38,38].find(x=>open(z,4,8,x-4,x+4)):undefined;
  const towerId=(side: number)=>crossingId+(side>0?":east":":west");
  const hallLink=hasDock && west && east && hatch!==undefined?
    {x:Math.max(-west.inner+5,-62),y:galleryY,z:z+bridgeDepth*.94/2-1,floor:0}:null;
  if(hatch===undefined || !west || !east){
    drawBridge();
  }else{
    const westEnd=-west.inner,eastEnd=east.inner;
    const bridge={w:eastEnd-westEnd,d:bridgeDepth*.94};
    const doors=[{x:hatch,y:top,z:z+3.1,floor:0},...[-1,1].map(side=>({
      x:side<0?westEnd:eastEnd,y:galleryY,z,floor:0,heading:side*Math.PI/2,link:towerId(side),
    }))];
    if(hallLink) doors.push({...hallLink,heading:0,link:hallId});
    const pad={x:0,y:top,z,w:30,d:18};
    attach({id:bridgeId,title:"Галерея внутри моста",
      x:hatch,y:top,z:z+3.1,centerX:(westEnd+eastEnd)/2,centerZ:z,heading:0,baseY:absoluteTop-6,doors,
      floors:1,floorHeight:6,...bridge,section:[{until:0,...bridge}],
      type:28,use:"skybridge",pad,walkIn:true},()=>{
      drawBridge();
      add(hatch,top+2.65,z+.55,6.6,.38,4.2,level.metal,MAT.steel);
      add(hatch,top+1.23,z-1.42,6.5,2.46,.38,0x596c78,MAT.panel,true);
      for(const side of [-1,1]){
        add(hatch+side*2.9,top+1.22,z+.8,.46,2.44,4.6,0x596c78,MAT.panel,true);
        add(hatch+side*2.89,top+2.08,z+3.46,.12,.43,.075,0xffc48b,MAT.light);
      }
      add(hatch,top+1.51,z+2.93,6.6,3.02,1.08,0xaec0cd,MAT.panel,false,false,0,"canyonBridgeEntrance");
      if(detailed) add(hatch,top+2.58,z+3.49,2.50,.39,.09,0xffffff,MAT.sign+12);
    });
  }
  for(const s of [-1,1]){
    const runs=s>0 && hasDock?[[-98,-5],[5,98]]:[[-98,98]];
    for(const [a,b] of runs){
      add((a+b)/2,top+.91,z+s*14.9,b-a,1.82,.38,level.metal,MAT.steel,true);
      if(detailed) add((a+b)/2,top+1.85,z+s*14.9,b-a,.13,.30,accent,MAT.light);
    }
  }
  if(hatch!==undefined && west && east){
    for(const tower of [west,east]){
      const {side,inner,outer,bottom,top:towerTop}=tower,heading=-side*Math.PI/2;
      const dimensions={w:tower.d,d:outer-inner};
      const floorHeight=storeyHeight,entryFloor=Math.floor((galleryY-bottom)/floorHeight);
      const base=galleryY-entryFloor*floorHeight;
      const floors=Math.floor((towerTop-base)/floorHeight);
      const id=towerId(side),x=side*inner;
      for(const box of tower.boxes) box.owner=buildingKey(id);
      attach({id,title:side>0?"Восточный небоскрёб каньона":"Западный небоскрёб каньона",
        use:"canyon-bank",x,y:galleryY,z,centerX:side*(inner+outer)/2,centerZ:tower.z,heading,entryFloor,
        floors,floorHeight,...dimensions,section:[{until:floors-1,...dimensions}],
        type:28,connector:true,walkIn:true,doors:[{x,y:galleryY,z,floor:entryFloor,heading,link:bridgeId}],
        pad:{x,y:galleryY,z,w:7,d:9}},()=>{});
    }
  }
  if(!hasDock) return;
  const bay={x:0,z:z+32,w:56,d:35};
  add(bay.x,landing-2.2,bay.z,bay.w,4.4,bay.d,level.metal,MAT.deck,true,true,0,"",0,true);
  for(const s of [-1,1]){
    add(s*19.5,landing+.055,bay.z,.55,.09,27,accent,MAT.light);
    add(0,landing+.055,bay.z+s*13.4,38,.09,.55,accent,MAT.light);
  }
  const a={x:0,y:landing,z:bay.z},b={x:0,y:landing,z};
  districtSpan(add,a,b,9.3,level.metal,level.wall,accent,detailed,false);
  const hall={w:28,d:60};
  const lobbyFloor=Number(hallLink!==null),hallFloors=2+lobbyFloor;
  const lowerOffset=hallLink?hallLink.z-z+hall.w/2-1:0;
  const hallSections=[...(hallLink?[{until:0,...hall,x:-lowerOffset}]:[]),{until:hallFloors-1,...hall}];
  attach({id:hallId,title:"Пересадочный зал",program:"canyon",use:"skybridge-terminal",
    x:-45,y:top,z,centerX:-77,centerZ:z,heading:Math.PI/2,floors:hallFloors,entryFloor:lobbyFloor,
    floorHeight:8.4,floorHeights:hallLink?[-6,0,8.4]:undefined,...hall,section:hallSections,
    doors:hallLink?[{x:-45,y:top,z,floor:lobbyFloor},{...hallLink,heading:Math.PI,link:bridgeId}]:undefined,
    type:28,pad:{...bay,y:landing},walkIn:true},()=>{
    if(hallLink) add(-77,galleryY+3,z+lowerOffset,hall.d,6,hall.w,0x8297a4,MAT.panel,true,false,0,"canyonHallUnderpass");
    add(-77,top+9.4,z,hall.d,18.8,hall.w,level.wall,technical?MAT.panel:MAT.glasswall,true);
    add(-74,top+19.2,z,64,3.8,30,level.metal,MAT.steel);
    add(-46.8,top+2.55,z,.45,5.1,10.6,0x40525c,MAT.steel);
    add(-44.1,top+5.25,z,5.8,.58,13,level.metal,MAT.steel);
    add(-41.1,top+5.29,z,.4,.32,10.2,accent,MAT.light);
    if(detailed) add(-46.7,top+7.8,z,.31,1.56,8.2,0xffffff,MAT.sign+12);
  });
  const wx=cx*SIZE,wz=cz*SIZE,elevation=level.y+landing;
  docks.push({...bay,x:wx,y:elevation,z:wz+bay.z,deckTower:true,canyon:index,band,yaw:0});
  places.push({id:cx+":"+cz+":"+band+":air-canyon:"+index,x:wx,z:wz+bay.z,y:elevation,
    title:"Причал над каньоном",type:28,level:band,w:bay.w,d:bay.d,cx:wx,cz:wz+bay.z});
  // Keep pedestrian traffic behind the entrance pavilion and inside the bridge rails.
  const walkZ=hatch===undefined?z:z-6.5;
  streets.push({a:{x:-42,z:walkZ,y:top},b:{x:42,z:walkZ,y:top},program:"canyon",band});
}

const towerRoofDoorInset=6.2;

function buildTowerLanding(add: AddBox,pad: LandingPad,face: number,sx: number,trim: number,accent: number,rooftop=false){
  add(pad.x,pad.y-1.24,pad.z,pad.w,2.48,pad.d,trim,MAT.deck,true,true,0,"",0,true);
  add(pad.x+sx*10,pad.y-4,pad.z,24,4.7,18,trim,MAT.steel,false,false,0,"flare");
  if(rooftop){
    const x=face+sx*3.1,start=pad.x+sx*(pad.w/2-.4),end=face+sx*7.5;
    add((start+end)/2,pad.y-.18,pad.z,Math.abs(end-start),.36,9.2,trim,MAT.deck,true,true,0,"",0,true);
    add(x,pad.y+5.25,pad.z,9,.78,9.4,trim,MAT.panel,true);
    for(const side of [-1,1]) add(x,pad.y+2.51,pad.z+side*4.25,8.8,5.02,.7,trim,MAT.panel,true);
    add(face+sx*7.33,pad.y+2.51,pad.z,.42,5.02,9.2,trim,MAT.panel,true);
    add(face+sx*(towerRoofDoorInset+.72),pad.y+2.04,pad.z,4.90,4.08,.40,0x99a6a7,MAT.steel,
      false,false,-sx*Math.PI/2,"bulkheadDoor");
    add(face+sx*(towerRoofDoorInset+.48),pad.y+1.50,pad.z+3.15,.18,.47,.44,accent,MAT.light);
    add(face-sx*1.49,pad.y+5.25,pad.z,.10,.72,1.44,0xffffff,MAT.sign+12);
  }else{
    add(face-sx*.35,pad.y+2.15,pad.z,.64,4.3,4.9,0x638791,MAT.steel);
    add(face-sx*.71,pad.y+4.15,pad.z,.23,.39,6.1,accent,MAT.light);
  }
  for(const side of [-1,1]){
    add(pad.x,pad.y+.064,pad.z+side*11,42,.129,.45,accent,MAT.light);
    add(pad.x-sx*13,pad.y+.071,pad.z+side*7,8,.142,.42,accent,MAT.light);
  }
}

function buildHangingTower(add: AddBox,band: number,x: number,z: number,w: number,d: number,height: number,anchor: number,type: number,pad: LandingPad,face: number,sx: number,detailed: boolean){
  const level=LEVELS[band],style=towerStyles[band];
  const tint=style.wall[type],accent=style.trim;
  const collar=Math.min(14,height*.12),tip=type===1?.54:.69;
  const body=(from: number,to: number,width: number,depth: number,shape: string,color: number,material=MAT.tower,offset=0)=>{
    add(x,anchor-(from+to)/2,z+offset,w*width,to-from,d*depth,color,material,true,
      false,0,shape,Math.PI,false,null,style.warm?-storeyHeight:storeyHeight);
  };
  body(-.18,collar,1.08,1.02,type===1?"oct":"rotunda",level.metal,MAT.steel);
  add(x,anchor-collar-.10,z,w*1.085,1.49,d*1.026,accent,MAT.light,false,false,0,type===1?"octRim":"rotundaRim");
  if(type===0){
    body(collar,height*.42,1.02,.92,"spireCrown",tint);
    body(height*.42,height*.79,.58,.67,"oct",style.wall[1]);
  }else if(type===1){
    body(collar,height*.28,1,.94,"industrialShell",tint);
    body(height*.28,height*.78,.54,.42,"oct",style.wall[2]);
    for(const side of [-1,1]){
      body(height*.21,height*(side<0?.69:.60),.77,.31,"blade",tint,MAT.glasswall,side*d*.34);
      body(height*.21,height*.235,.79,.33,"oct",level.metal,MAT.steel,side*d*.34);
    }
  }else{
    body(collar,height*.69,.93,.92,"civicShell",style.wall[2],MAT.glasswall);
    body(height*.62,height*.81,.60,.59,"vault",tint);
  }
  body(height*.75,height,tip,.71,type===1?"oct":"rotunda",tint,MAT.glasswall);
  if(detailed){
    const diameter=Math.min(13,d*.18,height*.15);
    addExhaust(add,x+sx*w*tip*.46,anchor-height*.87,z,diameter,diameter*.23,sx*Math.PI/2);
    for(const side of [-1,1]){
      const v=z+side*d*.34;
      add(x,anchor-height*.27,v,w*.115,height*.52,Math.min(11,d*.16),level.metal,MAT.steel,false,false,0,"blade",side*.24);
      add(x,anchor-height*.11,v,w*.54,1.23,.65,accent,MAT.light);
    }
    const cuff=anchor-height*.745;
    add(x,cuff,z,w*tip*1.03,1.1,d*.71*1.03,level.metal,MAT.steel,false,false,0,"oct");
    add(x,cuff-.89,z,w*tip*1.035,.52,d*.71*1.035,accent,MAT.light,false,false,0,"oct");
    buildTowerLanding(add,pad,face,sx,level.metal,accent);
  }
}

function buildCeilingPlant(add: AddBox,seed: string,cx: number,cz: number,band: number,index: number,anchor: number,drop: number,shaft: Shaft | null,detailed: boolean){
  const level=LEVELS[band],r=randomFor(seed,cx,cz,"ceiling-plant/"+band+"/"+index);
  const below=THEMED_LEVELS.find(theme=>theme.band===band && theme.index===index-1);
  const kind=below?.id==="water"?1:below?.id==="power"?2:below?.id==="recycling"?0:(band+Math.floor(r()*3))%3;
  const accent=below?.color??level.light;
  const branch=r()<.5?-1:1;
  for(const s of [-1,1]){
    const x=s*lerp(119,145,r()),z=shaft?lerp(68,111,r()):lerp(-38,38,r());
    const length=shaft?lerp(154,203,r()):lerp(267,331,r());
    const width=lerp(60,98,r()),h=drop*(s===branch?lerp(.78,1,r()):lerp(.32,.54,r()));
    const axis=x-s*width*.24;
    add(x,anchor-6,z,width+34,12.4,length,level.metal,MAT.steel,true);
    add(axis,anchor-16.5,z,width*.56,13.4,length*.91,level.wall,MAT.panel,true);
    const center=z+(s===branch?1:-1)*length*lerp(.07,.24,r());
    if(kind===0){
      add(x,anchor-h*.24,center,width,h*.48,length*.43,level.wall,MAT.panel,true);
      add(x,anchor-h*.70,center,width*.97,h*.50,length*.42,0x55646a,MAT.steel,true,false,0,"blade",Math.PI);
      const chute=z-center;
      add(axis,anchor-h*.76,center+chute*.5,width*.25,16,Math.abs(chute)+14,level.metal,MAT.steel,true);
      add(axis,anchor-h*.64,z,width*.25,h*.28,width*.21,level.metal,MAT.panel,true);
    }else if(kind===1){
      for(const offset of [-1,1]){
        const pipe=x+offset*width*.24;
        const bottom=anchor-h*(offset===s?.83:.61);
        add(pipe,(anchor+bottom)/2,center,22,anchor-bottom,22,0x597c82,MAT.steel,true,false,0,"oct");
        add(pipe,bottom,z,24,24,Math.abs(z-center)*2+47,0x608388,MAT.steel,true);
        add(pipe,bottom,center,26,26,25,0x3f515d,MAT.panel,true,false,0,"oct");
        if(detailed) add(pipe,bottom+12.6,center,19,.35,18,accent,MAT.light);
      }
    }else{
      add(x,anchor-h*.25,center,width*.84,h*.5,length*.47,level.metal,MAT.panel,true);
      add(x,anchor-h*.64,center,width,h*.30,length*.50,0x4f6070,MAT.steel,true,false,0,"oct");
      for(const rib of [-.17,-.05,.10,.20]){
        add(x,anchor-h*.71,center+length*rib,width*.85,h*.24,8.5,0x465563,MAT.steel);
      }
    }
    if(detailed){
      const edge=axis-s*width*.25;
      add(edge,anchor-20,z,2.5,2.7,length*.86,0x77989a,MAT.steel);
      add(x-s*width*.504,anchor-h*.32,center,.42,2.2,14,accent,MAT.light);
    }
  }
  const cross=shaft?lerp(79,152,r()):lerp(-129,137,r());
  add(0,anchor-13,cross,269,8.2,12.5,0x586f77,MAT.steel,true);
  if(detailed) add(0,anchor-17.24,cross,194,.29,1.36,accent,MAT.light);
}

function buildDeckTowers(attach: AttachBuilding,seed: string,cx: number,cz: number,band: number,shaft: Shaft | null,core: HorizontalPoint | null,index: number,anchor: number,span: number,hanging: boolean,detailed: boolean,maxHeight=Infinity){
  const direction=hanging?-1:1;
  const r=randomFor(seed,cx,cz,"deck-towers/"+band+"/"+index+"/"+direction);
  const style=towerStyles[band],tint=style.wall,accent=style.trim;
  const spacing=randomFor(seed,cx,cz,"upper-deck-lots/"+band+"/"+index+"/"+direction);
  const lotSide=spacing()<.5?-1:1,lotRow=spacing()<.5?-1:1;
  const names=hanging?["Подвесный каскад","Подвесная башня с крыльями","Подвесный атриум"]:
    ["Каскадная башня","Башня с венцом","Башня с террасами"];
  for(const sx of [-1,1]) for(const sz of [-1,1]){
    if(core && Math.sign(core.x)===sx && Math.sign(core.z)===sz) continue;
    if(index===-1 && shaft && sz<0) continue;
    const primary=sx===lotSide && sz===lotRow;
    const secondary=shaft && sx===-lotSide && sz===-lotRow;
    if(band>=5 && !primary && !secondary) continue;
    const nearShaft=shaft && sz<0;
    const type=Math.floor(r()*names.length);
    const x=sx*(nearShaft?lerp(150,156,r()):lerp(97,151,r()));
    const z=sz*lerp(82,138,r());
    const w=nearShaft?lerp(43,54,r()):Math.min(lerp(88,148,r()),2*(211-Math.abs(x)));
    const d=Math.min(lerp(89,145,r()),2*(211-Math.abs(z)));
    const height=Math.min(span*lerp(.49,.70,r()),maxHeight);
    const shoulder=type===1?.83:.67;
    const tip=type===1?.54:.69;
    const id=cx+":"+cz+":"+band+":deck:"+index+":"+direction+":"+sx+":"+sz;
    const rooftop=!hanging && hash(id)%4===0;
    const middle=!hanging && !rooftop && hash(id)%3===0;
    const midFloor=Math.floor(height*.57/storeyHeight);
    const floorY=anchor+(hanging?-height+2.25:rooftop?height+.18:middle?midFloor*storeyHeight:.24);
    const midWidth=midFloor*storeyHeight<=height*(style.root+(type===0?.035:0))?1:shoulder;
    const edge=x-sx*w*(hanging || rooftop?tip:middle?midWidth:1)/2;
    const face=rooftop?x-sx*w*tip*TOWER_SHOULDER_ROOF_EDGE:edge;
    const pad={x:edge-sx*22,y:floorY,z,w:45,d:27};
    const floors=Math.max(1,Math.floor((height-4)/storeyHeight));
    const title=names[type]+" №"+(hash(seed+"/address/"+id)%900+100);
    attach({id,title,x:face+sx*(rooftop?towerRoofDoorInset:-2.7),y:floorY,z,centerX:x,centerZ:z,heading:-sx*Math.PI/2,
      floors,entryFloor:rooftop?floors-1:middle?midFloor:0,floorHeight:storeyHeight,
      w:d*.71,d:w*tip,type:-1,pad},add=>{
      if(hanging){
        buildHangingTower(add,band,x,z,w,d,height,anchor,type,pad,face,sx,detailed);
        return;
      }
      const caps=["spireCrown","civicShell","facadePier"];
      const shapeFor=(i: number)=>i===2 && !rooftop?caps[type]:i===0?"industrialShell":"towerShoulder";
      const section=(from: number,to: number,width: number,depth: number,shape: string,color: number)=>{
        add(x,anchor+direction*(from+to)/2,z,w*width,to-from,d*depth,color,MAT.tower,true,
          true,0,shape,0,false,null,style.warm?-storeyHeight:storeyHeight);
      };
      // The broad root meets the deck. The smaller volumes step toward the open space.
      const root=height*(style.root+(type===0?.035:0)),neck=height*(style.neck-(type===2?.035:0));
      section(-.6,root,1,1,shapeFor(0),tint[type]);
      if(!detailed){
        section(root,height,shoulder,.88,shapeFor(1),tint[(type+1)%4]);
        return;
      }
      section(root,neck,shoulder,.88,shapeFor(1),tint[(type+1)%4]);
      section(neck,height,tip,.71,shapeFor(2),tint[type]);
      const trim=LEVELS[band].metal;
      dressTower(add,band,x,z,sx,anchor+direction*root,neck-root,w*shoulder,d*.88,direction);
      for(const [at,width,depth] of [[root,1.025,1.018],[neck,shoulder+.018,.905]]){
        add(x,anchor+direction*at,z,w*width,2,d*depth,trim,MAT.steel,false,false,0,shapeFor(at===root?0:1));
        add(x,anchor+direction*(at-1.6),z,w*width,.54,d*depth,accent,MAT.light,false,false,0,shapeFor(at===root?0:1));
      }
      if(middle){
        add(face-sx*1.35,pad.y+3.16,z,3.8,.47,10.6,trim,MAT.steel);
        add(face-sx*3.35,pad.y+3.22,z,.23,.26,10.7,accent,MAT.light);
        add(face-sx*2.74,pad.y+4.18,z,.23,1.71,8.35,0xffffff,MAT.sign+12);
      }
      buildTowerLanding(add,pad,face,sx,trim,accent,rooftop);
      if(type===2){
        const crown=height*.67;
        add(x+sx*w*.35,anchor+crown,z,w*.34,height*.62,d*.33,tint[1],MAT.glasswall,false,false,0,"blade",sx*.14);
        if(detailed) add(x+sx*w*.49,anchor+crown,z,1.2,height*.43,d*.16,accent,MAT.light);
      }
    });
  }
}

function buildFactoryDeck(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,band: number,index: number,y: number,gap: number,shaft: Shaft | null,core: HorizontalPoint | null,venueSide: number,detailed: boolean){
  const level=LEVELS[band],accent=level.light;
  const r=randomFor(seed,cx,cz,"factory/"+band+"/"+index);
  const reserves=[], crossings=[];
  if(shaft) reserves.push([-90,90,SHAFT_Z-88,SHAFT_Z+88]);
  if(core) reserves.push([core.x-34,core.x+34,core.z-43,core.z+43]);
  if(venueSide){
    // Leave the hover approach, plaza, bridge and the venue itself open.
    const a=venueSide*190,b=-venueSide*7;
    const l=venueSide*62,r=venueSide*81;
    reserves.push([Math.min(a,b),Math.max(a,b),18,178],[-43,43,-5,69],[Math.min(l,r),Math.max(l,r),174,191]);
  }
  const street=randomFor(seed,cx,0,"factory-street/"+band+"/"+index);
  const flip=street()<.5?-1:1;
  const split=Math.round(lerp(-16,16,r()));
  const rowX=(row: number)=>{
    if(shaft || (venueSide && row===1)) return 0;
    const edge=cz+Number(row===1);
    const offset=randomFor(seed,cx,edge,"factory-gate/"+band+"/"+index);
    return flip*(edge%2===0?1:-1)*lerp(19,27,offset());
  };
  const walled=!shaft && !venueSide;
  const baySide=randomFor(seed,cx,cz,"factory-bay/"+band+"/"+index)()<.5?-1:1;
  for(const s of [-1,1]) for(const row of [-1,1]){
    if(venueSide && row<0) continue;
    const aisle=venueSide?52:shaft?17:[11,14,17][band];
    const center=rowX(row),inner=center+s*aisle,outer=s*[220,218,216][band];
    const setback=[6,8,10][band];
    const edge=row<0?split-setback:split+setback;
    const blocks=reserves.reduce((areas,[a,b,c,d])=>areas.flatMap(([l,r,n,f])=>{
      const x0=Math.max(l,a),x1=Math.min(r,b),z0=Math.max(n,c),z1=Math.min(f,d);
      if(x0>=x1 || z0>=z1) return [[l,r,n,f]];
      return [[l,x0,n,f],[x1,r,n,f],[x0,x1,n,z0],[x0,x1,z1,f]];
    }),[[Math.min(inner,outer),Math.max(inner,outer),row<0?-outer*s:edge,row<0?edge:outer*s]]);
    for(const [i,[l,b,n,f]] of blocks.entries()){
      const margin=[.7,1.2,2][band];
      const w=b-l-margin,d=f-n-margin;
      if(w<13 || d<13) continue;
      const x=(l+b)/2,z=(n+f)/2;
      const broad=w>=38 && d>=45;
      const h=broad?lerp(48,85,r()):lerp(16,31,r());
      const profile=(Math.round(r()*8)+band)%3;
      const roof=["vault","blade","canopy"][profile];
      const tint=[level.wall,level.metal,0x646e6d,0x73736d][Math.floor(r()*4)];
      const side=x-s*w/2,entryX=side-s*3.1;
      const id=cx+":"+cz+":"+band+":factory:"+index+":"+s+":"+row+":"+i;
      const titles=["Цех переработки","Сборочный цех","Турбинный цех"];
      const shell=(put: AddBox)=>{
        put(x,y+h/2-.16,z,w,h+.32,d,tint,MAT.panel,true,true);
        put(x,y+h-5,z,w+.18,7.2,d+.18,0x556970,MAT.steel);
        put(x,y+h+.09,z,w*.97,.16,d*.97,0x66767b,MAT.deck);
        put(x,y+h+Math.min(d*.16,15)/2,z,w*.48,Math.min(d*.16,15),d*.89,
          band===0?0x72725e:0x667e81,MAT.steel,true,false,0,roof);
        if(w>=68 && d>=80){
          const dx=x+s*w*.27, dz=z-d*.19;
          if(profile===0){
            put(dx,y+h+16,dz,w*.23,32,d*.29,0x596a70,MAT.steel,true,false,0,"tank");
            put(dx,y+h+26,dz,w*.238,1.12,d*.30,accent,MAT.light,false,false,0,"rotundaRim");
          }else if(profile===1){
            put(dx-s*w*.12,y+h+12,z,w*.23,24,d*.69,tint,MAT.steel,true,false,0,"blade");
            put(dx-s*w*.24,y+h+14,z,2.1,3,d*.62,0x748789,MAT.panel);
          }else{
            put(dx,y+h+8,z,w*.37,16,d*.61,0x4e676f,MAT.panel,true,false,0,"oct");
            put(dx,y+h+17.1,z,w*.33,3.8,d*.55,tint,MAT.steel,true,false,0,"canopy");
          }
        }
        if(w>=64 && d>=62){
          const spine=Math.min(270,gap*[.20,.24,.21][profile]);
          const tx=x+s*w*.18,tz=z+(s===row?1:-1)*d*.11;
          const collar=w*.55;
          put(tx,y+h+spine*.17,tz,collar,spine*.34,d*.65,tint,MAT.panel,true,false,0,roof);
          put(tx,y+h+spine*.56,tz,collar*.72,spine*.53,d*.52,level.metal,MAT.panel,true,false,0,profile===1?"oct":"flare");
          put(tx,y+h+spine*.89,tz,collar*.60,spine*.25,d*.41,0x52676c,MAT.steel,true,false,0,profile===0?"tank":"blade");
          put(tx,y+h+spine*.35,tz,collar*.90,2.6,d*.60,accent,MAT.light,false,false,0,"octRim");
          if(detailed){
            put(tx-s*collar*.38,y+h+spine*.44,tz,3.5,spine*.42,d*.10,0x839697,MAT.panel);
            put(tx-s*collar*.43,y+h+spine*.45,tz,.53,spine*.32,1.38,accent,MAT.light);
          }
        }
        const ridge=x+s*w*.16;
        put(ridge,y+h+3.1,z,Math.min(11,w*.23),6.2,d*.83,0x536d76,MAT.steel,true,false,0,"oct");
        for(let offset=-d*.35;offset<=d*.36;offset+=Math.max(20,d*.22)){
          put(x-s*w*.27,y+h+2.25,z+offset,Math.min(12,w*.22),4.5,11,tint,MAT.steel,true,false,0,"tank");
          if(detailed) put(x-s*w*.27,y+h+4.57,z+offset,Math.min(12,w*.22)*.88,.18,9.3,accent,MAT.light,false,false,0,"oct");
        }
        if(detailed){
          const diameter=w>=95 && d>=78?24:Math.min(14,d*.22);
          addExhaust(put,side-s*1.5,y+h*.53,z-d*.19,diameter,diameter*.26,-s*Math.PI/2);
          put(side-s*.12,y+h*.73,z,.27,.54,d*.87,accent,MAT.light);
          for(const row of [-1,1]){
            put(side-s*.46,y+6.6,z+row*Math.min(d*.31,33),1.2,12.8,Math.min(14,d*.23),
              0x829193,MAT.steel,false,false,0,"propRibs");
          }
        }
      };
      // Only give rooms doors where the approach opens on to the main aisle.
      if(broad && Math.abs(side-inner)<2 && (!venueSide || s!==venueSide || z<5 || z>180)){
        const pad={x:center+s*3.5,y:y+.055,z,w:21,d:25};
        const doors: Door[]=[{x:entryX,y:pad.y,z,floor:0}];
        if(d>176){
          const lanes=[side-s*3.3,side-s*8.6];
          const direction=row>0?1:-1;
          const start=z-direction*62,turn=z+direction*56,end=z-direction*59;
          const levels=[16.8,33.6];
          buildGrade(add,{x:lanes[0],z:start,y},{x:lanes[0],z:turn,y:y+levels[0]},5.3,level.metal,accent,detailed);
          buildGrade(add,{x:lanes[1],z:turn,y:y+levels[0]},{x:lanes[1],z:end,y:y+levels[1]},5.3,level.metal,accent,detailed);
          for(const [i,p] of [turn,end].entries()){
            const at=y+levels[i]+.14,switchDirection=i===0?direction:-direction;
            const plaza=p+switchDirection*8.6;
            buildRaisedStreet(add,side-s*5.4,plaza,11.1,17.8,at,y,level.metal,accent,detailed);
            if(!reserves.length && s===1) crossings.push({x:center,z:plaza,top:at});
            doors.push({x:entryX,y:at,z:plaza,floor:(i+1)*2,walkIn:true,
              pad:{x:lanes[i],y:at,z:plaza,w:7,d:12}});
          }
        }
        attach({id,title:titles[band],program:"factory",x:entryX,y:pad.y,z,centerX:x,centerZ:z,heading:-s*Math.PI/2,
          floors:Math.floor(h/8.4),floorHeight:8.4,w:d*.94,d:w*.93,type:21,large:true,pad,doors},put=>{
          shell(put);
          for(const door of doors){
            put(side-s*.16,door.y+2.1,door.z,.42,4.35,9.75,0x31464f,MAT.steel);
            put(side-s*.52,door.y+4.34,door.z,.38,.45,10.15,accent,MAT.light);
            if(detailed) put(side-s*.68,door.y+6.03,door.z,.22,1.8,8.4,0xffffff,MAT.sign+12);
          }
        });
      }else if(broad){
        shell(add);
      }else{
        add(x,y+5.9,z,w,12,d,tint,MAT.steel,true,true,0,"oct");
        add(x,y+15,z,w*.85,14,d*.77,0x6a787d,MAT.steel,true,false,0,"tank");
        add(x,y+20.5,z,w*.69,.51,d*.65,accent,MAT.light,false,false,0,"rotunda");
      }
    }
  }
  for(const bridge of crossings){
    const {x,z,top}=bridge;
    buildRaisedStreet(add,x,z,14.4,8.35,top+.018,y,level.metal,accent,detailed);
    if(detailed) for(const side of [-1,1]){
      add(x,top+.72,z+side*3.94,14.4,1.4,.29,level.metal,MAT.steel);
      add(x,top+1.47,z+side*3.94,14.2,.12,.19,accent,MAT.light);
    }
  }
  if(walled){
    const end=baySide*(67+r()*48);
    const back=-baySide*(57+r()*19);
    const rim=[Math.min(rowX(-1),rowX(1))-9,Math.max(rowX(-1),rowX(1))+9];
    const inner=baySide>0?rim[1]:rim[0];
    // The main aisle turns between the two workshop rows. Only the loading spur goes as far as the shutter.
    const long=Math.abs(end-inner);
    const spur=(end+inner)/2;
    add((rim[0]+rim[1])/2,y-.56,split,rim[1]-rim[0],1.24,17.4,level.metal,MAT.deck,true,true);
    add(spur,y-.71,split,long,1.52,13.4,level.metal,MAT.grating,true,true);
    add(end+baySide*11,y+20,split,22,40.5,23,level.wall,MAT.panel,true);
    add(back,y+18,split,17,36.5,23,level.metal,MAT.panel,true);
    const face=end-baySide*.19;
    add(face,y+3.9,split,.42,7.8,12.3,0x40535a,MAT.steel);
    add(face-baySide*.46,y+8.1,split,.44,1.1,14.4,level.metal,MAT.steel);
    if(detailed){
      add(face-baySide*.71,y+8.29,split,.24,.31,12.5,accent,MAT.light);
      add(face-baySide*.72,y+10.6,split,.21,2.1,8.2,0xffffff,MAT.sign+5);
      for(const s of [-1,1]) add(spur,y+.058,split+s*5.7,long,.075,.22,accent,MAT.light);
    }
  }else if(venueSide){
    const r=randomFor(seed,cx,cz,"venue-wing/"+band+"/"+index);
    const z=lerp(89,116,r()),h=lerp(33,54,r());
    add(-venueSide*11,y+h/2-.1,z,38,h+.2,24,level.wall,MAT.panel,true);
    add(-venueSide*11,y+h-1.6,z,39,4,26,level.metal,MAT.steel,true);
    add(-venueSide*13,y+4.0,z-12.14,12,8,.35,0x40535a,MAT.steel);
    if(detailed){
      add(-venueSide*13,y+8.37,z-12.35,14,.32,.41,accent,MAT.light);
      add(-venueSide*13,y+10.11,z-12.57,9.3,1.9,.26,0xffffff,MAT.sign+2);
    }
  }
  for(const s of [-1,1]){
    const east=randomFor(seed,cx+Number(s>0),cz,"factory-edge-x/"+band+"/"+index);
    const north=randomFor(seed,cx,cz+Number(s>0),"factory-edge-z/"+band+"/"+index);
    if(east()<.73){
      const z=lerp(103,173,east())*(east()<.5?-1:1);
      add(s*(SIZE/2-9),y+18,z,18,37,19,level.metal,MAT.panel,true);
    }
    if(north()<.69){
      const x=lerp(92,144,north())*(north()<.5?-1:1);
      add(x,y+21,s*(SIZE/2-8),23,43,16,level.metal,MAT.panel,true);
    }
  }
  if(!reserves.length){
    const z=split+(index%2?-72:79),h=y+Math.min(146,gap*.13);
    add(0,h,z,307,12,16,level.metal,MAT.panel,true,false,0,"oct");
    add(0,h-4.1,z,305,1.5,17,accent,MAT.light,false,false,0,"octRim");
    if(detailed) for(const x of [-55,55]){
      add(x,h-9,z,22,10,9,level.wall,MAT.steel,false,false,0,"blade",x<0?-.41:.41);
    }
  }
  if(detailed) for(const row of [-1,1]){
    if(shaft && row<0 || venueSide && row>0) continue;
    const a=row*216,b=split+row*11,center=rowX(row);
    for(const sx of [-1,1]){
      add(center+sx*12.7,y+.037,(a+b)/2,.29,.066,Math.abs(a-b),accent,MAT.deck);
    }
  }
}

function buildIntermediateDecks(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,band: number,shaft: Shaft | null,core: HorizontalPoint | null,detailed: boolean,themeDocks: ThemeDock[],powerTerminals: PowerTerminal[],places: Place[],districtStreets: DistrictStreet[],access: ClearanceBounds[]){
  const level=LEVELS[band],span=deckSpacing(band);
  const decks=intermediateDecks(seed,cx,cz,band);
  for(const {y,depth,index,atrium} of decks){
    const lower=y-depth-(decks[index-1]?.y??0);
    const upper=(decks[index+1]?.y??LEVELS[band+1].y-level.y+SURFACE_DECK-DISTRICT_DEPTH)-y;
    const tint=band<2?0x4e4844:0x52636c;
    const theme=THEMED_LEVELS.find(level=>level.band===band && level.index===index);
    if(atrium){
      add(0,y-depth/2,0,SIZE,depth,SIZE,tint,MAT.concrete,true,true,atrium.angle,"atriumPanel",0,true,atrium);
      if(detailed){
        add(0,y-1.6,0,SIZE,.65,SIZE,level.light,MAT.light,false,false,atrium.angle,"atriumRim");
        add(0,y-depth+1.6,0,SIZE,.65,SIZE,level.light,MAT.light,false,false,atrium.angle,"atriumRim");
      }
      if(theme){
        const {primary:route,branch,center}=sectorRoad(seed,cx,cz,namedStreetZ(theme.id),groundStreetInset);
        const streets: Omit<DistrictStreet, "band">[]=[];
        districtRoad(add,route.map(p=>({...p,y:y+8.185})),16,level,theme.color,theme.id,detailed,streets,true,0,branch.length?center:undefined);
        if(branch.length) districtRoad(add,branch.map(p=>({...p,y:y+8.195})),16,level,theme.color,theme.id,detailed,streets,
          true,branch[1]===center?10:0,branch[1]===center?undefined:center);
        districtStreets.push(...streets.map(s=>({...s,band})));
      }
      continue;
    }
    if(!shaft && (theme?.district==="canyon" || !theme && band>=3)){
      buildCanyonDeck(add,y,depth,tint,level,detailed,!theme);
    }else{
      addDeckSlab(add,shaft,y,depth,tint);
    }
    if(shaft && detailed){
      const diameter=SHAFT_WALL_RADIUS*2-.55;
      add(shaft.x,y-1.6,shaft.z,diameter,.34,diameter,level.light,MAT.light,false,false,0,"shaftWall");
    }
    const streets: Omit<DistrictStreet, "band">[]=[];
    const districtY=y+8;
    if(theme){
      const side=randomFor(seed,cx,cz,theme.district?theme.id+"/plan":theme.id)()<.5?-1:1;
      const openSide=core && core.z>0?-Math.sign(core.x):side;
      buildThemedStreet(add,theme,districtY,shaft,openSide,seed,cx,cz,detailed,streets);
    }
    if(theme?.district){
      const streetFloor=(x: number,z: number)=>streetHeight(x,z,y,depth,shaft)-districtY;
      buildCityDistrict(add,attach,seed,cx,cz,theme,core,districtY,streetFloor,upper,detailed,themeDocks,places,streets);
      districtStreets.push(...streets.map(s=>({...s,band})));
      if(band<=2){
        const drop=index===0?(complexAt(seed,cx,cz,band)?37:138):Math.min(338,lower*.32);
        buildCeilingPlant(add,seed,cx,cz,band,index,y-depth,drop,shaft,detailed);
      }
      continue;
    }
    const venueSide=theme?buildThemedDistrict(add,attach,seed,cx,cz,theme,core,y+8,detailed,themeDocks,powerTerminals,places,access):0;
    if(theme?.id==="leisure"){
      buildLeisurePromenade(add,y+8,-venueSide,band,detailed,streets);
    }
    districtStreets.push(...streets.map(s=>({...s,band})));
    const technical=band<=2;
    if(technical) buildFactoryDeck(add,attach,seed,cx,cz,band,index,y,upper,shaft,core,venueSide,detailed);
    if(!technical && theme?.id!=="megablocks"){
      if(!theme) buildDeckServices(add,attach,seed,cx,cz,band,index,y,detailed);
      const next=decks[index+1];
      const nextTheme=next && THEMED_LEVELS.find(item=>item.band===band && item.index===next.index);
      const hangingDrop=next?Math.min(span*.95,(next.y-next.depth-y)*.84):span*.52;
      const hangingAnchor=next?next.y-next.depth:LEVELS[band+1].y-level.y+SURFACE_DECK-
        (band+1===TOP?SURFACE_DEPTH:DISTRICT_DEPTH);
      // Leave space below the lowest possible hanging tower, including its landing slab
      // and the roof hatch of a tower rising from this deck.
      const maxHeight=next?.atrium || nextTheme?.district?Infinity:hangingAnchor-y-hangingDrop*.70-10;
      if(!theme) buildDeckTowers(attach,seed,cx,cz,band,shaft,core,index,y,Math.min(span,upper*.86),false,detailed,maxHeight);
      const drop=index===0?(complexAt(seed,cx,cz,band)?91:193):Math.min(span*.95,lower*.84);
      buildDeckTowers(attach,seed,cx,cz,band,shaft,core,index,y-depth,drop,true,detailed);
    }
    if(!technical && theme?.id==="megablocks"){
      buildDeckTowers(attach,seed,cx,cz,band,shaft,core,index,y-depth,Math.min(span*.95,lower*.84),true,detailed);
    }
    if(technical){
      const drop=index===0?(complexAt(seed,cx,cz,band)?37:138):Math.min(338,lower*.32);
      buildCeilingPlant(add,seed,cx,cz,band,index,y-depth,drop,shaft,detailed);
    }
  }
}

function buildRail(add: AddBox,band: number,stop: boolean,detailed: boolean){
  const level=LEVELS[band];
  add(0,RAIL_Y-2.0,RAIL_Z,SIZE,2.4,8.35,0x4b5964,MAT.steel,true,false,0,"",0,true);
  for(const side of [-1,1]){
    add(0,RAIL_Y-.49,RAIL_Z+side*2.7,SIZE,.57,.67,0x74818a,MAT.steel);
  }
  for(const x of [-158,120]){
    add(x,RAIL_Y-7,RAIL_Z,9,10,7,level.metal,MAT.steel,true,false,0,"flare");
    if(detailed) add(x,RAIL_Y-4,RAIL_Z-3.54,8.2,.26,.18,level.light,MAT.light);
  }
  if(!stop) return;
  add(STOP_X,RAIL_Y-1.42,STOP_Z,54,2.84,24,level.metal,MAT.deck,true,true,0,"",0,true);
  add(STOP_X,RAIL_Y+.045,STOP_Z+10,53,.081,.87,0xffcb81,MAT.light);
  const length=STAIRS_END-STAIRS_START, rise=RAIL_Y-STAIRS_BASE;
  const bottom=STAIRS_BASE-STAIRS_DEPTH, height=RAIL_Y-bottom;
  const center=(STAIRS_START+STAIRS_END)/2;
  add(STOP_X,bottom+height/2,center,9,height,length,level.metal,MAT.deck,
    true,true,0,"railStairs",0,true,{kind:"ramp",base:STAIRS_BASE-RAIL_Y,rise});
  for(const side of [-1,1]){
    const x=STOP_X+side*4.44;
    for(let i=1;i<length;i+=2){
      const y=STAIRS_BASE+rise*i/length;
      add(x,y+.58,STAIRS_START+i,.17,1.16,.22,level.metal,MAT.steel);
      if(detailed) add(x,y+1.12,STAIRS_START+i,.23,.14,1.6,level.light,MAT.light);
    }
  }
  if(detailed) for(let i=1;i<length;i++){
    const y=STAIRS_BASE+rise*i/length+.035;
    add(STOP_X,y,STAIRS_START+i,8.48,.073,.19,level.metal,MAT.steel);
  }
  for(const x of [STOP_X-23,STOP_X+23]){
    add(x,RAIL_Y+2.7,STOP_Z-4,.71,5.4,.74,level.metal,MAT.steel);
  }
  add(STOP_X,RAIL_Y+5.25,STOP_Z-4,49,.86,13,level.metal,MAT.steel,false,false,0,"canopy");
  if(detailed){
    add(STOP_X,RAIL_Y+4.71,STOP_Z-4.1,46,.18,.44,0xaceee6,MAT.light);
    add(STOP_X,RAIL_Y+3.46,STOP_Z-10.65,13,2.65,.34,0xffffff,MAT.sign+6);
  }
}

export {
  supportSite, buildSupport, buildScrapyard, addDeckSlab, streetHeight, streetTileHeight, buildSurface,
  buildRidgeCanyon, atriumCell, deckAltitude, intermediateDecks, deckSpacing, canyonSection,
  canyonAt, canyonTheme, canyonVolumes, buildStreetWall, buildCanyonCanopy, buildAirCanyon, buildTowerLanding, buildDeckTowers,
  buildIntermediateDecks, buildRail, towerRoofDoorInset,
};
