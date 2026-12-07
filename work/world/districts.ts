import { addExhaust } from "./ventilation.ts";
import type { ConcoursePlan } from "./layout.ts";
import { LEVELS, TOP } from "./world-constants.ts";
import { MAT, hash, lerp, randomFor } from "./world.ts";
import type { AddBox, Building, HorizontalPoint, Shaft } from "./world-types.ts";

type LandmarkType = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type Lot = HorizontalPoint & Pick<Building, "id" | "title" | "w" | "d" | "floors"> & {
  type: LandmarkType | -1;
  edge: number;
  kind: number;
};
type DistrictLot = Lot & { type: -1; airEntry: "" | "middle" | "roof"; tone: number; lean: number };
type LandmarkLot = Lot & { type: LandmarkType; airEntry?: never };
type RaisedLot = (DistrictLot | LandmarkLot) & { raise: number };

const towerNames=["Башня с террасами","Круглая башня","Башня с двумя крыльями","Башня с аркадой","Ступенчатая башня","Башня с куполом"];
const storeyHeight=5.8;

const towerStyles=[
  {wall:[0x715249,0x846052,0x665d54,0x77705e], trim:0xff9b63, root:.46, neck:.79, warm:true},
  {wall:[0x7e6250,0x8e7561,0x6f685c,0x876052], trim:0xffac60, root:.57, neck:.87, warm:true},
  {wall:[0x626e72,0x7b7971,0x657376,0x7d625e], trim:0xff785c, root:.27, neck:.83, warm:true},
  {wall:[0x52798f,0x6f99ac,0x597384,0x637b96], trim:0x82e8ff, root:.30, neck:.73, warm:false},
  {wall:[0x9c8b73,0x78866f,0xa08c7b,0x859281], trim:0xffd095, root:.39, neck:.70, warm:true},
  {wall:[0x7e86a2,0x8b9eb1,0x6f8f9b,0x887f9b], trim:0xbadfff, root:.23, neck:.86, warm:false},
  {wall:[0xc3ac88,0x8ca4ab,0xaa9585,0xa0b2b5], trim:0xffd791, root:.31, neck:.81, warm:true}
];

function dressTower(add: AddBox,band: number,x: number,z: number,side: number,y: number,h: number,w: number,d: number,direction: number){
  const level=LEVELS[band],accent=towerStyles[band].trim;
  const face=x-side*(w/2+.35);
  const height=(f: number)=>y+direction*h*f;
  const diameter=Math.min(band>=4?8:12,h*.21,d*.18);
  if(diameter>=3) addExhaust(add,face+side*w*.018,height(.59),z+d*.27,diameter,diameter*.28,-side*Math.PI/2);
  if(band<2){
    for(const f of [.22,.69]){
      add(x,height(f),z,w*1.025,2.1,d*1.025,level.metal,MAT.steel);
      add(face,height(f)+1.4,z,.6,.44,d*.68,accent,MAT.light);
    }
  }else if(band===2){
    for(const s of [-1,1]){
      add(face+side*w*.034,height(.5),z+s*d*.13,w*.12,h*.78,d*.11,0x695652,MAT.steel,false,false,0,"oct");
      add(face+side*w*.034,height(.77),z+s*d*.13,w*.123,1.8,d*.115,accent,MAT.light,false,false,0,"oct");
    }
  }else if(band===3){
    for(const s of [-1,1]){
      add(face,height(.47+s*.041),z,.9,1.23,d*.87,accent,MAT.light);
    }
  }else if(band===4){
    for(const f of [.20,.47,.74]){
      add(face-side*1.35,height(f),z,4.2,1.5,d*.80,0x746e5a,MAT.deck);
      for(const s of [-1,1]) add(face-side*2.35,height(f)+1.26,z+s*d*.25,1.85,1.3,4.6,0x68805a,MAT.foliage);
    }
  }else{
    for(const s of [-1,1]){
      add(face+side*.8,height(.55),z+s*d*.18,2.5,h*.91,1.8,level.metal,MAT.steel);
      add(face-side*.53,height(.58),z+s*d*.18,.38,h*.74,.46,accent,MAT.light);
    }
  }
}

