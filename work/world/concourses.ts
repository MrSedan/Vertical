import { TERRACE_CROWN } from "./geometry.ts";
import type { Complex, Concourse, ConcoursePad, ConcoursePlan } from "./layout.ts";
import { LEVELS, SIZE, TOP } from "./world-constants.ts";
import { MAT, lerp, randomFor } from "./world.ts";
import type { AddBox, AttachBuilding, Position, ThemeDock } from "./world-types.ts";

function addTerrace(add: AddBox,x: number,z: number,base: number,top: number,w: number,d: number,tint: number){
  const height=top-base;
  add(x,base+height/2,z,w/TERRACE_CROWN,height,d/TERRACE_CROWN,tint,MAT.concrete,true,true,0,
    "terrace",0,true,{kind:"terrace"});
}

function buildGrade(add: AddBox,a: Position,b: Position,width: number,color: number,light: number,detailed: boolean){
  const low=a.y<b.y?a:b,high=a.y<b.y?b:a;
  const dx=high.x-low.x,dz=high.z-low.z,length=Math.hypot(dx,dz);
  const rise=high.y-low.y,height=rise/.80,angle=Math.atan2(dx,dz);
  add((low.x+high.x)/2,high.y-height/2+.14,(low.z+high.z)/2,width,height,length,color,MAT.deck,
    true,true,angle,"grade",0,true,{kind:"ramp",base:-rise,rise});
  for(let t=6;t<length-2;t+=22){
    const y=lerp(low.y,high.y,t/length);
    const h=y-low.y+.43-height*.20;
    if(h<=0) continue;
    add(low.x+dx*t/length,low.y+h/2-.65,low.z+dz*t/length,width*.32,h,2,color,MAT.steel,
      false,false,angle);
  }
  if(!detailed) return;
  for(let t=3;t<length-1;t+=5) for(const side of [-1,1]){
    const x=low.x+dx*t/length+side*dz/length*(width/2-.36);
    const z=low.z+dz*t/length-side*dx/length*(width/2-.36);
    const y=lerp(low.y,high.y,t/length);
    add(x,y+.45,z,.34,1.02,.37,color,MAT.steel);
    add(x,y+.98,z,.39,.19,.41,light,MAT.light);
  }
}

