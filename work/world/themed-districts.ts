import { addTerrace, buildConcourse, buildGrade, buildRaisedStreet } from "./concourses.ts";
import { atriumCell } from "./structure.ts";
import { LEVELS, SIZE } from "./world-constants.ts";
import { MAT, SITES, hash, lerp, randomFor, shaftIn } from "./world.ts";

import type {
  AddBox, AttachBuilding, DistrictProgram, HorizontalPoint, LandingPad, Place, Position, PowerTerminal,
  ThemeDock, ThemedLevel,
} from "./world-types.ts";

function buildThemedDistrict(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,theme: Exclude<ThemedLevel, {district: DistrictProgram}>,core: HorizontalPoint | null,y: number,detailed: boolean,docks: ThemeDock[],power: PowerTerminal[],places: Place[]){
  if(theme.id==="megablocks") return buildMegablock(add,attach,seed,cx,cz,theme,core,y,detailed,docks,places);
  const r=randomFor(seed,cx,cz,theme.id);
  const sx=core && core.z>0?-Math.sign(core.x):r()<.5?-1:1;
  const x=sx*127,z=111,face=x-sx*46;
  const variant=Math.floor(r()*3);
  const type=theme.type??{recycling:8,prison:9,power:10,leisure:11+variant}[theme.id];
  const title=SITES[type].name, accent=theme.color;
  const wall=theme.wall??{recycling:0x575e4f,prison:0x535360,power:0x495d74,leisure:0x78556a}[theme.id];
  const dock={x:0,z:30,w:72,d:56};
  const porch={x:face-sx*5,z,w:25,d:30};
  const dx=porch.x-dock.x,dz=porch.z-dock.z,length=Math.hypot(dx,dz),ux=dx/length,uz=dz/length;
  const a={x:dock.x+ux*23,z:dock.z+uz*23},b={x:porch.x-ux*5,z:porch.z-uz*5};
  const bridge={a,b,dx:ux,dz:uz,length:length-28,width:15,railStart:18,railEnd:10};
  const raised: AddBox=(x,h,z,...params)=>add(x,y+h,z,...params);
  addTerrace(add,sx*56,65,y-8.5,y-.23,162,136,wall);
  addTerrace(add,x+sx*24,z,y-8.2,y+5.4,80,104,wall);
  buildConcourse(raised,theme.band,{dock,segments:[bridge],joints:[porch]},detailed);
  const walkX=sx*70.5;
  buildGrade(raised,{x:walkX,z:184,y:-8},{x:walkX,z:135,y:0},10,wall,accent,detailed);
  raised(walkX,-.66,122,10,1.58,27,wall,MAT.deck,true,true,0,"",0,true);
  const upper=5.8,outerX=sx*58.8;
  buildRaisedStreet(raised,sx*65,118.4,23.2,12.4,.116,-8,wall,accent,detailed);
  buildGrade(raised,{x:outerX,z:124,y:0},{x:outerX,z:165,y:upper},6.6,wall,accent,detailed);
  buildRaisedStreet(raised,sx*64.5,169.7,20.7,9.8,upper+.14,4.1,wall,accent,detailed);
  for(const x of [55.2,75.8]){
    const h=12.3;
    raised(sx*x,h/2-8,169.7,1.3,h,1.7,wall,MAT.steel,true);
  }
  buildRaisedStreet(raised,walkX,138.5,10.6,62.2,upper+.14,2.4,wall,accent,detailed);
  buildRaisedStreet(raised,sx*75,111,18.6,15,upper+.168,1.1,wall,accent,detailed);
  raised(0,-2.62,55,80,5.1,42,wall,MAT.steel,true,true,0,"oct",0,true);
  raised(-sx*36,.9,67,1.3,1.8,14,wall,MAT.steel,true);
  if(detailed) raised(-sx*36,1.88,67,1.1,.16,13.8,accent,MAT.light);
  const id=cx+":"+cz+":"+theme.id;
  const worldX=cx*SIZE,worldZ=cz*SIZE,worldY=LEVELS[theme.band].y+y+.14;
  docks.push({x:worldX+dock.x,y:worldY,z:worldZ+dock.z,w:dock.w,d:dock.d,theme:theme.id,yaw:Math.atan2(-dx,-dz)});
  places.push({id,x:worldX+face-sx*3,y:worldY,z:worldZ+z,level:theme.band,type,title,w:93,d:91,cx:worldX+x,cz:worldZ+z});
  const pad={x:porch.x,y:y+.14,z,w:porch.w,d:porch.d};
  const doors=[{x:face-sx*2.7,y:y+.14,z,floor:0},
    {x:face-sx*2.7,y:y+upper+.168,z,floor:1,walkIn:true,pad:{x:walkX,y:y+upper+.168,z:118,w:7,d:10}}];
  attach({id,title,x:face-sx*2.7,y:y+.14,z,centerX:x,centerZ:z,heading:-sx*Math.PI/2,
    floors:3,floorHeight:upper,w:84,d:86,type,pad,doors,walkIn:true},build=>{
    const put: AddBox=(u,h,v,...params)=>build(x+sx*u,y+h,z+v,...params);
    put(0,-5,0,92,10,89,wall,MAT.steel,true,true);
    put(0,8.35,0,92,16.3,89,wall,MAT.glasswall,true,false,0,"civicShell");
    put(-45,2.4,0,2.6,4.6,12,0x26343e,MAT.steel);
    put(-46.4,4.9,0,.4,.46,13,accent,MAT.light);
    put(-45,upper+2.28,0,2.6,4.6,9,0x334a54,MAT.steel);
    put(-46.6,upper+4.75,0,.45,.50,10,accent,MAT.light);
    if(theme.band<=2){
      const size=[174,122,183][theme.band];
      put(21,46+size*.28,12,53,size*.57,58,wall,MAT.panel,true,false,0,"flare");
      put(21,46+size*.69,12,37,size*.32,44,0x5b6971,MAT.panel,true,false,0,"oct");
      put(21,46+size*.57,12,42,2.55,49,accent,MAT.light,false,false,0,"octRim");
    }
    if(theme.id==="water"){
      for(const s of [-1,1]){
        put(11,26,s*24,47,38,43,wall,MAT.steel,true,true,0,"tank");
        put(11,44.7,s*24,39,.63,38,accent,MAT.light,false,false,0,"rotunda");
      }
      put(-18,20,0,13,7,78,0x597c82,MAT.steel,true);
    }else if(theme.id==="freight"){
      for(const s of [-1,1]){
        put(15,35,s*33,18,70,12,wall,MAT.steel,true,false,0,"blade");
        put(10,58,s*33,72,5,9,0xac7754,MAT.steel);
      }
      put(35,67,0,6,9,78,accent,MAT.steel,true);
      for(let i=0;i<5;i++) put(-18,22+i*1.7,-28+i*14,40,4.7,12,i%2?0x9a6f60:0x7d7a69,MAT.steel);
    }else if(theme.id==="exchange"){
      for(const v of [-27,0,27]){
        put(-6,26,v,86,8,24,wall,MAT.steel,true,true,0,"canopy");
        put(-48,26,v,.6,1.3,18,v===0?accent:0xe697a7,MAT.light);
      }
      put(19,43,0,46,43,72,wall,MAT.glasswall,true,false,0,"blade");
    }else if(theme.id==="gardens"){
      put(4,30,0,102,34,93,0x728a76,MAT.glass,true,true,0,"observatory");
      put(4,20,0,102.4,1.3,93.4,accent,MAT.light,false,false,0,"rotunda");
      for(const v of [-33,0,33]){
        put(24,52,v,22,17,21,0x759569,MAT.foliage,false,false,0,"vault");
        put(24,42,v,25,4,24,wall,MAT.steel);
      }
    }else if(theme.id==="observatory"){
      put(12,43,0,77,65,58,wall,MAT.tower,true,false,0,"spire");
      put(0,40,0,116,17,105,0x75889f,MAT.steel,true,true,0,"observatory");
      put(0,39,0,117,1.4,106,accent,MAT.light,false,false,0,"rotunda");
      put(12,77,0,30,22,28,0x65768d,MAT.steel,true,false,0,"vault");
      put(12,99,0,1.3,29,1.2,accent,MAT.light);
    }else if(theme.id==="leisure"){
      put(0,28,0,112,30,96,wall,MAT.steel,true,true,0,"observatory");
      put(0,29,0,112.3,1.45,96.3,accent,MAT.light,false,false,0,"rotunda");
      put(8,51,0,43,30,57,wall,MAT.steel,true,false,0,variant===0?"spire":"blade");
      put(-31,36,0,11,45,73,0x5a4a64,MAT.steel,false,false,Math.PI/2,"crownArch");
    }else if(theme.id==="prison"){
      put(0,38,0,90,44,86,0x4a4b55,MAT.steel,true,true,0,"blade");
      put(0,17.4,0,94,1.8,91,accent,MAT.light);
      for(const s of [-1,1]){
        put(-34,28,s*35,12,55,14,wall,MAT.steel,true,false,0,"blade");
        put(-39,50,s*35,.36,.68,9.8,accent,MAT.light);
      }
    }else if(theme.id==="power"){
      put(8,41,0,78,50,73,wall,MAT.steel,true,true,0,"flare");
      put(8,72,0,61,15,53,0x5b789a,MAT.steel,true,true,0,"observatory");
      put(8,79.8,0,39,2.4,35,accent,MAT.light,false,false,0,"rotunda");
      for(const s of [-1,1]) put(10,88,s*31,12,143,10,wall,MAT.steel,true,false,0,"blade");
      put(8,141,0,75,18,72,wall,MAT.steel,true,false,0,"flare",Math.PI);
      put(8,130.3,0,32,2.6,32,0xc0adfa,MAT.light,false,false,0,"rotunda");
      power.push({x:worldX+x+sx*8,y:worldY+81,z:worldZ+z,height:47,id});
    }else{
      for(const s of [-1,1]){
        put(11,26,s*23,47,30,40,wall,MAT.steel,true,true,0,"tank");
        put(11,41.4,s*23,31,1.4,25,accent,MAT.light,false,false,0,"oct");
      }
      put(-17,22,0,13,16,76,0x676650,MAT.steel,true);
    }
    if(detailed) for(const offset of [-28,28]){
      put(-43,11,offset,.48,.7,9,accent,MAT.light);
    }
  });
  return sx;
}