function districtBuilding(seed: string,cx: number,cz: number,band: number,sx: number,sz: number,shaft: Shaft | null): DistrictLot{
  const r=randomFor(seed,cx,cz,"tower-"+band+"/"+sx+"/"+sz);
  const kind=Math.floor(r()*towerNames.length);
  const technical=band===1 || band===2;
  const lower=band===0, nearShaft=shaft && sz<0 && !lower;
  const civic=band>=3 && !shaft;
  const width=r(),depth=r();
  const megablock=lower && sz===0;
  const broad=!lower && band<=3 && !shaft;
  const x=sx*(megablock?132:nearShaft?163:lower?lerp(107,136,r()):
    broad?lerp(132,139,r()):civic?lerp(107,153,r()):lerp(123,135,r()));
  const z=megablock?-12:nearShaft?shaft.z:sz*(broad?lerp(98,109,r()):civic?lerp(76,144,r()):lerp(99,123,r()));
  const w=megablock?lerp(140,153,width):lower?lerp(32,55,width):nearShaft?lerp(34,49,width):
    broad?Math.min(lerp(148,169,width),2*(211-Math.abs(x))):
    Math.min(lerp(technical?126:82,technical?153:133,width),2*(196-Math.abs(x)),2*(Math.abs(x)-(shaft?74:45)));
  const d=megablock?lerp(340,358,depth):lower?lerp(36,59,depth):nearShaft?lerp(52,93,depth):
    Math.min(lerp(broad?155:technical?133:80,broad?181:technical?179:141,depth),
      2*(197-Math.abs(z)),2*(Math.abs(z)-(shaft?39:19)));
  const edge=x-sx*w/2;
  const floors=megablock?12+Math.floor(r()*14):lower?1+Number(r()>.72):band===TOP?
    Math.round(lerp(19,116,r()**1.35))+(kind===1?24:0):Math.round(lerp(7,33,r()))+(kind===3?4:0);
  const id=cx+":"+cz+":"+band+":"+sx+":"+sz;
  const access=hash(seed+"/"+id+"/air-entry")%7;
  const airEntry=!lower && !technical && !nearShaft && floors>=8 && access<2?(access===0?"middle":"roof"):"";
  const forms=["Террасный каскад","Шпиль","Башня с аркой","Небесный павильон","Гранёная башня","Башня с куполом"];
  const title=(megablock?"Жилой мегаблок":lower?"Дом из обшивки":technical?(band===1?"Погрузочный цех":"Заводской корпус"):band>=3?forms[kind]:towerNames[kind])+" №"+(hash(seed+"/address/"+id)%900+100);
  return {id,x,z,w,d,edge,kind,floors,title,airEntry,type:-1,tone:Math.floor(r()*4), lean:lerp(-.15,.15,r())};
}

function buildIndustrialBlock(add: AddBox,band: number,b: DistrictLot,detailed: boolean){
  const level=LEVELS[band],side=Math.sign(b.x);
  const {x,z,w,d,edge,floors}=b,height=floors*storeyHeight;
  const wall=towerStyles[band].wall[b.tone],accent=level.light;
  add(x,-8,z,w,16,d,level.metal,MAT.concrete,true,true);
  add(edge+side*2,-.87,z,23,2,18.5,level.metal,MAT.deck,true,true,0,"",0,true);
  const residential=band===0;
  add(x,height*.32,z,w,height*.64,d,wall,residential?MAT.tower:MAT.panel,true,false,0,"industrialShell",
    0,false,null,residential?-storeyHeight:0);
  add(x,height*.80,z,w*.94,height*.34,d*.94,level.metal,residential?MAT.tower:MAT.steel,true,false,0,
    b.kind%2?"civicShell":"industrialShell",0,false,null,residential?-storeyHeight:0);
  for(const s of [-1,1]){
    const v=z+s*d*.30;
    add(x+side*w*.17,height*.62,v,w*.38,height*.76,d*.22,level.metal,MAT.steel,true,false,0,"tank");
    add(x+side*w*.17,height*1.01,v,w*.35,1.22,d*.20,accent,MAT.light,false,false,0,"oct");
    add(x-side*w*.22,height*.62,v,w*.64,3.8,d*.10,0x59666e,MAT.steel);
    add(edge+side*w*.11,height*.42,v,w*.25,height*.86,d*.16,0x4c5352,MAT.steel,false,false,0,"facadePier");
    if(detailed) add(edge-side*.7,height*.39,v,.91,height*.60,d*.07,accent,MAT.light);
  }
  add(edge-side*2.35,3.55,z,4.7,1.1,14.4,0x40525e,MAT.steel);
  add(edge-side*.22,1.6,z,.47,3.2,8.4,0x35434b,MAT.panel);
  add(edge-side*4.74,4,z,.22,.48,12.7,accent,MAT.light);
  if(detailed){
    const diameter=Math.min(23,w*.25,d*.23,height*.43);
    addExhaust(add,edge+side*w*.035,height*.38,z+d*.15,diameter,diameter*.25,-side*Math.PI/2);
    add(edge-side*4.81,5.25,z,.21,1.8,11,0xffffff,MAT.sign+12);
  }
}