function buildConcourse(add: AddBox,band: number,plan: Concourse,detailed: boolean){
  const level=LEVELS[band];
  const {dock,segments,joints,court,accessRamp}=plan;
  const tint=band>=4?0x9badab:0x68828a;
  const mark=band<3?0xffb581:0x9af5e3;
  const enclosed=band>0 && band<TOP?segments.find(span=>
    span.length>43 && span.width>7 && Math.abs((span.a.y??0)-(span.b.y??0))<=.05):undefined;
  const pad=(p: ConcoursePad,landing: boolean)=>{
    const put: AddBox=(x,y,z,...args)=>add(x,y+(p.y??0),z,...args);
    put(p.x,-2.36,p.z,p.w,5,p.d,level.metal,MAT.steel,true,true,0,"",0,true);
    put(p.x,.16,p.z,p.w-.8,.04,p.d-.8,tint,MAT.deck);
    put(p.x,-9,p.z,p.w*.69,10,p.d*.67,level.wall,MAT.concrete,true,false,0,"flare",0,true);
    if(band!==TOP && detailed){
      for(const side of [-1,1]){
        put(p.x+side*p.w*.23,-12.7,p.z,5.3,1.8,p.d*.55,0x435762,MAT.steel);
        put(p.x+side*p.w*.23,-13.6,p.z,4.4,.14,p.d*.48,mark,MAT.light);
      }
    }
    if(!detailed) return;
    for(const sx of [-1,1]) for(const sz of [-1,1]){
      const x=p.x+sx*(p.w/2-2),z=p.z+sz*(p.d/2-2);
      put(x,.74,z,.55,1.22,.55,0x40525e,MAT.steel);
      put(x,1.37,z,.71,.22,.71,mark,MAT.light);
    }
    if(!landing) return;
    put(p.x,.20,p.z,24,.04,24,0x52636c,MAT.grating,false,false,0,"oct");
    for(const s of [-1,1]){
      put(p.x+s*9.5,.24,p.z,.47,.06,18,mark,MAT.light);
      for(const end of [-1,1]) add(p.x+s*7.7,.24,p.z+end*8.75,4.1,.06,.47,mark,MAT.light);
    }
    put(p.x,.24,p.z,18,.06,.47,mark,MAT.light);
    for(const s of [-1,1]){
      put(p.x+s*(p.w*.32),.58,p.z+p.d*.33,3.8,1.1,1.9,level.metal,MAT.steel,true,false,0,"propBench");
    }
  };
  pad(dock,true);
  for(const p of joints) pad(p,false);
  if(accessRamp) buildGrade(add,accessRamp.a,accessRamp.b,6.6,level.metal,mark,detailed);
  if(court){
    const z=court.z-court.d/2-7.5;
    const industrial=band<3,h=industrial?14:8;
    add(court.x,h/2-.04,z,23,h,17,level.wall,industrial?MAT.panel:MAT.glasswall,true);
    add(court.x,h-.62,z,25,2.1,19,level.metal,MAT.steel,true,false,0,"oct");
    const front=z+8.66;
    add(court.x,2.85,front,industrial?13:8,5.6,.38,0x40525e,MAT.steel);
    add(court.x,5.8,front+.18,15,.37,.31,mark,MAT.light);
    if(detailed) add(court.x,6.92,front+.2,9.5,1.8,.22,0xffffff,MAT.sign+(industrial?5:12));
  }
  for(const [index,s] of segments.entries()){
    const from=s.a.y??0,to=s.b.y??0;
    if(Math.abs(from-to)>.05){
      buildGrade(add,{...s.a,y:from},{...s.b,y:to},s.width,level.metal,mark,detailed);
      continue;
    }
    const x=(s.a.x+s.b.x)/2,z=(s.a.z+s.b.z)/2;
    const angle=Math.atan2(s.dx,s.dz);
    const y=from-.075+index*.0035;
    add(x,y-1.42,z,s.width,2.84,s.length+1.4,level.metal,MAT.steel,true,true,angle,"bridgeKeel",0,true,null,0,
      s===enclosed?"support":undefined);
    add(x,y+.021,z,s.width-1.05,.04,s.length,tint,index%2?MAT.grating:MAT.deck,false,false,angle,"",0,false,null,0,
      s===enclosed?"surface":undefined);
    const railLength=s.length-s.railStart-s.railEnd;
    if(railLength<2) continue;
    const railShift=(s.railStart-s.railEnd)/2;
    const pierCrossing=band===TOP && dock.z===48 && s.dz>.8 && s.a.z>dock.z+20 &&
      s.a.z<dock.z+76 && Math.max(Math.abs(s.a.x),Math.abs(s.b.x))<35;
    for(const side of [-1,1]){
      if(pierCrossing && side>0) continue;
      const edge=side*(s.width/2-.36);
      const px=x+s.dx*railShift+s.dz*edge,pz=z+s.dz*railShift-s.dx*edge;
      add(px,y+.54,pz,.59,1.08,railLength,0x4d6370,MAT.steel,true,false,angle);
      add(px,y+1.09,pz,.21,.08,railLength-.12,mark,MAT.light,false,false,angle);
      if(!detailed) continue;
      for(let t=s.railStart+5;t<s.length-s.railEnd-4;t+=21){
        const bx=s.a.x+s.dx*t+s.dz*edge,bz=s.a.z+s.dz*t-s.dx*edge;
        add(bx,from-2.01,bz,1.18,2.2,2.4,level.metal,MAT.steel,false,false,angle);
        add(bx,y+.84,bz,.35,.68,.5,level.wall,MAT.concrete,false,false,angle);
      }
    }
    if(detailed && s.length>22){
      const offset=s.width*.25*(index%2?1:-1);
      add(x+s.dz*offset,from-3.15,z-s.dx*offset,.85,.82,s.length*.91,0x6a8087,MAT.steel,false,false,angle);
    }
  }
}

