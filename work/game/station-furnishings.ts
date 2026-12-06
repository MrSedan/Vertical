import { MAT } from "../world/world.ts";
import type { HorizontalPoint } from "../world/world-types.ts";
import type { AddRoomBox } from "./interiors.ts";
import type { StationType } from "./station-decks.ts";

type StationPost = HorizontalPoint & { yaw: number };

const ivory=0xd4e1df,slate=0x455b67,ink=0x253947,copper=0xb87c58;
const cargo=[0xce9b66,0x89b4ad,0xb97864];

function furnishStationBay(add: AddRoomBox,crew: StationPost[],at: (u: number,v: number)=>HorizontalPoint,
  yaw: number,width: number,length: number,height: number,type: StationType,floor: number,bay: number,light: number,hull: number){
  const put=(u: number,v: number,y: number,w: number,h: number,d: number,color: number,
    shape="",solid=false,material: number=MAT.steel,turn=0)=>{
    const {x,z}=at(u,v);
    add(x,y,z,w,h,d,color,material,solid,shape,yaw+turn);
  };
  const consoleAt=(u: number,v: number)=>{
    put(u,v,.83,2.4,1.66,1.55,ivory,"stationConsole",true);
    put(u-.18,v,1.42,1.73,.14,.12,light,"",false,MAT.light);
    crew.push({...at(u-1.49,v),yaw:yaw+Math.PI});
  };
  const bench=(u: number,v: number,turn: number)=>{
    put(u,v,.47,4.7,.94,1.3,0xa0ae9f,"marketBench",true,MAT.steel,turn);
  };
  const planting=(u: number,v: number,turn=0)=>{
    put(u,v,.79,5.1,1.58,2.0,ivory,"stationPlanter",true,MAT.steel,turn);
  };
  const pod=(u: number,v: number,y: number,paint: number,turn=0)=>{
    put(u,v,y,3.8,2.2,5.1,paint,"cargoPod",y<2,MAT.steel,turn);
  };
  const side=bay%2===0?1:-1,lane=length*.29;
  const shipyard=type===2 && floor<2;
  const trade=type===0 && floor===1;
  const storage=type!==2 && floor===2;

  put(width*.50,0,14.4,length+.3,9.3,width-.5,hull,"stationCanopy");
  for(const u of [width*.25,width*.62,width*.88]){
    put(u,0,14.06,length+.06,9.8,1.58,ivory,"stationCanopy");
    for(const s of [-1,1]){
      put(u,s*(length/2-.38),5.0,.62,9.4,2.1,slate,"facadePier");
      put(u,s*(length/2-.82),5.0,.26,4.2,.36,light,"",false,MAT.light);
    }
  }
  put(width*.34,0,.033,9,.033,width*.68,ink,"",false,MAT.steel);
  for(const s of [-1,1]){
    put(width*.34,s*4.44,.056,.11,.027,width*.66,light,"",false,MAT.light);
    put(width*.47,s*length*.28,height-3.1,.90,.48,width*.86,slate);
    put(width*.47,s*length*.28,height-3.37,.28,.10,width*.8,ivory,"",false,MAT.light);
    for(const u of [width*.18,width*.43,width*.74]){
      put(u,s*(length/2-.47),5.35,6.6,4.2,.41,slate,"ringArmor",false,MAT.steel,s*Math.PI/2);
      put(u,s*(length/2-.74),4.0,4.1,.14,.12,light,"",false,MAT.light,s*Math.PI/2);
    }
  }
  consoleAt(5.5,side*lane);

  if(shipyard){
    const slipway=width*.75;
    put(slipway,0,.065,length*.76,.096,width*.46,0x49555d,"",false,MAT.deck);
    for(const s of [-1,1]){
      put(slipway,s*length*.274,.13,.33,.13,width*.42,0xe9a954,"",false,MAT.light);
      put(slipway,s*length*.353,.25,length*.071,.5,3.2,slate,"",true);
    }
    put(slipway,0,6.1,length*.78,12.2,3.1,ivory,"stationCrane");
    put(slipway,0,.65,13.4,1.3,18.0,0x83989f,"repairStand",true);
    put(slipway,0,2.75,11.8,3.0,17.0,bay%2===0?ivory:0xe9bea0,
      floor===1?"speederChassis":bay%2===0?"orbitalCourier":"shuttle",true,MAT.steel,Math.PI+side*.36);
    for(const s of [-1,1]){
      consoleAt(width*.47,s*12.0);
      pod(width*.28,s*13.8,1.1,cargo[(bay+(s+1)/2)%3],Math.PI/2);
      put(width*.13,s*9.5,.57,4.5,1.14,1.6,0xeab861,"repairStand",true);
    }
    pod(width*.86,side*lane,1.1,cargo[bay%3]);
  }else if(trade){
    for(const s of [-1,1]){
      for(const [u,v] of [[width*.26,s*8.6],[width*.52,s*lane],[width*.72,s*9.3]]){
        put(u,v,1.7,7.6,3.4,3.6,s===side?0xf8d0a6:0xa8d4cd,"stationKiosk",true);
        put(u-1.82,v,2.93,4.7,.12,.08,light,"",false,MAT.light);
        crew.push({...at(u+2.55,v),yaw});
      }
      bench(width*.23,s*lane,Math.PI);
      pod(width*.79,s*lane,1.1,cargo[(bay+(s+1)/2)%3],Math.PI/2);
    }
    planting(width*.86,0,Math.PI/2);
  }else if(storage){
    for(const s of [-1,1]) for(const u of [width*.49,width*.74]){
      pod(u,s*lane,1.1,cargo[(bay+(s+1)/2)%3],Math.PI/2);
      if(u>width*.5) pod(u,s*lane,3.3,cargo[(bay+1)%3],Math.PI/2);
    }
    for(const v of [-4,0,4]){
      put(width*.83,v,2.95,2.4,5.9,2.4,0xa9bbbb,"tank",true);
      put(width*.83,v,4.8,2.7,.18,2.7,light,"octRim",false,MAT.light);
    }
  }else{
    for(const s of [-1,1]){
      planting(width*.23,s*8.2,Math.PI/2);
      bench(width*.35,s*8.2,0);
      planting(width*.42,s*lane,Math.PI/2);
      bench(width*.62,s*lane,0);
      bench(width*.83,s*lane,Math.PI);
      consoleAt(width*.59,s*8.2);
    }
    put(width*.71,0,1.64,4.5,3.28,4.5,ivory,"stationArmillary",true);
    consoleAt(width*.24,-side*lane);
  }
}