type RegisterLink = (a: Lot,b: Lot,x: number,z0: number,z1: number,width: number,y: number)=>void;

function buildIndustrialLinks(add: AddBox,band: number,buildings: Lot[],detailed: boolean,link: RegisterLink){
  const level=LEVELS[band],accent=level.light;
  for(const s of [-1,1]){
    const lots=buildings.filter(b=>Math.sign(b.x)===s).sort((a,b)=>a.z-b.z);
    const [north,south]=lots;
    if(!south || north.type>=0 || south.type>=0) continue;
    const left=Math.max(Math.abs(north.edge),Math.abs(south.edge))+12;
    const right=Math.min(Math.abs(north.x)+north.w/2,Math.abs(south.x)+south.w/2,192)-3;
    if(right-left<14) continue;
    const x=s*(left+right)/2,w=right-left;
    const a=north.z+north.d/2-5,b=south.z-south.d/2+5,d=b-a;
    if(d<9) continue;
    const z=(a+b)/2;
    const h=21+Math.min(north.floors,south.floors)*.92;
    link(north,south,x,a,b,w,Math.floor(h*.55/storeyHeight)*storeyHeight);
    add(x,h*.5-2,z,w,h+4,d,level.wall,MAT.panel,true,true);
    add(x,h+6.03,z,w*.88,12,d*.94,level.metal,MAT.steel,true,false,0,band===1?"canopy":"vault");
    add(x,h*.72,z,w+.14,1.3,d+.13,level.metal,MAT.steel);
    if(detailed){
      add(s*(left-.43),h*.74,z,.67,.34,d*.94,accent,MAT.light);
      for(const row of [-1,1]){
        add(x,h+1.4,z+row*d*.24,w*.62,2.7,Math.min(11,d*.21),0x6a797e,MAT.steel,false,false,0,"propRibs");
        add(s*(left-.5),h*.39,z+row*d*.22,1.2,h*.43,Math.min(10,d*.18),0x788580,MAT.steel,false,false,0,"propRibs");
      }
    }
  }
}

function buildJoinedPodiums(add: AddBox,band: number,buildings: RaisedLot[],detailed: boolean,link: RegisterLink){
  const level=LEVELS[band],accent=towerStyles[band].trim;
  for(const s of [-1,1]){
    const [a,b]=buildings.filter(lot=>Math.sign(lot.x)===s).sort((a,b)=>a.z-b.z);
    if(!b || a.type!==-1 || b.type!==-1) continue;
    const z0=a.z+a.d*.40,z1=b.z-b.d*.40,d=z1-z0;
    const inside=Math.max(Math.abs(a.edge),Math.abs(b.edge))+10;
    const outside=Math.min(Math.abs(a.x)+a.w*.5,Math.abs(b.x)+b.w*.5,193)-2;
    const w=outside-inside;
    if(w<17 || d<32) continue;
    const x=s*(inside+outside)/2,z=(z0+z1)/2;
    const y=25+Math.min(a.raise,b.raise), h=band===4?20:14;
    const bottom=y-h/2,top=y+h/2;
    const floorY=bottom+(top-bottom-storeyHeight)/2;
    link(a,b,x,z0,z1,w,floorY);
    const color=towerStyles[band].wall[(a.tone+b.tone)%4];
    add(x,y,z,w,h,d,color,band===3?MAT.steel:MAT.glasswall,true,true,0,band<=4?"oct":"observatory");
    add(x,y-h*.28,z,w*.98,1.08,d*.97,accent,MAT.light,false,false,0,"oct");
    for(const f of [-.35,.35]){
      const foot=z+f*d,shellY=y-h/2;
      add(x+s*w*.24,shellY/2,foot,w*.34,shellY,Math.min(14,d*.16),level.wall,MAT.concrete,true,false,0,"blade");
      if(detailed) add(s*(inside-.35),y+1.15,foot,.68,2.1,d*.22,accent,MAT.light);
    }
  }
}

