import { buildConcourse, buildGrade } from "./concourses.ts";
import { OCT_DIAGONAL, OCT_EDGE } from "./geometry.ts";
import { groundStreetInset, namedStreetZ, sectorRoad } from "./layout.ts";
import type { ConcoursePlan } from "./layout.ts";
import { LEVELS, SHAFT_WALL_RADIUS, SIZE } from "./world-constants.ts";
import { MAT, SITES, SURFACE_DECK, randomFor } from "./world.ts";
import type {
  AddBox, AttachBuilding, BuildingProgram, DistrictProgram, DistrictStreet, HorizontalPoint,
  LandingPad, Place, Position, Shaft, ThemeDock, ThemedLevel,
} from "./world-types.ts";

const cityPrograms={
  buried:["Старая мастерская","Жилые ниши","Служебное укрытие"],
  service:["Насосный зал","Кабельная галерея","Дежурная"],
  repair:["Ремонтный ангар","Склад деталей","Диспетчерская"],
  closed:["Пропускной зал","Дежурная сектора","Жилые помещения"],
  market:["Крытый рынок","Торговая галерея","Склад"],
  canyon:["Посадочный холл","Галерея над каньоном","Грузовая служба"],
  housing:["Жилой вестибюль","Квартиры","Прачечная"],
  diplomatic:["Прихожая","Дипломатическая гостиная","Служебное крыло"],
  civic:["Парадный холл","Зал приёма","Кабинеты"],
  factory:["Главный цех","Галерея управления","Раздевалки"]
};

function districtSpan(add: AddBox,a: Position,b: Position,w: number,floor: number,rail: number,light: number,detailed: boolean,guard=true){
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  if(length<.1) return;
  if(a.y!==b.y){
    buildGrade(add,a,b,w,floor,light,detailed);
    return;
  }
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2,y=a.y,angle=Math.atan2(dx,dz);
  add(x,y-.88,z,w,1.76,length+1.1,floor,MAT.steel,true,true,angle,"bridgeKeel",0,true);
  add(x,y+.014,z,w-.58,.026,length,rail,MAT.grating,false,false,angle);
  if(!guard || length<9) return;
  for(const s of [-1,1]){
    const f=s*(w/2-.23);
    add(x+f*dz/length,y+.57,z-f*dx/length,.34,1.14,length-7,rail,MAT.steel,true,false,angle);
    if(detailed) add(x+f*dz/length,y+1.18,z-f*dx/length,.17,.14,length-7.22,light,MAT.light,false,false,angle);
  }
}

const publicSquare={z:93,w:106,d:82};
function publicSquareRamp(plan: Pick<ConcoursePlan, "dock">){
  const {z,w,d}=publicSquare;
  const x=Math.min(-29,plan.dock.x-29),center=plan.dock.x+5;
  const edge=z+d*Math.min(OCT_EDGE,OCT_DIAGONAL-Math.abs(x-center)/w);
  return {a:{x,y:SURFACE_DECK,z:edge+37},b:{x,y:-.04,z:edge-.6}};
}
function buildPublicSquare(add: AddBox,plan: Pick<ConcoursePlan, "dock">,detailed: boolean){
  const x=plan.dock.x+5,{z,w,d}=publicSquare;
  const stone=0xbbad97,edge=0x9b9586,light=0xffdb9c;
  const floorWidth=w-3,floorDepth=d-3,markDepth=.87;
  add(x,-3.93,z,w,8.06,d,edge,MAT.concrete,true,true,0,"oct",0,true,{kind:"oct"});
  add(x,.092,z,floorWidth,.043,floorDepth,stone,MAT.deck,false,false,0,"oct");
  for(const z of [57,127]){
    const edgeZ=(Math.abs(z-publicSquare.z)+markDepth/2)/floorDepth;
    const markWidth=2*floorWidth*Math.min(OCT_EDGE,OCT_DIAGONAL-edgeZ)-.12;
    add(x,.124,z,markWidth,.032,markDepth,0x768487,MAT.deck);
    add(x,-2.61,z+(z<93?-5:5),74,1.36,.71,0x677577,MAT.grating);
    if(detailed) add(x,-1.89,z+(z<93?-5.31:5.31),69,.18,.17,light,MAT.light);
  }
  for(const s of [-1,1]){
    add(x+s*48,.61,102,2.1,1.02,13,edge,MAT.concrete,true);
    add(x+s*48,1.18,102,2.28,.19,13.16,stone,MAT.concrete);
  }
  if(detailed){
    for(const z of [79,118]){
      add(x+28,.59,z,7.1,1.13,3.8,edge,MAT.concrete,true,false,0,"oct");
      add(x+28,2.03,z,.67,2.83,.77,0x685b4c,MAT.steel);
      add(x+28,3.49,z,4.7,2.82,4.9,0x849779,MAT.foliage,false,false,.14,"vault");
    }
    for(const z of [70,98,122]) add(x-29,.14,z,3.35,.04,.68,0x8c877c,MAT.grating);
  }
}