function buildMegablock(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,theme: Extract<ThemedLevel, {id: "megablocks"}>,core: HorizontalPoint | null,y: number,detailed: boolean,docks: ThemeDock[],places: Place[]){
  const r=randomFor(seed,cx,cz,theme.id);
  const sx=core && core.z>0?-Math.sign(core.x):r()<.5?-1:1;
  const wall=theme.wall,slab=0x5d6771,accent=theme.color;
  const id=cx+":"+cz+":"+theme.id,title=SITES[18].name;
  const ox=cx*SIZE,oz=cz*SIZE,elevation=LEVELS[theme.band].y+y+.14;
  const rise=8.4,face=56,center=136,frontZ=94;
  const tiers=[
    {bottom:0,top:81,w:160,d:174},
    {bottom:79.5,top:173.5,w:148,d:153},
    {bottom:173.5,top:225.5,w:130,d:132},
  ];
  const floors=Math.ceil(tiers[2].top/rise);
  const section=tiers.map(({top,w,d})=>({until:Math.min(floors,Math.round(top/rise))-1,w:d,d:w}));
  const pier={x:0,z:30,w:72,d:56};
  docks.push({x:ox,y:elevation,z:oz+pier.z,w:pier.w,d:pier.d,theme:theme.id,yaw:Math.PI});
  places.push({id,x:ox+sx*(face-4),y:elevation,z:oz+frontZ,level:theme.band,type:18,title,w:tiers[0].w,d:tiers[0].d,cx:ox+sx*center,cz:oz+frontZ});
  const put: AddBox=(u,h,z,...params)=>add(sx*u,y+h,z,...params);
  buildConcourse((x,h,z,...params)=>add(x,y+h,z,...params),theme.band,{dock:pier,segments:[],joints:[]},detailed);
  const street=(u: number,z: number,w: number,d: number,h: number)=>put(u,h-1.6,z,w,3.2,d,slab,MAT.deck,true,true,0,"",0,true);
  street(0,77,32,49,.14);
  street(26,frontZ,58,25,.14);
  const grade=(u: number,z: number,v: number,end: number,from: number,to: number,w: number)=>buildGrade((x,h,z,...params)=>add(x,y+h,z,...params),
    {x:u*sx,z,y:from},{x:v*sx,z:end,y:to},w,slab,accent,detailed);
  grade(0,103,0,195,.0,rise*2,11);
  street(-44,204,107,18,rise*2+.14);
  street(-44,204,46,29,rise*2+.17);
  street(-58,frontZ,47,38,rise*4+.17);
  street(12,204,21,19,rise*2+.14);
  street(13.45,149,10,101,rise*2+.14);
  street(32,frontZ,46,31,rise*2+.14);
  grade(-89,195,-89,107,rise*2,rise*4,11);
  street(-20.5,frontZ,157,26,rise*4+.14);
  street(-51,64,70,25,rise*4+.14);
  const link=(x: number,z: number)=>!shaftIn(seed,x,z) && !atriumCell(seed,x,z,theme.band,theme.index)
    && hash(seed+"/megablock-street/"+x+"/"+z)%5<3;
  const bend=hash(seed+"/megablock-bend/"+cx+"/"+cz)%2===0?-1:1;
  const join=(ax: number,az: number,bx: number,bz: number,h: number)=>{
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
    add((ax+bx)/2,y+h-.84,(az+bz)/2,11,1.96,length+1.6,slab,MAT.deck,true,true,angle,"",0,true);
    if(detailed) for(const side of [-1,1]){
      const x=(ax+bx)/2+side*dz/length*5.25;
      const z=(az+bz)/2-side*dx/length*5.25;
      add(x,y+h+1.02,z,.39,1.76,length-.8,wall,MAT.steel,false,false,angle);
      add(x,y+h+1.96,z,.17,.22,length-1.1,accent,MAT.light,false,false,angle);
    }
  };
  if(link(cx,cz+1)) add(0,y+rise*2-.84,212,11,1.96,16,slab,MAT.deck,true,true,0,"",0,true);
  if(link(cx,cz) && !atriumCell(seed,cx,cz-1,theme.band,theme.index)){
    const offset=bend*(32+hash(seed+"/"+cx+":"+cz)%18);
    join(0,-220,0,-169,rise*2);
    join(0,-169,offset,-111,rise*2);
    join(offset,-111,offset,-85,rise*2);
    buildGrade((x,h,z,...params)=>add(x,y+h,z,...params),
      {x:offset,z:-85,y:rise*2},{x:0,z:7,y:0},11,slab,accent,detailed);
  }
  for(const [u,z,w,d,h] of [[-45,203,73,4,16.8],[-54,95,60,6,33.6],[14,145,5,55,16.8]]){
    put(u,h*.49-1,z,w,h*.98,d,wall,MAT.steel,false,false,0,"flare");
    if(detailed) put(u,h+.11,z-7,w*.90,.18,.39,accent,MAT.light);
  }
  if(detailed){
    for(const z of [116,142,171]) put(17,17.4,z,.3,.22,6,accent,MAT.light);
    for(const u of [-63,-43,-24]) put(u,34.4,110,5,1.3,1.9,wall,MAT.steel,true);
  }
  const pad={x:0,y:y+.14,z:pier.z,w:pier.w,d:pier.d};
  const padLevels: [number, LandingPad][]=[[0,pad],[2,{x:-sx*44,y:y+rise*2+.14,z:204,w:40,d:24}],[4,{x:-sx*58,y:y+rise*4+.14,z:frontZ,w:42,d:32}]];
  const doors=padLevels.map(([floor,landing])=>({x:sx*(face-4),y:y+floor*rise+.14,z:frontZ,floor,pad:landing}));
  for(const [floor,landing] of padLevels.slice(1)){
    docks.push({...landing,x:ox+landing.x,y:elevation+floor*rise,z:oz+landing.z,deckTower:true});
    for(const side of [-1,1]){
      add(landing.x+side*9.5,landing.y+.075,landing.z,.38,.14,18,accent,MAT.light);
      add(landing.x,landing.y+.076,landing.z+side*8.8,18,.14,.40,accent,MAT.light);
    }
  }
  attach({id,title,x:doors[0].x,y:y+.14,z:frontZ,centerX:sx*center,centerZ:frontZ,heading:-sx*Math.PI/2,
    floors,floorHeight:rise,w:tiers[0].d,d:tiers[0].w,large:true,type:18,pad,doors,walkIn:true,
    section},build=>{
    const mass: AddBox=(u,h,z,...params)=>build(sx*u,y+h,z,...params);
    for(const [index,{bottom,top,w,d}] of tiers.entries()){
      mass(center,(bottom+top)/2,frontZ,w,top-bottom,d,[wall,0x766d75,0x665d6c][index],
        index===2?MAT.glasswall:MAT.tower,true,false,0,["industrialShell","civicShell","oct"][index],0,false,null,index===2?0:-rise);
    }
    for(const [z,u] of [[27,175],[142,165],[164,98]]){
      const size=34+r()*18,tower=142+r()*95;
      mass(u,tower*.5,z,size,tower,39,0x827279,MAT.tower,true,false,0,"oct",0,false,null,-rise);
      mass(u,tower+9,z,size*.88,19,40,wall,MAT.steel,true,false,0,"vault");
    }
    for(const [h,w] of [[62,157],[112,159],[157,153],[209,148]]){
      mass(center,h,frontZ,w,4.2,178,slab,MAT.steel,true,true,0,"oct");
      mass(center,h+1.86,frontZ,w+.35,.62,178.5,accent,MAT.light,false,false,0,"oct");
    }
    for(const floor of [0,2,4]){
      const at=floor*rise;
      mass(face-1.2,at+3.45,frontZ,5.1,7.1,15,slab,MAT.steel);
      mass(face-3.85,at+6.85,frontZ,.45,.53,15.2,accent,MAT.light);
      if(detailed) mass(face-3.95,at+4.23,frontZ,.21,2.4,11,0xffffff,MAT.sign+12);
    }
    if(detailed) for(const [h,z] of [[27,33],[43,55],[86,152],[112,59],[159,132]]){
      mass(face+9,h,z,17,9.4,22,0x987971,MAT.glasswall,false,false,0,"oct");
      mass(face+.7,h-4.1,z,.28,.44,22,accent,MAT.light);
    }
  });
  return sx;
}

function activePowerBolts(p: Position,time: number,sectors: ReadonlyMap<string, {powerTerminals?: PowerTerminal[]}>){
  const bolts=[],tick=Math.floor(time*15);
  for(const sector of sectors.values()) for(const source of sector.powerTerminals??[]){
    const {x,y,z,height,id}=source;
    if(Math.hypot(p.x-x,p.y-y,p.z-z)>960) continue;
    const r=randomFor(id,tick,0,"bolt");
    for(let arc=0;arc<2;arc++){
      let a={x:x+(arc?7:-6),y,z:z+(arc?3:-4)};
      for(let i=1;i<=7;i++){
        const spread=i===7?0:arc?12:19;
        const b={x:x+(arc?7:-6)+lerp(-spread,spread,r()),y:y+height*i/7,z:z+(arc?3:-4)+lerp(-spread,spread,r())};
        const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
        bolts.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,h:Math.hypot(dx,dy,dz)+.5,
          yaw:Math.atan2(-dz,dx),roll:-Math.atan2(Math.hypot(dx,dz),dy),color:arc?0x9dabff:0xdcf8ff});
        a=b;
      }
    }
  }
  return bolts;
}

export { buildThemedDistrict, activePowerBolts };