function buildTower(add: AddBox,band: number,b: DistrictLot,detailed: boolean,sections: NonNullable<Building["section"]>){
  const level=LEVELS[band],side=Math.sign(b.x);
  const {w,d,x,z,kind,floors}=b;
  const front=x-side*w/2;
  const style=towerStyles[band];
  const body=style.wall[b.tone],accent=style.trim;
  const windowHeight=style.warm?-storeyHeight:storeyHeight;
  const base=(y: number,h: number,width=w,depth=d)=>add(x,y,z,width,h,depth,level.metal,MAT.concrete,true,true);
  base(-9,18);
  if(!b.airEntry) add(front+side*3,-.87,z,23,2,19,level.metal,MAT.deck,true,true,0,"",0,true);
  const lobby=storeyHeight*2;
  sections.push({until:1,w:d,d:w});
  const frontWall=(d-12)/2;
  for(const s of [-1,1]){
    add(front+side*2,lobby/2,z+s*(6+frontWall/2),4,lobby,frontWall,body,MAT.glasswall,true);
    add(x,lobby/2,z+s*(d/2-2),w,lobby,4,level.metal,MAT.concrete,true);
  }
  add(x+side*(w/2-2),lobby/2,z,4,lobby,d-8,body,MAT.concrete,true);
  if(b.airEntry) add(front+side*2,lobby/2,z,4,lobby,12,body,MAT.steel,true);
  add(x,lobby-.65,z,w+1,1.3,d+1,level.metal,MAT.steel,true);
  const stack=(bottom: number,top: number,width: number,depth: number,shape="",dx=0,dz=0,paint=body,mat=MAT.tower)=>{
    if(top<=bottom) return;
    if(kind!==2 || b.airEntry || band<3 || dz>0){
      sections.push({until:Math.round(top/storeyHeight)-1,w:depth,d:width,x:side*dz,z:-side*dx});
    }
    add(x+dx,(bottom+top)/2,z+dz,width,top-bottom,depth,paint,mat,true,true,0,shape,0,false,null,windowHeight);
  };
  const top=floors*storeyHeight;
  const split=(f: number)=>Math.round(floors*f)*storeyHeight;
  if(b.airEntry){
    stack(lobby,split(.72),w,d*.91,"civicShell");
    stack(split(.72),top,w*.62,d*.68,"towerShoulder",0,0,style.wall[(b.tone+1)%4],MAT.glasswall);
    const middle=top*.58;
    add(x+side*w*.39,middle,z,w*.23,top*.76,d*.43,body,MAT.steel,false,false,0,"blade",side*.19);
    if(detailed){
      add(x+side*w*.496,middle,z,.42,top*.61,d*.18,accent,MAT.light);
      if(b.airEntry==="middle"){
        add(x,top+22,z,w*.32,45,d*.38,body,MAT.steel,true,false,0,"spireCrown");
        add(x,top+44,z,1.3,1.6,1.3,accent,MAT.light);
      }
    }
    return;
  }
  if(band===1){
    stack(lobby,split(.68),w,d,kind%2?"":"oct");
    stack(split(.68),top,w*.72,d*.81,"towerShoulder");
  }else if(band===2){
    stack(lobby,split(.72),w*.88,d*.92,"rotunda");
    stack(split(.72),top,w*.56,d*.61,"rotunda");
  }else if(kind===0){
    if(band===TOP){
      stack(lobby,split(.55),w,d,"ridgeCascadeBase");
      stack(split(.55),split(.79),w*.82,d*.82,"ridgeCascadeShoulder",0,0,body,MAT.glasswall);
      stack(split(.79),top,w*.62,d*.62,"ridgeCascadeUpper",0,0,style.wall[(b.tone+1)%4]);
    }else{
      stack(lobby,split(.55),w,d,"industrialShell");
      stack(split(.55),split(.79),w*.81,d*.86,"towerShoulder",side*w*.045,0,body,MAT.glasswall);
      stack(split(.79),top,w*.59,d*.62,"civicShell",side*w*.095,0,style.wall[(b.tone+1)%4]);
    }
  }else if(kind===1){
    stack(lobby,split(.76),w*.96,d*.96,"civicShell",0,0,body,MAT.glasswall);
    stack(split(.76),top,w*.73,d*.70,"spireCrown");
  }else if(kind===2){
    for(const s of [-1,1]){
      const high=s>0?top:split(.76);
      stack(lobby,high,w*.93,d*(band===TOP?.44:.405),band===TOP?"ridgeTowerWing":"facadePier",0,s*d*.255);
    }
    if(band===TOP){
      stack(lobby,split(.76),w*.60,d*.30,"oct",0,0,body,MAT.glasswall);
      sections.splice(1,0,{until:Math.round(floors*.76)-1,w:d*.89,d:w*.60});
    }
    const deck=split(.43);
    add(x,deck-.59,z,w*.55,4.2,d*.83,level.metal,MAT.steel,true);
    if(band>=3) add(x,split(.76)+17,z,w*.20,42,d*.64,body,MAT.steel,false,false,Math.PI/2,"crownArch");
  }else if(kind===3){
    stack(lobby,split(.44),w*.87,d*.86,band===TOP?"ridgePavilionBase":"facadePier",0,0,body,MAT.glasswall);
    stack(split(.44),top,w*(band===TOP?.87:.95),d*.86,band===TOP?"ridgePavilionUpper":"civicShell",0,0,body,MAT.tower);
    for(const s of [-1,1]){
      add(x,lobby+5,z+s*d*.38,w+2,1.4,d*.16,level.metal,MAT.steel,true);
    }
  }else if(kind===4){
    stack(lobby,split(.42),w,d,"oct");
    stack(split(.42),split(.72),w*.78,d*.75,"oct",side*w*.035);
    stack(split(.72),top,w*.57,d*.56,"spireCrown",side*w*.06);
    if(band>=3) for(const offset of [-1,1]){
      add(x+side*w*.29,split(.55),z+offset*d*.31,w*.20,top*.72,d*.13,style.wall[(b.tone+1)%4],MAT.steel,false,false,0,"blade",offset*.19);
    }
  }else{
    stack(lobby,split(.74),w*.91,d*.95,"civicShell",0,0,body,MAT.glasswall);
    stack(split(.74),top,w*.87,d*.91,"vault",0,0,body,MAT.tower);
  }
  if(band>=3){
    const tier=split(kind===2?.62:.49);
    for(const offset of kind===2?[-.25,.25]:[-.31,-.14,.14,.31]){
      const zOffset=d*offset;
      add(front+side*w*.135,(lobby+tier)/2,z+zOffset,w*.26,Math.max(3,tier-lobby),d*.055,
        level.metal,MAT.steel,false,false,0,"facadePier");
      if(detailed) add(front+side*w*.002,(lobby+tier)/2,z+zOffset,.42,Math.max(2,(tier-lobby)*.59),
        Math.min(1.3,d*.028),accent,MAT.light);
    }
  }
  if(!detailed) return;
  for(const s of [-1,1]){
    add(front+side*.37,2.77,z+s*6.66,1.58,5.55,1.15,level.metal,MAT.steel,false,false,0,"oct");
    add(front-side*.45,2.18,z+s*5.7,.76,4.3,.52,accent,MAT.light);
  }
  add(front+side*.37,5.62,z,1.58,1.12,14.4,level.metal,MAT.steel,false,false,Math.PI/2,"bulkhead");
  add(front-side*2.7,lobby*.59,z,7,1.5,16,level.metal,MAT.steel);
  add(front-side*6.28,lobby*.57,z,.31,.3,15.8,accent,MAT.light);
  add(front-side*6.48,lobby*.78,z,.24,2.5,11,0xffffff,MAT.sign+12);
  const roofX=band>=3 && band<TOP && kind===0?x+side*w*.095:band>=3 && kind===4?x+side*w*.06:x;
  const roofZ=band>=3 && kind===2?z+d*.255:z;
  if(band===1){
    dressTower(add,band,x,z,side,lobby,Math.max(4,split(.68)-lobby),w,d,1);
    add(x,top+2.6,z,w*.54,5.2,d*.58,body,MAT.steel);
  }else if(band===2){
    dressTower(add,band,x,z,side,lobby,Math.max(4,split(.72)-lobby),w*.88,d*.92,1);
    add(x,top+6.6,z,w*.26,13.2,d*.29,0x655c60,MAT.steel,true,true,0,"tank");
    add(x,top+12.9,z,w*.26,.6,d*.29,accent,MAT.light,false,false,0,"oct");
  }else if(band===3){
    const lowerW=[1,.96,.93,.87,1,.91][kind]*w;
    const lowerD=[1,.96,.405,.86,1,.95][kind]*d;
    dressTower(add,band,x,kind===2?z+d*.255:z,side,lobby,Math.max(6,split(.41)-lobby),lowerW,lowerD,1);
  }else if(band===4){
    dressTower(add,band,x,z,side,lobby,Math.max(4,split(.41)-lobby),w,d,1);
    if(split(.72)>split(.41)) dressTower(add,band,x,z,side,split(.41),split(.72)-split(.41),w*.80,d*.78,1);
  }else if(band===TOP && (kind===1 || kind===4)){
    add(roofX,top+.34,roofZ,.48,.68,.48,accent,MAT.light);
  }else{
    const crownBase=kind===5?top-(top-split(.74))*.25:top;
    const crown=band===TOP?Math.min(58,26+top*.055):23;
    add(roofX,crownBase+crown/2,roofZ,w*.38,crown,d*.31,style.wall[(b.tone+1)%4],MAT.steel,true,true,0,kind===5?"vault":"spireCrown");
    const capDepth=d*.31*(kind===5?.28:.09),beaconWidth=Math.min(.48,capDepth*.24);
    add(roofX,crownBase+crown+.34,roofZ+capDepth*.29,beaconWidth,.68,beaconWidth,accent,MAT.light);
  }
  const balconyLevel=split(.55);
  if((band===3 || band>=5) && kind===0 && balconyLevel>lobby){
    const deckX=front+side*4;
    add(deckX,balconyLevel-.85,z,16,2.3,d*.7,level.metal,MAT.steel,true,true);
    add(front-side*4.12,balconyLevel+.60,z,.36,1.3,d*.7,0x8ca9a8,MAT.glass);
    for(const zOff of [-d*.26,0,d*.26]) add(deckX,balconyLevel-3,z+zOff,12,4,1.4,body,MAT.steel,false,false,0,"flare");
    add(x-side*3,balconyLevel+2,z,4,4,7,0x536e75,MAT.steel);
    add(x-side*5.07,balconyLevel+2.6,z,.11,.44,5.6,accent,MAT.light);
  }
}