type DistrictPoint = [number, number, number?];
type CityTheme = Extract<ThemedLevel, { district: DistrictProgram }>;
type BlockEntry = { floor?: number; offset?: number; pad?: LandingPad; walkIn?: boolean };
type BlockOptions = {
  floorHeight?: number; lobbyHeight?: number; base?: number; title?: string; program?: BuildingProgram;
  blank?: boolean; shape?: string; roof?: string;
};

function districtRoad(add: AddBox,route: Position[],width: number,level: (typeof LEVELS)[number],accent: number,program: ThemedLevel["id"],
    detailed: boolean,streets: Omit<DistrictStreet, "band">[],marked=true,markEnd=0,markGap?: HorizontalPoint){
  const normals=route.slice(1).map((b,i)=>{
    const a=route[i],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    return {x:dz/length,z:-dx/length};
  });
  const marks=route.map((p,i)=>{
    const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)];
    const divisor=1+a.x*b.x+a.z*b.z;
    return {x:(a.x+b.x)/divisor,z:(a.z+b.z)/divisor};
  });
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i];
    districtSpan(add,a,b,width,level.metal,level.wall,accent,detailed,false);
    streets.push({a,b,program});
    if(i<route.length-1) add(b.x,b.y-.87,b.z,width,1.76,width,level.metal,MAT.steel,true,true,0,"",0,true);
    if(!marked) continue;
    for(const lane of [-1,1]){
      const offset=lane*(width/2-2);
      const x0=a.x+offset*marks[i-1].x,z0=a.z+offset*marks[i-1].z;
      const trim=i===route.length-1?markEnd:0;
      const x1=b.x+offset*marks[i].x+trim*normals[i-1].z,z1=b.z+offset*marks[i].z-trim*normals[i-1].x;
      const dx=x1-x0,dz=z1-z0,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
      if(!markGap){
        add((x0+x1)/2,a.y+.051,(z0+z1)/2,.72,.061,length,accent,MAT.light,false,false,angle);
        continue;
      }
      const center=((markGap.x-x0)*dx+(markGap.z-z0)*dz)/length;
      const gap=width/2+2;
      for(const [from,to] of [[0,Math.min(length,center-gap)],[Math.max(0,center+gap),length]]){
        if(to-from<.1) continue;
        const t=(from+to)/2/length;
        add(x0+t*dx,a.y+.051,z0+t*dz,.72,.061,to-from,accent,MAT.light,false,false,angle);
      }
    }
  }
}