function buildPromenade(add: AddBox,plan: Pick<ConcoursePlan, "hub">,detailed: boolean){
  const {hub}=plan;
  const center={x:hub.x+10,z:hub.z+54};
  const radius=29, width=17, count=10;
  for(let i=0;i<count;i++){
    const a=.1+i*.265,b=a+.265;
    const x=center.x+radius*(Math.cos(a)+Math.cos(b))/2;
    const z=center.z+radius*(Math.sin(a)+Math.sin(b))/2;
    const angle=Math.atan2(Math.cos(b)-Math.cos(a),Math.sin(b)-Math.sin(a));
    const y=.098+i*.003;
    add(x,y-.81,z,width,1.62,9.4,0x64565a,MAT.deck,true,true,angle,"",0,true);
    add(x,y+.037,z,4.6,.062,9.2,0x844849,MAT.deck,false,false,angle);
    if(!detailed) continue;
    const rim=a+.132;
    const px=center.x+(radius+width*.48)*Math.cos(rim),pz=center.z+(radius+width*.48)*Math.sin(rim);
    add(px,.93,pz,.52,1.66,.58,0x594e50,MAT.steel);
    add(px,1.81,pz,1.04,.26,1.04,0xffcb8d,MAT.light,false,false,0,"oct");
  }
  add(center.x,5.75,center.z,22,5.7,22,0x536672,MAT.steel,true,true,0,"vault");
  add(center.x,3.55,center.z,21.5,.36,21.5,0xf5ab6e,MAT.light,false,false,0,"rotunda");
  for(const dx of [-5,5]) for(const dz of [-5,5]){
    add(center.x+dx,1.74,center.z+dz,1.1,3.45,1.1,0x80766b,MAT.steel,true);
  }
}

function buildComplex(add: AddBox,band: number,complex: Complex,height: number,detailed: boolean){
  const level=LEVELS[band];
  const joint=SIZE/2;
  const outer=joint-complex.length;
  const wallEnd=joint-47;
  const half=complex.width/2;
  const bulk=band>=3?0x779ca4:0x998473;
  const rib=band>=3?0x586f83:0x5c6e71;
  const parts=(u: number,y: number,v: number,w: number,h: number,d: number,c: number,mat: number,solid=false,walkable=false,shape="",deck=false)=>{
    if(complex.axis==="x") add(complex.join*u,y,v,w,h,d,c,mat,solid,walkable,0,shape,0,deck);
    else add(v,y,complex.join*u,d,h,w,c,mat,solid,walkable,0,shape,0,deck);
  };
  const beam=Math.max(111,height*.6);
  const top=Math.max(beam+28,height);
  const full=(outer+joint)/2, flank=(outer+wallEnd)/2;
  parts(full,beam+(top-beam)/2,0,complex.length,top-beam,complex.width,bulk,band>=3?MAT.tower:MAT.steel,true);
  parts(full,beam-5,0,complex.length,10,complex.width+10,rib,MAT.steel,true);
  parts(flank,52.5,0,wallEnd-outer,39.4,complex.width-10,bulk,MAT.glasswall,true);
  parts(flank,30,0,wallEnd-outer,7,complex.width,rib,MAT.steel,true);
  parts(flank,-12,0,wallEnd-outer,24,complex.width,level.metal,MAT.concrete,true,true,"",true);
  parts((wallEnd+joint)/2,-2.46,0,joint-wallEnd,5,44,rib,MAT.deck,true,true,"",true);
  for(const v of [-105,-67,67,105]){
    parts(flank,14,v,wallEnd-outer,28,12,bulk,MAT.concrete,true);
  }
  for(const v of [-half+2,half-2]){
    parts(flank,17,v,wallEnd-outer,34,4,rib,MAT.steel,true);
    parts(flank,24,v,wallEnd-outer,5,7,0x719ba8,MAT.glasswall);
  }
  for(const u of [outer+5,-20,74,148]){
    for(const v of [-half+9,half-9]) parts(u,beam/2,v,9,beam,12,rib,MAT.concrete,true);
  }
  const postOffset=48,postWidth=5,postHeight=30;
  for(const v of [-postOffset,postOffset]){
    parts(outer-1,postHeight/2,v,7,postHeight,postWidth,rib,MAT.steel,true);
    parts(outer-5,16,v,.55,26,1.6,level.light,MAT.light);
  }
  if(band<3){
    const portalEdge=postOffset+postWidth/2,panelWidth=half-portalEdge;
    for(const side of [-1,1]){
      parts(outer-.6,postHeight/2,side*(portalEdge+panelWidth/2),1.2,postHeight,panelWidth,rib,MAT.steel);
    }
  }
  parts(outer-8,28,0,19,4.6,92,rib,MAT.steel,true);
  parts(outer-18,25.9,0,1.3,.65,88,level.light,MAT.light);
  parts(flank,.024,0,wallEnd-outer,.047,63,0x748990,MAT.deck);
  for(const v of [-21,21]){
    parts((wallEnd+joint)/2,3,v,joint-wallEnd,6,1.2,0x749d9f,MAT.glass,true);
    parts((wallEnd+joint)/2,6.1,v,joint-wallEnd,.33,1.5,level.light,MAT.light);
  }
  if(!detailed) return;
  parts(outer-18,22,0,.62,5.5,45,0xffffff,MAT.sign+(band>=3?6:5));
  for(const v of [-42,42]){
    parts(flank,27,v,wallEnd-outer-12,.52,1.4,level.light,MAT.light);
    for(const u of [outer+16,outer+49,outer+85,outer+132,outer+180,outer+224]){
      parts(u,2.4,v,8.2,4.8,11,0xaab3af,MAT.steel,false,false,"propCargo");
      parts(u,13,v+Math.sign(v)*4,4.4,26,5,level.metal,MAT.steel);
      parts(u,8.4,v+Math.sign(v)*4,1.1,8.2,5.5,0xa0b9b6,MAT.steel,false,false,"propPanel");
    }
  }
}