function buildShack(add: AddBox,b: DistrictLot,detailed: boolean){
  const {x,z,w,d,edge,floors,lean}=b,side=Math.sign(x);
  const colors=[0x756156,0x584e4d,0x767462,0x675252];
  const tint=colors[b.tone],height=floors*4.3;
  add(x,-6,z,w,12,d,0x574b42,MAT.concrete,true,true);
  add(edge+side*2,-.92,z,20,2,16,0x837057,MAT.grating,true,true,0,"",0,true);
  add(x+side*w*.27,height/2,z,w*.43,height,d-.6,tint,MAT.steel,true,false,0,"canopy",lean*.35);
  for(const s of [-1,1]){
    add(x,height/2,z+s*(d/2-1),w,height,1.9,colors[(b.tone+1)%4],MAT.steel,true);
    add(edge+side*.7,height/2,z+s*(d/4+2),1.4,height,d/2-4,tint,MAT.steel,true);
    if(detailed){
      add(edge-side*.15,height*.49,z+s*d*.25,.27,2.2,5.6,0x463d36,MAT.glass);
      add(edge-side*.33,height*.63,z+s*d*.25,.26,.23,4.6,0xffa45f,MAT.light);
    }
  }
  add(x+side*.8,height,z,w+2.7,1.35,d+2.3,tint,MAT.steel,true,true,lean,"industrialShell",lean);
  add(x+side*w*.18,height+2.4,z,w*.60,4.2,d*.74,colors[(b.tone+1)%4],MAT.steel,false,false,0,"industrialShell");
  add(edge-side*1.6,2.48,z,.54,.27,5,0xdc8661,MAT.light);
  if(detailed){
    addExhaust(add,x+side*w*.18,height+2.1,z+d*.36,2.4,.74);
    add(x+side*w*.31,height+1.6,z-d*.32,1.5,3.8,1.5,0x514b44,MAT.steel);
    add(x+side*w*.31,height+3.46,z-d*.32,1.94,.37,1.96,0x8c8070,MAT.steel);
  }
}