function furnishRingHub(add: AddRoomBox,crew: StationPost[],z: number,height: number,light: number){
  const x=-12;
  add(x,.10,z,20,.20,20,ink,MAT.steel,false,"oct");
  add(x,.15,z,19.5,.075,19.5,light,MAT.light,false,"octRim");
  add(x,3.72,z,8.4,7.12,8.4,ivory,MAT.steel,true,"stationArmillary");
  for(const [y,w] of [[height-3.1,38],[height-6.1,24]]){
    add(x,y,z,w,1.64,w,ivory,MAT.steel,false,"stationHalo");
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,s=Math.sin(a),c=Math.cos(a),r=w*.468;
      add(x+s*r,y-.81,z+c*r,w*.175,.11,.22,light,MAT.light,false,"",a);
      if(i%3!==0) continue;
      const rod=height-y-.52;
      add(x+s*r,y+.52+rod/2,z+c*r,.44,rod,.44,slate,MAT.steel,false,"oct");
    }
  }
  for(const a of [Math.PI/4,Math.PI*3/4,Math.PI*5/4,Math.PI*7/4]){
    const c=Math.cos(a),s=Math.sin(a),panelX=s*50,panelZ=z+c*50;
    add(panelX,10,panelZ,16,16,3.0,ivory,MAT.steel,false,"stationBulkhead",a);
    add(panelX-s*1.95,6,panelZ-c*1.95,10,7.1,1.2,slate,MAT.steel,false,"ringArmor",a);
    add(panelX-s*2.7,4.5,panelZ-c*2.7,.16,4.4,.16,light,MAT.light);
  }
  for(const dx of [-16,16]) for(const dz of [-16,16]){
    const facing=dz<0?Math.PI:0;
    add(x+dx,.83,z+dz,2.4,1.66,1.55,ivory,MAT.steel,true,"stationConsole",facing);
    add(x+dx,.79,z+dz+Math.sign(dz)*9.7,6.2,1.58,2.2,ivory,MAT.steel,true,"stationPlanter");
    add(x+dx+Math.sign(dx)*4.5,.47,z+dz,5.6,.94,1.4,ivory,MAT.steel,true,"marketBench",Math.PI/2);
    crew.push({x:x+dx,z:z+dz+Math.sign(dz)*1.5,yaw:facing+Math.PI});
  }
}