function buildComplexRoof(add: AddBox,attach: AttachBuilding,complex: Complex,band: number,height: number,ox: number,oz: number,detailed: boolean,docks: ThemeDock[]){
  const level=LEVELS[band],roof=Math.max(139,height);
  const roadY=roof+3.8,axisX=complex.axis==="x";
  const point=(u: number,v: number)=>axisX?{x:u*complex.join,z:v}:{x:v,z:u*complex.join};
  const part: AddBox=(u,y,v,w,h,d,...params)=>{
    const p=point(u,v);
    add(p.x,y,p.z,axisX?w:d,h,axisX?d:w,...params);
  };
  const crest=point(44,0);
  addTerrace(add,crest.x,crest.z,roof-.18,roadY-.22,axisX?292:143,axisX?143:292,level.wall);
  part(62,roadY-.77,0,316,1.54,21,level.metal,MAT.deck,true,true,0,"",0,true);
  part(35,roadY-1.6,52,68,3.2,61,level.metal,MAT.deck,true,true,0,"",0,true);
  const landing=point(34,52);
  docks.push({x:ox+landing.x,y:LEVELS[band].y+roadY,z:oz+landing.z,w:axisX?59:54,d:axisX?54:59,deckTower:true});
  part(34,roadY-.44,24,21,.89,42,level.metal,MAT.deck,true,true);
  if(detailed){
    for(const side of [-1,1]){
      const rails=side<0?[[-89.5,215.5]]:[[-89.5,21],[48,81],[101,215.5]];
      for(const [a,b] of rails){
        part((a+b)/2,roadY+1,side*10.15,b-a,2,.61,level.metal,MAT.steel,true);
        part((a+b)/2,roadY+2.01,side*10.15,b-a,.14,.21,level.light,MAT.light);
      }
      part(34,roadY+.07,52+side*9.5,26,.14,.38,level.light,MAT.light);
    }
    for(let u=-80;u<212;u+=19){
      part(u,roadY+.018,0,7,.035,.28,0xcaad88,MAT.deck);
    }
    for(const u of [-42,101,156,194]){
      part(u,roadY+.48,37,8.35,.96,8.4,level.metal,MAT.steel);
      part(u,roadY+2.41,37,6.6,3.4,6.8,0x6d916e,MAT.foliage,false,false,0,"vault");
    }
  }
  const center=point(116,51),entry=point(91,51),id=ox+":"+oz+":"+band+":roof-pavilion";
  const pad={x:entry.x,y:roadY,z:entry.z,w:23,d:23};
  attach({id,title:"Павильон над городом",x:entry.x,y:roadY,z:entry.z,centerX:center.x,centerZ:center.z,
    heading:Math.atan2(entry.x-center.x,entry.z-center.z),floors:2,w:39,d:37,type:4,pad,walkIn:true},put=>{
    put(center.x,roadY+4,center.z,axisX?46:32,8,axisX?32:46,0x536b79,MAT.glasswall,true);
    put(center.x,roadY+9.4,center.z,axisX?52:39,9.3,axisX?39:52,level.metal,MAT.steel,true,false,0,"observatory");
    put(entry.x,roadY-1.15,entry.z,23,2.3,23,level.metal,MAT.deck,true,true,0,"",0,true);
    const branch=point(91,27);
    put(branch.x,roadY-.77,branch.z,axisX?16:37,1.54,axisX?37:16,level.metal,MAT.deck,true,true);
  });
}