function buildThemedStreet(add: AddBox,theme: ThemedLevel,y: number,shaft: Shaft | null,side: number,seed: string,cx: number,cz: number,
    detailed: boolean,streets: Omit<DistrictStreet, "band">[]){
  const level=LEVELS[theme.band],wall=theme.wall??level.wall,accent=theme.color;
  const dense=theme.band<=3,housing=theme.id==="housing",megablocks=theme.id==="megablocks";
  const height=dense?[236,211,198,166][theme.band]:124;
  const width=dense?16:21;
  const point=(x: number,z: number)=>({x,z,y:y+.185});
  const z=namedStreetZ(theme.id);
  const {primary:street,branch,center}=sectorRoad(seed,cx,cz,z,groundStreetInset);
  const approach=point(0,z>0?57:3),join=point(0,z);
  const road=(points: Position[],marked=true)=>{
    const route=points.filter((p,i)=>!i || p.x!==points[i-1].x || p.z!==points[i-1].z);
    if(route.length>1) districtRoad(add,route,width,level,accent,theme.id,detailed,streets,marked,0,branch.length?center:undefined);
  };
  if(street.length===2 && street[0].x!==street[1].x){
    road([point(street[0].x,z),join,point(street[1].x,z)]);
    road([approach,join],false);
  }else if(street.length){
    road(street.map(p=>point(p.x,p.z)));
    road([approach,join,point(street[0].x,z)],false);
  }else{
    road([approach,join],false);
  }
  if(branch.length){
    const joins=branch[1]===center;
    const points=branch.map(p=>({...point(p.x,p.z),y:y+.195}));
    districtRoad(add,points,width,level,accent,theme.id,detailed,streets,true,joins?width/2+2:0,joins?undefined:center);
  }

  if(!dense && !housing && !megablocks){
    const x=side*45,z=shaft?-15:-82;
    add(x,y-.894,z,61,2.1,shaft?24:72,wall,MAT.concrete,true,true,0,"oct");
    for(const offset of [-19,19]){
      add(x+offset,y+3.1,z,12,2.6,12,0x7d8772,MAT.foliage,false,false,0,"vault");
    }
    return;
  }
  const banks=dense?[-1,1]:[-side];
  for(const s of banks){
    // Each bank follows the street in plan. Broad, overlapping upper floors join its wings.
    const end=theme.id==="buried"?69:45;
    const ranges=shaft?[[-204,-32],[-32,end]]:[[-220,-92],[-92,end]];
    for(const [near,far] of ranges){
      const inner=shaft?(far<=-32?SHAFT_WALL_RADIUS+22:85):megablocks?83:54;
      const outer=217,x=s*(inner+outer)/2,w=outer-inner,z=(near+far)/2,d=far-near;
      const roof=height+(near<-146?22:0)+(s===side?14:-9);
      const base=-34,shoulder=roof*.70;
      add(x,y+(base+shoulder)/2,z,w,shoulder-base,d,wall,MAT.tower,true,false,0,"",0,false,null,-8.4);
      add(x+s*3,y+roof*.84,z,w*.94,roof*.31,d+.22,level.metal,MAT.tower,true,false,0,"civicShell",0,false,null,-8.4);
      add(s*(inner-.2),y+roof*.67,z,.45,1.08,d*.97,accent,MAT.light);
    }
  }
}