function buildCamp(add: AddBox,plan: ConcoursePlan,home: boolean,detailed: boolean){
  if(!detailed || plan.complex) return [];
  const {dock}=plan;
  const camp={x:dock.x,z:dock.z-16};
  if(!home) camp.z=dock.z-11;
  const {x,z}=camp;
  const side=home?-1:1;
  const yardX=x+side*40,yardZ=dock.z+13;
  add(yardX,-1.62,yardZ,30,3.4,32,0x51474a,MAT.deck,true,true,0,"",0,true);
  add(yardX,-4.76,yardZ,25,3,28,0x453e40,MAT.steel);
  for(const [dx,dz,angle,tint] of [[-8,8,.18,0x726050],[1,8,-.13,0x594e51],[10,-7,.16,0x6a6958]]){
    const shedX=yardX+dx,shedZ=yardZ+dz;
    add(shedX,.19,shedZ,8.0,.14,7.6,0x65574c,MAT.grating);
    const roof=3.0+Math.abs(dx)*.075;
    add(shedX,roof,shedZ,8.8,.74,8.05,tint,MAT.steel,false,false,angle,"canopy",angle*.35);
    add(shedX,1.36,shedZ+3.26,7.9,2.7,.45,tint,MAT.steel,false,false,angle);
    for(const off of [-3.6,3.6]) add(shedX+off,1.53,shedZ-3.1,.33,3.02,.37,0x544d46,MAT.steel,false,false,angle);
    add(shedX,2.63,shedZ-3.28,5.9,.18,.18,0xe68c54,MAT.light);
    add(shedX-2,.66,shedZ,2.3,1.3,2.6,0x786355,MAT.steel,false,false,.35,"propCargo");
  }
  const addTent=(dx: number,dz: number,angle: number,tint: number)=>{
    add(x+dx,1.54,z+dz,5.8,2.6,5.3,tint,MAT.steel,false,false,angle,"tent");
    add(x+dx,2.7,z+dz,.22,.21,5.9,0x786e62,MAT.concrete,false,false,angle);
    add(x+dx,.18,z+dz,6.1,.12,5.9,0x483e40,MAT.grating,false,false,angle);
  };
  const xOff=home?22:14;
  addTent(-xOff,-3,-.31,0x6a565a);
  addTent(-xOff,7,.21,0x736751);
  addTent(xOff,4,-.14,0x545e59);
  for(const dx of [-11,12]){
    add(x+dx,.46,z,3.3,.59,3.3,0x574a46,MAT.concrete,false,false,0,"oct");
    add(x+dx,.81,z,1.7,.38,1.39,0xd3653d,MAT.light,false,false,.35,"oct");
  }
  for(const [dx,dz] of [[-13,5],[15,6],[-17,-4]]){
    add(x+dx,.24,z+dz,1.1,.19,2.7,0x56434a,MAT.grating,false,false,.32);
  }
  // Fire and resting residents are animated independently of the district geometry.
  return [{x:x-11,z,y:0},{x:x+12,z,y:0}];
}

export {
  storeyHeight, towerStyles, dressTower, districtBuilding, buildIndustrialBlock,
  buildIndustrialLinks, buildJoinedPodiums, buildTower, buildShack, buildCamp,
};
export type { DistrictLot, LandmarkLot, LandmarkType, RaisedLot };