function buildRaisedStreet(add: AddBox,x: number,z: number,w: number,d: number,top: number,base: number,metal: number,accent: number,detailed: boolean){
  add(x,top-.86,z,w,1.72,d,metal,MAT.deck,true,true,0,"",0,true);
  add(x,top-1.65,z,w*.94,.67,d*.99,metal,MAT.steel);
  if(top-base>4){
    for(const s of [-1,1]){
      const foot=x+s*w*.32;
      add(foot,(top+base)/2-.8,z,1.45,top-base-1.56,2,metal,MAT.panel,true);
    }
  }
  if(detailed) for(const s of [-1,1]){
    add(x+s*(w/2-.16),top+.048,z,.18,.09,d*.98,accent,MAT.light);
  }
}

function buildDeckServices(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,band: number,index: number,y: number,detailed: boolean){
  const level=LEVELS[band],r=randomFor(seed,cx,cz,"deck-services/"+band+"/"+index);
  const side=r()<.5?1:-1,z=lerp(11,16,r()),front=z+17;
  const rises=[8.4,16.8],lane=11.2,start=front+59,turn=front+9,end=turn+54;
  const titles=["","","","Диспетчерский зал","Павильон сада","Обзорная галерея"];
  const accent=level.light;
  buildGrade(add,{x:side*lane,z:start,y},{x:side*lane,z:turn,y:y+rises[0]},6.7,level.metal,accent,detailed);
  buildGrade(add,{x:-side*lane,z:turn,y:y+rises[0]},{x:-side*lane,z:end,y:y+rises[1]},6.7,level.metal,accent,detailed);
  buildRaisedStreet(add,0,front+4.4,33,9.5,y+rises[0]+.14,y,level.metal,accent,detailed);
  buildRaisedStreet(add,0,end+5.4,32,11.3,y+rises[1]+.14,y,level.metal,accent,detailed);
  buildRaisedStreet(add,0,(front+end)/2,9.3,end-front+.37,y+rises[1]+.14,y,level.metal,accent,detailed);
  const id=cx+":"+cz+":"+band+":services:"+index;
  const pad={x:0,y:y+rises[1]+.14,z:end+5.2,w:24,d:9.6};
  const doors=[{x:0,y:y+rises[0]+.14,z:front+1.4,floor:0,walkIn:true},
    {x:0,y:pad.y,z:front+1.4,floor:1,pad}];
  const title=titles[band];
  attach({id,title,x:0,y:doors[0].y,z:doors[0].z,centerX:0,centerZ:z,heading:0,
    floors:3,floorHeight:8.4,w:36,d:33,type:4,pad,doors},put=>{
    put(0,y+rises[0]/2-.20,z,20,rises[0],26,level.metal,MAT.concrete,true);
    put(0,y+rises[0]+11.0,z,36,22,34,level.wall,MAT.glasswall,true);
    put(0,y+rises[1]+15.2,z,39,9.9,37,level.metal,MAT.steel,true,true,0,"observatory");
    for(const door of doors){
      put(0,door.y+1.75,front+.18,6.4,3.54,.48,0x405e6a,MAT.steel);
      put(0,door.y+3.68,front+.44,8.6,.33,.61,accent,MAT.light);
    }
    if(detailed){
      put(0,y+7.92,z-1,36.4,.74,34.4,accent,MAT.light,false,false,0,"octRim");
      put(-9,y+33.1,z-6,1.7,10,1.7,level.metal,MAT.steel);
    }
  });
}

export {
  addTerrace, buildGrade, buildConcourse, buildComplex, buildComplexRoof, buildRaisedStreet,
  buildDeckServices,
};