function furnishTradeHall(add: AddRoomBox,crew: StationPost[],at: (angle: number,radius: number)=>HorizontalPoint,
  center: number,rx: number,rz: number,floor: number,light: number){
  const turn=Math.PI*2;
  const station=(x: number,z: number,yaw: number)=>{
    add(x,.83,z,2.4,1.66,1.55,ivory,MAT.steel,true,"stationConsole",yaw);
    crew.push({x:x+Math.sin(yaw)*1.5,z:z+Math.cos(yaw)*1.5,yaw:yaw+Math.PI});
  };
  const fixture=(x: number,z: number,yaw: number,index: number)=>{
    if(floor===0){
      add(x,2.21,z,13.8,4.42,5.4,index%2?0xc1dbce:0xf5c29a,MAT.steel,true,"tradeMarketArc",yaw);
      add(x+Math.sin(yaw)*2.59,4.02,z+Math.cos(yaw)*2.59,4.8,.12,.11,light,MAT.light,false,"",yaw);
      crew.push({x:x-Math.sin(yaw)*3.42,z:z-Math.cos(yaw)*3.42,yaw});
    }else if(floor===1){
      add(x,.90,z,8.0,1.80,2.6,ivory,MAT.steel,true,"stationPlanter",yaw);
      add(x+Math.sin(yaw)*3.2,.47,z+Math.cos(yaw)*3.2,5.4,.94,1.4,copper,MAT.steel,true,"marketBench",yaw);
      station(x-Math.sin(yaw)*3.0,z-Math.cos(yaw)*3.0,yaw+Math.PI);
    }else{
      add(x,1.15,z,7.8,2.3,4.9,cargo[index%3],MAT.steel,true,"cargoPod",yaw);
      add(x,3.43,z,7.8,2.3,4.9,cargo[(index+1)%3],MAT.steel,false,"cargoPod",yaw);
      station(x+Math.sin(yaw)*5.0,z+Math.cos(yaw)*5.0,yaw);
    }
  };

  for(const [radius,y,roof] of [[.33,16.9,18.9],[.62,14.7,17.8],[.88,10.6,14.9]]){
    add(0,y,center,rx*2*radius,1.2,rz*2*radius,ivory,MAT.steel,false,"stationHalo");
    for(let i=0;i<32;i++){
      const a=i*turn/32,p=at(a,radius*.949);
      const yaw=Math.atan2(rz*Math.sin(a),rx*Math.cos(a));
      add(p.x,y-.57,p.z,rx*radius*.154,.11,.21,light,MAT.light,false,"",yaw);
      if(i%4===0) add(p.x,(roof+y+.46)/2,p.z,.34,roof-y-.46,.34,slate,MAT.steel,false,"oct");
    }
  }

  for(let i=0;i<24;i++){
    const a=(i+.5)*turn/24,outer=at(a,.91),inner=at(a,.58);
    const inward=Math.atan2(-outer.x,center-outer.z);
    fixture(outer.x,outer.z,inward,i);
    if(i%2===0){
      const pier=at(a,.62);
      add(pier.x,7.1,pier.z,2.4,14.2,2.8,ivory,MAT.steel,true,"facadePier",inward);
      add(pier.x,5.75,pier.z,2.56,.18,2.97,light,MAT.light,false,"octRim",inward);
      const rest=at(a+.085,.62);
      add(rest.x,.73,rest.z,6.6,1.46,2.3,ivory,MAT.steel,true,"stationPlanter",inward);
    }else fixture(inner.x,inner.z,inward+Math.PI,i);
  }

  for(const side of [-1,1]) for(const offset of [26,54,84]){
    fixture(side*(24+offset*.11),center+offset,-side*Math.PI/2,offset+side);
  }
  add(0,3.2,center-38,10.2,6.4,10.2,ivory,MAT.steel,true,"stationArmillary");
  add(0,.085,center-38,23,.17,23,slate,MAT.steel,false,"oct");
  add(0,8.9,center+133,7.9,3.65,.45,0xffffff,MAT.sign+(floor===0?4:floor===1?7:5));
  for(const x of [-2.9,2.9]) add(x,12.42,center+133,.18,3.48,.21,slate,MAT.steel);
}

export { furnishRingHub, furnishStationBay, furnishTradeHall };
export type { StationPost };