function buildCityDistrict(add: AddBox,attach: AttachBuilding,seed: string,cx: number,cz: number,theme: CityTheme,core: HorizontalPoint | null,y: number,streetFloor: (x: number,z: number)=>number,gap: number,detailed: boolean,docks: ThemeDock[],places: Place[],streets: Omit<DistrictStreet, "band">[]){
  const r=randomFor(seed,cx,cz,theme.id+"/plan");
  const side=core && core.z>0?-Math.sign(core.x):r()<.5?-1:1;
  const level=LEVELS[theme.band],accent=theme.color,wall=theme.wall, metal=level.metal;
  const program=theme.district;
  const ox=cx*SIZE,oz=cz*SIZE,elevation=level.y+y;
  const dock={x:0,z:30,w:72,d:56};
  const shifted: AddBox=(x,h,z,...params)=>add(x,y+h,z,...params);
  const put: AddBox=(u,h,z,...params)=>shifted(u*side,h,z,...params);
  const point=(u: number,z: number,h=.14)=>({x:u*side,z,y:h});
  const path=(a: DistrictPoint,b: DistrictPoint,w: number,guard=true)=>{
    const start=point(...a),end=point(...b);
    districtSpan(shifted,start,end,w,metal,wall,accent,detailed,guard);
    if(Math.abs(start.y-end.y)<.05) streets.push({a:{...start,y:y+start.y},b:{...end,y:y+end.y},program});
  };
  const slab=(u: number,z: number,w: number,d: number,h=.14,thickness=3,color=metal)=>{
    put(u,h-thickness/2,z,w,thickness,d,color,MAT.deck,true,true,0,"",0,true);
  };
  const mark=(u: number,z: number,w: number,d: number,h=.17,kind=MAT.grating,color=wall)=>put(u,h,z,w,.049,d,color,kind);
  const aidPad=(u: number,z: number,h: number,w=32,d=28)=>{
    slab(u,z,w,d,h,4.5);
    for(const s of [-1,1]){
      mark(u+s*(w/2-2),z,.46,d-4,h+.024,MAT.light,accent);
      mark(u,z+s*(d/2-2),w-4,.46,h+.024,MAT.light,accent);
    }
    const pad={x:u*side,y:y+h,z,w,d,yaw:0};
    docks.push({...pad,x:ox+pad.x,y:level.y+pad.y,z:oz+z,deckTower:true});
    return pad;
  };

  buildConcourse(shifted,theme.band,{dock,segments:[],joints:[]},detailed);
  const centralPad={...dock,y:y+.14};
  docks.push({...centralPad,x:ox,y:elevation+.14,z:oz+dock.z,yaw:Math.PI,theme:theme.id});
  const id=cx+":"+cz+":"+theme.id;
  const title=SITES[theme.type].name;
  places.push({id,title,type:theme.type,x:ox,y:elevation+.14,z:oz+67,level:theme.band,cx:ox,cz:oz+106,w:224,d:163});

  // Keep the landing lane open. The inhabited frontage begins beyond the pier.
  slab(0,66,47,20,.158,4);
  const aisle=(z: number,end: number,width=14)=>path([0,z,.174],[0,end,.174],width,false);
  const heightBump=Math.min(77,gap*.12);
  const block=(name: string,u: number,z: number,w: number,d: number,h: number,styles: number[],entries: BlockEntry[],options: BlockOptions={})=>{
    const v=Math.sign(u)||1,face=u-v*w/2;
    const floorHeight=options.floorHeight??8.4;
    const lobbyHeight=options.lobbyHeight??floorHeight;
    const floorOffset=(floor: number)=>floor===0?0:lobbyHeight+(floor-1)*floorHeight;
    const base=options.base??.14;
    const doors=entries.map(({floor=0,offset=0,pad,walkIn})=>({
      x:side*(face-v*1.6),z:z+offset,y:y+base+floorOffset(floor),floor,pad,walkIn
    }));
    const first=doors[0];
    const colors=styles;
    const floors=1+Math.floor((h-lobbyHeight)/floorHeight);
    const setback=1+Math.round((h*.56-lobbyHeight)/floorHeight);
    const floorHeights=options.lobbyHeight?Array.from({length:floors},(_,floor)=>floorOffset(floor)-floorOffset(first.floor)):undefined;
    const section=[
      {until:setback-1,w:d,d:w},
      {until:floors-1,w:d*.94,d:w*.91,x:-side*v*3,z:-w*.045},
    ];
    attach({id:id+":"+name,title:options.title??title,type:theme.type,program:options.program??program,
      floors,entryFloor:first.floor,floorHeight,floorHeights,x:first.x,y:first.y,z:first.z,
      centerX:side*u,centerZ:z,heading:-side*v*Math.PI/2,w:d-6,d:w-6,large:true,
      pad:centralPad,walkIn:true,doors,section},build=>{
      const volume: AddBox=(a,b,c,...params)=>build(side*a,y+b,c,...params);
      volume(u,base-2.9,z,w,5.8,d,metal,MAT.concrete,true,true);
      volume(u,base+h*.28,z,w,h*.56,d,colors[0],options.blank?MAT.panel:MAT.tower,true,false,
        0,options.blank?"industrialShell":"facadePier",0,false,null,options.blank?0:6.7);
      volume(u+v*w*.045,base+h*.76,z-3,w*.91,h*.40,d*.94,colors[1],
        options.blank?MAT.panel:MAT.glasswall,true,false,0,options.shape??"civicShell",0,false,null,options.blank?0:6.7);
      volume(u+v*w*.07,base+h+3.4,z-3,w*.77,8.3,d*.81,colors[2],MAT.steel,true,false,0,options.roof??"spireCrown");
      for(const door of doors){
        const doorH=door.y-y;
        const repair=program==="repair",yaw=-side*v*Math.PI/2;
        if(detailed) volume(face-v*.13,doorH+(repair?3.6:2.52),door.z,repair?18.2:10.6,repair?7.2:5.04,.24,
          0x9aaab0,MAT.steel,false,false,yaw,"bulkheadDoor");
        else volume(face-v*.13,doorH+2.52,door.z,.24,5.04,10.6,0x344653,MAT.steel);
        if(detailed && program==="market"){
          volume(face-v*3.12,doorH+3.785,door.z,13.1,7.44,6.24,0xe2d2c2,MAT.steel,
            false,false,-side*v*Math.PI/2,"marketPortal");
          volume(face-v*5.85,doorH+.555,door.z+3.45,2.27,.98,.72,0xd4c0ac,MAT.steel,
            false,false,Math.PI,"marketBench");
          volume(face-v*6.31,doorH+5.545,door.z,.12,1.40,2.80,0xffffff,MAT.sign);
        }else if(detailed && repair){
          volume(face-v*2.15,doorH+4.83,door.z,22.4,9.12,4.71,0xd4c9ad,MAT.steel,
            false,false,yaw,"repairPortal");
          volume(face-v*3.92,doorH+7.40,door.z,.24,.14,15.6,accent,MAT.light);
          volume(face-v*4.64,doorH+8.37,door.z,.12,1.42,2.84,0xffffff,MAT.sign+5);
        }else{
          volume(face-v*1.86,doorH+5.33,door.z,3.8,.66,13.1,metal,MAT.steel);
          volume(face-v*3.79,doorH+5.33,door.z,.28,.31,12.4,accent,MAT.light);
          if(detailed) volume(face-v*.32,doorH+6.84,door.z,.20,1.72,9.3,0xffffff,MAT.sign+12);
        }
      }
      if(detailed) for(const offset of [-.32,.33]){
        const edgeZ=z+d*offset;
        volume(face-v*.3,base+h*.32,edgeZ,.68,h*.55,4.8,colors[2],MAT.steel);
        volume(face-v*.70,base+h*.36,edgeZ+1.2,.22,h*.37,.52,accent,MAT.light);
      }
    });
  };
  const palette=(a: number,b=wall,c=metal)=>[a,b,c];
  if(program==="buried"){
    // The archive wing closes the old sightline across the corner.
    const bottom=-30,top=58;
    put(23,(top+bottom)/2,145,82,top-bottom,92,0x645343,MAT.tower,true,false,0,"",0,false,null,-8.4);
    put(25,top+2.25,145,86,4.5,90,metal,MAT.steel,true);
    put(21,top-5.8,98.8,76,.88,.36,accent,MAT.light);

    slab(-44,173,23,24,5.94,8,0x635348);
    const through=sectorRoad(seed,cx,cz,88,groundStreetInset).primary;
    if(!through.some(p=>p.z===88 && p.x*side<=-73)) path([0,88,.19],[-73,88,.19],12,false);
    path([-73,88,.191],[-73,120,.191],11,false);
    path([-73,120,.192],[-43,120,.192],11,false);
    path([-43,120,.185],[-43,172,5.94],9);
    block("workshop",-124,173,132,88,145,palette(0x72594d,0x5c514c),[{}],{base:5.94,shape:"canopy"});
    path([-43,173,5.96],[-56.4,173,5.96],8,false);
    block("archives",114,109,116,132,88,palette(0x695f50,0x5e5a56),[{offset:-35}],{shape:"canopy",title:"Укрытие в старом архиве"});
    path([0,74,.201],[54.4,74,.201],10,false);
    for(const s of [-1,1]){
      const u=s*123,z=96,w=59,d=87,top=201.5;
      const bottom=streetFloor(side*(u+s*w/2),z-d/2)-.08;
      put(u,(bottom+top)/2,z,w,top-bottom,d,0x4c4947,MAT.panel,true);
      put(s*174,66,156,76,132,116,0x544e49,MAT.tower,true,false,0,"industrialShell",0,false,null,-8.4);
    }
    if(detailed) for(const [u,z] of [[-32,103],[-33,112],[28,155],[30,174]]){
      put(u,1.4,z,4.7,2.4,3.7,0x7d695d,MAT.steel,false,false,.19,"propCargo");
    }
    return;
  }
  if(program==="service"){
    aisle(73,119,15);
    slab(0,121,32,28,.19,5.8);
    path([0,120,.19],[0,183,8.54],10);
    slab(0,193,35,22,8.58,4.2);
    path([0,193,8.595],[42,193,8.595],10);
    block("controls",94,184,100,58,98,palette(0x5b746f,0x4e676c),[{floor:1,offset:9}],{base:.14,blank:true});
    const pipe=(u: number,h: number,z: number,d: number,width: number,color: number)=>put(u,h,z,width,d,width,color,MAT.steel,true,false,Math.PI/2,"oct",Math.PI/2);
    pipe(-71,31,104,182,32,0x577578);
    pipe(-108,55,92,194,41,0x576a75);
    for(const z of [32,79,125,170]){
      put(-71,31,z,40,9,40,0x40525e,MAT.panel,true,false,Math.PI/2,"oct",Math.PI/2);
      put(-108,55,z,49,10,49,metal,MAT.panel,true,false,Math.PI/2,"oct",Math.PI/2);
    }
    put(-121,44,137,53,88,54,0x506969,MAT.steel,true,false,0,"tank");
    put(-121,82,137,53.8,1.42,54.8,accent,MAT.light,false,false,0,"octRim");
    put(124,48,79,141,96,126,0x536765,MAT.panel,true,false,0,"blade");
    put(-153,heightBump+70,90,99,heightBump+140,172,wall,MAT.panel,true,false,0,"oct");
    put(139,heightBump+117,82,60,heightBump+119,113,0x415761,MAT.panel,true,false,0,"oct");
    mark(0,192,3,14,8.62,MAT.grating,0x5b7882);
    return;
  }
  if(program==="repair"){
    slab(0,106,48,74,.183,6);
    path([0,107,.19],[53.9,107,.19],17);
    const first=aidPad(27,107,.217,38,38);
    block("hangar",123,107,135,145,117,palette(0x68777c,0x58616a),[{pad:first,walkIn:false}],{
      floorHeight:17.2,blank:true,roof:"canopy"});
    path([0,132,.184],[-19,186,8.54],13);
    const high=aidPad(-32,191,8.585,42,38);
    path([-28,190,8.608],[-54,187,8.608],11,false);
    block("annex",-119,187,128,56,89,palette(0x66757c,0x515c66),[{floor:1,pad:high,walkIn:false}],{
      blank:true,title:"Верхние ремонтные доки"});
    put(-132,76,88,146,150,106,0x515e69,MAT.panel,true,false,0,"oct");
    put(55.2,8,107,.42,15.2,21,0x374852,MAT.steel);
    mark(21,106,16,32,.246,MAT.deck,0x576873);
    if(detailed) for(const z of [67,133]){
      put(27,.86,z,5.8,1.42,6.1,0x97857b,MAT.steel,true,false,.12,"propCargo");
      put(12,.673,Math.max(z,77),2.27,.98,.72,0xd4c0ac,MAT.steel,false,false,0,"marketBench");
    }
    return;
  }
  if(program==="market"){
    const start=69,end=174;
    slab(0,124,145,110,.186,6.4,0x75616b);
    put(0,18.3,122,147,4.3,112,wall,MAT.panel,true,false,0,"oct");
    for(const s of [-1,1]){
      put(s*72,31,122,29,59,119,0x635565,MAT.panel,true);
      for(const z of [75,102,139,172]){
        put(s*47,8.2,z,3.6,16.4,3.7,metal,MAT.steel,true);
        put(0,15.2,z,139,2.08,3.1,metal,MAT.steel);
        if(detailed) put(0,13.96,z,134,.30,.49,accent,MAT.light);
      }
      for(const [i,z] of [85,104,144,157].entries()){
        const u=s*(14+i%2*4);
        const color=[0x9d767f,0x846581,0x748783,0xb18a6c][(i+(s>0?1:0))%4];
        put(u,1.26,z,16,2.15,8.3,color,MAT.steel,true);
        put(u,4.15,z,17.8,.64,9.8,color,MAT.steel,false,false,s*.08,"canopy");
        if(detailed){
          put(u,3.7,z+4.4,15,.26,.23,color,MAT.light);
          put(u+s*4,2.841,z,1.44,1.012,1.015,r()<.5?0xc6aa8a:0xb0a398,MAT.steel,
            false,false,s*.22,"marketCargo");
        }
      }
      path([s*42,start,.207],[s*42,end,.207],7,false);
    }
    path([0,70,.212],[0,166,.212],10,false);
    path([0,121,.214],[42,121,.214],8,false);
    slab(0,179,56,15,.202,4);
    block("hall",106,199,119,34,32,palette(0x81676b,0x776072),[{}],{title:"Старый лифтовый холл",lobbyHeight:14});
    path([0,179,.205],[32,198,.205],11);
    path([32,198,.205],[45,199,.205],10,false);
    put(-137,60,106,88,120,166,0x655766,MAT.glasswall,true,false,0,"oct");
    put(130,87,100,91,178,126,0x6a6275,MAT.panel,true,false,0,"oct");
    return;
  }
  if(program==="canyon"){
    const high=17.1;
    slab(0,88,36,64,.181,5.8);
    path([0,88,.19],[0,103,.19],10);
    path([0,103,.19],[0,119,.19],10,false);
    path([0,119,.19],[0,176,.19],10);
    slab(0,182,35,24,.21,5);
    path([0,182,.215],[56,182,.215],14);
    block("transfer",110,182,106,55,101,palette(0x557483,0x5a6c8c),[{}],{title:"Пересадка у каньона"});
    path([0,111,.192],[-16,111,.192],11,false);
    path([-16,111,.192],[-88,71,high],11);
    const pad=aidPad(-88,71,high+.022,39,32);
    path([-88,71,high+.035],[-102.4,71,high+.035],9,false);
    block("promenade",-153,72,98,75,92,palette(0x675f83,0x5a7396),[{floor:2,pad,walkIn:false,offset:-1}],{
      base:high-16.8,title:"Пассажирская галерея"});
    put(-141,105,154,124,160+heightBump,96,0x526d7d,MAT.panel,true,false,0,"oct");
    put(135,85,81,116,144+heightBump,84,0x607a85,MAT.glasswall,true,false,0,"oct");
    put(0,56,109,203,13.6,25,metal,MAT.panel,true);
    put(0,57.1,121.6,193,1.25,.25,accent,MAT.light);
    put(0,66,61,198,12.3,12.4,wall,MAT.steel,true);
    return;
  }

  // Housing courts, controlled housing and diplomatic compounds share the same two public heights.
  const closed=program==="closed",privateCourt=program==="diplomatic";
  const border=privateCourt?65:56;
  const z=120+r()*12;
  const upper=privateCourt?12.14:8.54;
  slab(0,114,privateCourt?76:49,102,.182,5.2,privateCourt?0x8b8b85:metal);
  aisle(73,170,privateCourt?24:12);
  const depth=privateCourt?113:140;
  const w=privateCourt?93:108;
  const main=border+w/2;
  const near=(nearby: number)=>palette(nearby,privateCourt?0x9293ae:closed?0x625e61:0x7a776e);
  block("east",main,z,w,depth,(privateCourt?104:137)+heightBump,near(privateCourt?0x777e9a:0x6b7573),
    [{},{floor:1,offset:26}],{floorHeight:upper-.14,title:closed?"Пропускной зал":privateCourt?"Дипломатический корпус":"Жилой вестибюль",
      roof:privateCourt?"observatory":"vault"});
  block("west",-main,z+8,w,depth,privateCourt?122:102,near(privateCourt?0x82879e:0x777466),
    [{offset:-19},{floor:1,offset:18}],{floorHeight:upper-.14,title:closed?"Дома закрытого сектора":privateCourt?"Гостевое крыло":"Жилой корпус"});
  path([0,z,.191],[border-1.6,z,.191],10);
  path([0,z-11,.192],[-border+1.6,z-11,.192],11);
  const turn=-17;
  path([0,z+24,.194],[turn,z+24,.194],8,false);
  path([turn,z+25,.194],[turn,201,upper],10);
  slab(turn,203,26,18,upper+.023,4);
  path([turn,203,upper+.023],[11,203,upper+.023],12,false);
  path([11,202,upper+.035],[11,z+26,upper+.035],12,false);
  slab(11,z+26,20,19,upper+.052,3);
  path([11,z+26,upper+.053],[border-1.6,z+26,upper+.053],10);
  path([11,z+26,upper+.057],[-border+1.6,z+26,upper+.057],10);
  if(closed){
    put(33,upper+2.2,209,26,4.4,2,wall,MAT.steel,true);
    put(33,upper+3.6,207.8,25,.78,.72,accent,MAT.light);
    slab(31,203,30,15,upper+.08,3.5);
    put(33,2.7,z-12,9,5.4,9,0x47535d,MAT.glasswall,true);
    put(33,5.56,z-12,10,.5,10,accent,MAT.light);
  }else if(privateCourt){
    put(0,32,197,124,4.2,15,metal,MAT.steel,true);
    put(0,37,197,116,6.2,13,0x7d8f9e,MAT.glasswall);
    for(const u of [-29,29]) for(const q of [83,97,177]){
      put(u,.90,q,10,1.6,7.2,metal,MAT.concrete,true,false,0,"oct");
      if(detailed) put(u,3.45,q,6.7,4.7,6.2,0x687f69,MAT.foliage,false,false,.16,"vault");
    }
  }else{
    put(-22,3.45,z+8,10,6.9,20,0x6f6b58,MAT.steel,true);
    put(-16.9,5.55,z+8,.36,.25,13,accent,MAT.light);
    if(detailed) for(const q of [72,90,160]){
      mark(-10,q,4.9,.82,.238,MAT.grating,0x536575);
      put(20,1.11,q,4,1.8,3.6,0x78685d,MAT.steel,false,false,.15,"propCargo");
    }
  }
}

function buildLeisurePromenade(add: AddBox,y: number,side: number,band: number,detailed: boolean,streets: Omit<DistrictStreet, "band">[]){
  const level=LEVELS[band],accent=0xf898ce;
  const point=(u: number,z: number,h=.14)=>({x:side*u,y:y+h,z});
  const link=(a: DistrictPoint,b: DistrictPoint,w: number,guard=true)=>{
    const u=point(...a),v=point(...b);
    districtSpan(add,u,v,w,0x685568,level.metal,accent,detailed,guard);
    if(u.y===v.y) streets.push({a:u,b:v,program:"leisure"});
  };
  const platform=(u: number,z: number,w: number,d: number,h=0)=>add(side*u,y+h-2.85,z,w,6,d,0x615567,MAT.deck,true,true,0,"",0,true);
  platform(36,39,24,17);
  link([38,39],[61,82],13);
  platform(67,117,43,91);
  link([61,84],[97,153,12.74],13);
  platform(101,165,36,29,12.6);
  link([100,163,12.75],[129,109,12.75],13);
  platform(131,105,34,34,12.62);
  for(const [z,u] of [[86,84],[116,83],[143,83]]){
    add(side*u,y+5.8,z,21,12,17,0x63475c,MAT.glasswall,true);
    add(side*u,y+8.8,z-8.6,15,1.36,.27,0xd18cd2,MAT.light);
  }
  add(side*143,y+35,107,34,44,57,0x724b61,MAT.panel,true);
  add(side*125.8,y+28,107,.38,16,14,0xffa4aa,MAT.light);
  add(side*99,y+21,165,36,4,29,level.wall,MAT.steel,true);
  add(side*108,y+2,166,14,4,12,0x4c4457,MAT.panel,true);
  if(detailed){
    add(side*108,y+4.34,159.7,13,.58,.35,0xf4afba,MAT.light);
    for(const z of [82,105,131,154]) add(side*56,y+2.1,z,.44,4.2,.55,accent,MAT.light);
  }
}

export {
  cityPrograms, districtRoad, districtSpan, publicSquareRamp, buildPublicSquare, buildCityDistrict, buildThemedStreet,
  buildLeisurePromenade,
};
