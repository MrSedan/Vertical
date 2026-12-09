import { buildPublicSquare, districtSpan, publicSquareRamp } from "./city-districts.ts";
import { addTerrace, buildComplex, buildComplexRoof, buildConcourse } from "./concourses.ts";
import {
  buildCamp, buildIndustrialBlock, buildIndustrialLinks, buildJoinedPodiums, buildShack, buildTower,
  districtBuilding, storeyHeight, towerStyles,
} from "./districts.ts";
import type { DistrictLot, LandmarkLot, LandmarkType } from "./districts.ts";
import { TERRACE_CROWN, TOWER_SHOULDER_ROOF_EDGE, streetDepth } from "./geometry.ts";
import { buildLandmark } from "./landmarks.ts";
import { complexAt, concoursePlan, groundStreetInset, namedStreetZ, sectorRoad } from "./layout.ts";
import { buildDeck, buildShaftTerminal } from "./shafts.ts";
import { buildSpaceport, surfaceShuttlePier } from "./spaceport.ts";
import {
  addDeckSlab, buildAirCanyon, buildCanyonCanopy, buildDeckTowers,
  buildIntermediateDecks, buildRail, buildRidgeCanyon, buildScrapyard, buildStreetWall, buildSupport, buildSurface,
  buildTowerLanding, canyonSection, canyonVolumes, deckAltitude, deckSpacing, intermediateDecks,
  canyonTheme, supportSite, streetHeight, streetTileHeight, towerRoofDoorInset,
} from "./structure.ts";
import { LEVELS, SHAFT_RADIUS, SHAFT_Z, SIZE, STREET_SKYLANES, TOP } from "./world-constants.ts";
import type {
  AddBox, AttachBuilding, Building, ClearanceBounds, DistrictStreet, Door, HorizontalPoint,
  Place, Position, PowerTerminal, ThemeDock, ThemedLevel, WorldBox,
} from "./world-types.ts";

type BuildingRecord = Omit<Building, "x" | "y" | "z" | "cx" | "cz" | "band" | "centerX" | "centerZ" | "heading" | "owner"> &
  Partial<HorizontalPoint> & { raise?: number };

const THEMED_LEVELS: ThemedLevel[]=[
  {id:"recycling",band:0,index:1,title:"Ярус переработки",color:0xc2dc86},
  {id:"prison",band:1,index:1,title:"Тюремный ярус",color:0xe98e83},
  {id:"power",band:2,index:1,title:"Ярус электростанций",color:0xa8c6ff},
  {id:"leisure",band:3,index:1,title:"Ярус развлечений",color:0xff9fca},
  {id:"water",band:0,index:2,title:"Ярус водосбора",color:0x84e7d5,type:14,wall:0x416066},
  {id:"freight",band:1,index:3,title:"Грузовые доки",color:0xf5bd77,type:15,wall:0x65594f},
  {id:"exchange",band:3,index:4,title:"Ярус обмена",color:0xd9a4f5,type:16,wall:0x65536b},
  {id:"gardens",band:4,index:2,title:"Ярус оранжерей",color:0xbbf1a9,type:17,wall:0x526c61},
  {id:"megablocks",band:4,index:6,title:"Ярус мегаблоков",color:0xefba9d,type:18,wall:0x6b6669},
  {id:"observatory",band:5,index:4,title:"Ярус обсерваторий",color:0xb6d5ff,type:19,wall:0x64778f},
  {id:"buried",band:0,index:0,title:"Погребённый город",color:0xd19c68,wall:0x5b4e45,type:23,district:"buried",air:[0x49342d,13,.42]},
  {id:"service",band:1,index:2,title:"Инженерный ярус",color:0x94d8c8,wall:0x486063,type:24,district:"service",air:[0x425c5a,20,.61]},
  {id:"repair",band:1,index:4,title:"Ремонтные площадки",color:0xf9cf94,wall:0x57616a,type:25,district:"repair",air:[0x3f515d,9,.29]},
  {id:"closed",band:2,index:3,title:"Закрытые жилые сектора",color:0xdcb98a,wall:0x61565a,type:26,district:"closed",air:[0x51474a,4,.17]},
  {id:"market",band:3,index:2,title:"Старые торговые палубы",color:0xedb487,wall:0x655663,type:27,district:"market",air:[0x60505b,6,.22]},
  {id:"canyon",band:3,index:3,title:"Воздушные каньоны",color:0x8cdfeb,wall:0x4c6176,type:28,district:"canyon",air:[0x3b5167,77,.37]},
  {id:"housing",band:4,index:1,title:"Жилые дворы",color:0xedcc9c,wall:0x6a726a,type:29,district:"housing",air:[0x626963,3,.12]},
  {id:"diplomatic",band:5,index:2,title:"Дипломатические кварталы",color:0xaed3ee,wall:0x718094,type:30,district:"diplomatic",air:[0x626f87,2,.07]}
];
function themedAltitude(level: Pick<ThemedLevel, "band" | "index">){return LEVELS[level.band].y+deckAltitude(level.band,level.index)+8.14;}
function themedAt(y: number){return THEMED_LEVELS.find(level=>Math.abs(themedAltitude(level)-y)<210);}
const previousLevelY=[0,320,720,1170,1680,2200,2760];
const buildingKey=(id: string)=>1+(hash(id)%16777213);
function newAltitude(y: number){
  const above=previousLevelY.findIndex(a=>a>y);
  if(above===0 || above===-1) return above===0?y:LEVELS[TOP].y+y-previousLevelY[TOP];
  const below=above-1, low=previousLevelY[below], high=previousLevelY[above];
  const local=y-low, gap=high-low;
  if(local<120) return LEVELS[below].y+local;
  if(gap-local<LEVELS[above].depth) return LEVELS[above].y+y-high;
  return lerp(LEVELS[below].y+120,LEVELS[above].y-LEVELS[above].depth,
    (local-120)/(gap-120-LEVELS[above].depth));
}
const CITY_FLOOR=-87;
const WASTE_LIMIT=-52;
const SURFACE_DECK=-6;
const SURFACE_DEPTH=33;
const DISTRICT_DEPTH=15;
const SITES = [
  { name:"Большой рынок", tag:"Торговый квартал", color:0xffa66d, note:"Под стальной кровлей тянутся ряды прилавков. Пешеходный мост ведёт с посадочной площадки прямо в крытый рынок." },
  { name:"Грузовой терминал", tag:"Грузовой район", color:0xf5c270, note:"Над погрузочной площадкой висят мостовые краны. Боковые проходы между штабелями ведут к дальним воротам." },
  { name:"Межъярусный вокзал", tag:"Транспорт", color:0xa2e8ee, note:"Обе посадочные галереи выходят в общий вестибюль. Между платформами оставили широкий сквозной проход." },
  { name:"Зимний сад", tag:"Общественный атриум", color:0x9fe5ad, note:"В открытом атриуме устроили длинные аллеи с деревьями. По краям сада сохранились места под стеклянной крышей." },
  { name:"Городской архив", tag:"Общественное здание", color:0xbcadf7, note:"Из центрального зала видны два крыла хранилищ. Посетительская галерея отделяет их от площади перед входом." },
  { name:"Комплекс администрации", tag:"Гражданский центр", color:0xffcf9e, note:"Два крыла окружают открытый двор. От площади с колоннадой можно пройти под главным корпусом в большой вестибюль." },
  { name:"Энергетическая станция", tag:"Индустриальный комплекс", color:0xec8db1, note:"Три цилиндрических корпуса соединены техническими галереями. Между ними проложен служебный переход." },
  { name:"Площадь воздушного порта", tag:"Транспортный район", color:0x94cfe7, note:"По краям площади стоят ангары, в середине оставили проход между посадочными площадками." },
  { name:"Сортировочный комбинат", tag:"Ярус переработки", note:"Приёмные бункеры принимают лом из нижних кварталов. Над конвейерами идёт пешеходная галерея." },
  { name:"Изолятор «Контур»", tag:"Тюремный ярус", note:"Внешняя галерея ведёт в приёмный блок. За ней расположены камеры и служебные залы." },
  { name:"Узел «Грозовой контур»", tag:"Ярус электростанций", note:"Разряд между двумя электродами видно с площади. В служебном корпусе работают пульты энергосети." },
  { name:"Театр «Другой свет»", tag:"Ярус развлечений", note:"С воздушной площади открывается вход в зрительный зал со сценой." },
  { name:"Клуб «Пульс»", tag:"Ярус развлечений", note:"Под световой аркой скрывается танцпол." },
  { name:"Бар «Орбита»", tag:"Ярус развлечений", note:"В круглом зале есть стойка и места у панорамных окон." },
  { name:"Цистерны «Прилив»", tag:"Ярус водосбора", note:"Каскад резервуаров собирает конденсат с верхних ярусов. Сервисная галерея выходит к насосам." },
  { name:"Крановый док «Шлюз»", tag:"Грузовые доки", note:"Контейнеры проходят через два портальных крана на пути к складским платформам." },
  { name:"Биржа «Ломаная линия»", tag:"Ярус обмена", note:"Под навесами торгуют деталями, тканями и оборудованием из соседних кварталов." },
  { name:"Оранжерея «Крона»", tag:"Ярус оранжерей", note:"Световые фермы и ярусные сады снабжают кварталы свежими растениями." },
  { name:"Мегаблок «Соты»", tag:"Ярус мегаблоков", note:"Жилые корпуса соединены торговыми галереями. На возвышении устроена общая площадь." },
  { name:"Обсерватория «Параллакс»", tag:"Ярус обсерваторий", note:"Обзорный купол и антенны выступают над площадью. Сведения о городе собирают в зале навигации." },
  { name:"Кольцевая станция", tag:"Орбита", note:"Стыковочный ангар ведёт к торговой и обзорной галереям. Грузовые буксиры швартуются к внешним спицам кольца." },
  { name:"Торговый узел", tag:"Орбита", note:"Ряды павильонов тянутся вдоль длинного корпуса. В торговой галерее работают продавцы запчастей и снаряжения." },
  { name:"Орбитальная верфь", tag:"Орбита", note:"Внешние фермы удерживают корпус строящегося корабля. Из ангара можно пройти в цех сборки и к обзорным окнам." },
  {name:"Старая улица",tag:"Погребённый город",note:"Косой карниз старого квартала упирается в новые опоры. Между уцелевшими фасадами стоят мастерская и укрытие."},
  {name:"Узел водосбора",tag:"Инженерный ярус",note:"Путь к дежурной проходит над насосной линией. Под решётками идут водосборные каналы."},
  {name:"Ремонтный ангар",tag:"Ремонтные площадки",note:"Два дока выходят в общий пролёт на разных высотах. К верхнему доку ведёт наружный подъём."},
  {name:"Квартал за пропускным залом",tag:"Закрытый сектор",note:"Один мост закрыт створками. Рабочий проход огибает пост и выходит к жилым дверям."},
  {name:"Старый лифтовый холл",tag:"Крытые рынки",note:"Балки над торговыми рядами ведут к старому лифтовому холлу. Поперечные проходы соединяют главную улицу с боковыми рядами."},
  {name:"Пересадка у каньона",tag:"Воздушный каньон",note:"Пешеходные мосты идут над сквозным пролётом. На верхней галерее есть отдельная посадка."},
  {name:"Двор над жилой палубой",tag:"Жилой ярус",note:"Через двор идут два маршрута. Нижний ведёт к вестибюлю, верхний соединяет жилые корпуса."},
  {name:"Дипломатический корпус",tag:"Верхнее жильё",note:"Выдвинутые крылья закрывают сад от ветра. Гости и персонал входят с разных галерей."}
] as const;
const siteTypes: LandmarkType[][] = [[0,1],[0,1,6],[1,6],[2,1,7],[3,4],[3,4],[4,5]];
const MAT = { glazing:-2, panel:-1, concrete:0, steel:1, tower:2, light:3, deck:4, glass:5, foliage:6, grating:7, glasswall:8, sign:9, holo:25 };
const landHeight = 2.8;
const chunkCoord = (n: number) => Math.floor((n + SIZE / 2) / SIZE);
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const lerp = (a: number,b: number,t: number) => a+(b-a)*t;
function smoothstep(low: number,high: number,value: number){
  const t=clamp((value-low)/(high-low),0,1);
  return t*t*(3-2*t);
}
const distances = (a: Pick<Position, "x" | "z">,b: Pick<Position, "x" | "z">) => Math.hypot(a.x-b.x,a.z-b.z);
const chunkKey = (x: number,z: number) => x + "," + z;
function levelAt(y: number){
  for(let i=TOP;i>0;i--) if(y>=LEVELS[i].y+SURFACE_DECK-.01) return i;
  return 0;
}
function hash(value: string) {
  let n = 2166136261;
  for (let i=0; i<value.length; i++) n = Math.imul(n ^ value.charCodeAt(i), 16777619);
  n ^= n >>> 16;
  n = Math.imul(n, 0x7feb352d);
  n ^= n >>> 15;
  return n >>> 0;
}
function randomFor(seed: string,x: number,z: number,part: string) {
  let state = hash(seed + "/" + x + "/" + z + "/" + part);
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let n = Math.imul(state ^ state >>> 15, 1 | state);
    n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

function shaftSector(seed: string,gx: number,gz: number){
  if(gx===0 && gz===0) return {cx:0,cz:0};
  const r=randomFor(seed,gx,gz,"shaft-location");
  return {cx:gx*3+Math.floor(r()*3),cz:gz*3+Math.floor(r()*3)};
}
function shaftIn(seed: string,cx: number,cz: number){
  const cell=shaftSector(seed,Math.floor(cx/3),Math.floor(cz/3));
  if(cell.cx!==cx || cell.cz!==cz) return null;
  return {x:0,z:SHAFT_Z,r:SHAFT_RADIUS};
}
function nearestShaft(seed: string,p: HorizontalPoint){
  const gx=Math.floor(chunkCoord(p.x)/3), gz=Math.floor(chunkCoord(p.z)/3);
  const candidateAt=(dx: number,dz: number)=>{
    const {cx,cz}=shaftSector(seed,gx+dx,gz+dz);
    const candidate={x:cx*SIZE,z:cz*SIZE+SHAFT_Z,r:SHAFT_RADIUS};
    return {...candidate,distance:distances(p,candidate)};
  };
  let nearest=candidateAt(-1,-1);
  for(let dx=-1;dx<=1;dx++) for(let dz=dx===-1?0:-1;dz<=1;dz++){
    const candidate=candidateAt(dx,dz);
    if(candidate.distance<nearest.distance) nearest=candidate;
  }
  return nearest;
}

function roadClearance(route: readonly HorizontalPoint[],bottom: number,top: number,margin: number){
  return route.slice(1).map<ClearanceBounds>((b,i)=>{
    const a=route[i];
    return [Math.min(a.x,b.x)-margin,Math.max(a.x,b.x)+margin,bottom,top,Math.min(a.z,b.z)-margin,Math.max(a.z,b.z)+margin];
  });
}

function buildSector(seed: string,cx: number,cz: number,detailed: boolean) {
  const home=cx===0 && cz===0;
  const shaft=shaftIn(seed,cx,cz);
  const ox=cx*SIZE,oz=cz*SIZE;
  const bands=LEVELS.map<WorldBox[]>(()=>[]);
  const solids=LEVELS.map<WorldBox[]>(()=>[]);
  const surfaces=LEVELS.map<WorldBox[]>(()=>[]);
  const places: Place[]=[];
  const plans: ReturnType<typeof concoursePlan>[]=[];
  const entrances=LEVELS.map<Building[]>(()=>[]),deckEntrances=LEVELS.map<Building[]>(()=>[]);
  const fires: Position[]=[];
  const themeDocks: ThemeDock[]=[],powerTerminals: PowerTerminal[]=[],districtStreets: DistrictStreet[]=[];
  const canyonBuilders: (()=>void)[]=[],access: ClearanceBounds[]=[];
  let shuttleDock: ReturnType<typeof surfaceShuttlePier> | null=null;
  const core=supportSite(seed,cx,cz);
  for(const [band,level] of LEVELS.entries()){
    const top=band===TOP;
    const overhead=top?0:Math.min(325,LEVELS[band+1].y-level.y-LEVELS[band+1].depth);
    const r=randomFor(seed,cx,cz,"district-"+band);
    let owner=0;
    const put: AddBox=(x,y,z,w,ht,d,color,material,solid=false,walkable=false,angle=0,shape="",roll=0,deck=false,footprint=null,storey=0,bridgeFloor)=>{
      const box: WorldBox={x,y:level.y+y,z,w,h:ht,d,color,material,angle,shape,roll,deck,footprint,storey,owner};
      if(bridgeFloor) box.bridgeFloor=bridgeFloor;
      bands[band].push(box);
      if(solid){
        const bottom=levelAt(box.y-ht/2+.065);
        const upper=levelAt(box.y+ht/2-.065);
        for(let i=bottom;i<=upper;i++) solids[i].push(box);
      }
      if(walkable){
        const high=levelAt(box.y+ht/2);
        const low=shape.startsWith("streetDeck")?levelAt(box.y-ht/2):high;
        for(let i=low;i<=high;i++) surfaces[i].push(box);
      }
    };

    const mainRoad=band<=3?sectorRoad(seed,cx,cz,-21,groundStreetInset):null;
    const decks=intermediateDecks(seed,cx,cz,band);
    const clearances: ClearanceBounds[]=[];
    const cutStreet=({primary,branch,center,stem,wallCorner}: ReturnType<typeof sectorRoad>,bottom: number,top: number,
      width: number,wallHeight: number,wallBase=bottom-.25)=>{
      clearances.push(...roadClearance(primary,bottom,top,width),...roadClearance(branch,bottom,top,width));
      const entry=stem??(primary.length===3 && wallCorner?primary[0]:null);
      if(entry && wallHeight && !shaft){
        canyonBuilders.push(()=>{
          const wallTop=bottom+wallHeight-.25;
          const wall=canyonVolumes(add,access,level.y,wallBase,wallTop);
          buildStreetWall(wall,entry,center,wallBase-level.y,wallTop-wallBase,width,level);
        });
      }else if(primary.length===3){
        clearances.push(...roadClearance([center,center],bottom,top,width+(width>20?32:12)));
      }
    };
    if(mainRoad){
      cutStreet(mainRoad,level.y+.35,level.y+13,9,38);
      const {bottom,top,halfWidth,turnRadius}=STREET_SKYLANES;
      if(mainRoad.primary.length===3 || mainRoad.branch.length){
        // Keep bends and junctions open up to the underside of the next deck.
        const {center}=mainRoad,ceiling=level.y+decks[0].y-decks[0].depth;
        clearances.push(...roadClearance([center,center],level.y+bottom,ceiling,turnRadius+halfWidth));
      }
      for(const path of [mainRoad.primary,mainRoad.branch]){
        clearances.push(...roadClearance(path,level.y+bottom,level.y+top,halfWidth));
      }
    }
    for(const {index,atrium,depth} of decks){
      const section=canyonSection(band,index);
      const theme=canyonTheme(section.y);
      const z=namedStreetZ(theme?.id);
      // Street deck tiles dip below the altitude used to place the road.
      const relief=atrium?0:streetTileHeight(depth)*(1-streetDepth);
      const wallBase=section.y-relief-.25;
      cutStreet(sectorRoad(seed,cx,cz,z),section.y+77,section.y+238,56,255,wallBase);
      if(theme){
        const road=sectorRoad(seed,cx,cz,z,groundStreetInset);
        cutStreet(road,section.y+8.37,section.y+21,10,atrium?0:38,wallBase);
        if(!atrium && road.primary.length && road.primary[0].x===road.primary[1].x){
          clearances.push(...roadClearance([{x:0,z},road.center],section.y+8.37,section.y+21,10));
        }
      }
    }
    const cutRoads=canyonVolumes(put,clearances,level.y,-Infinity,Infinity,true);
    const add: AddBox=(x,y,z,w,h,d,color,material,solid,walkable,angle,shape,roll,...rest)=>{
      const trim=material===MAT.light && !angle && !shape && !roll;
      const draw=solid || trim?cutRoads:put;
      draw(x,y,z,w,h,d,color,material,solid,walkable,angle,shape,roll,...rest);
    };

    const attach: AttachBuilding=(building,build)=>{
      owner=buildingKey(building.id);
      build(add);
      const localDoors: Door[]=building.doors??[{x:building.x,y:building.y,z:building.z,floor:building.entryFloor??0}];
      for(const door of localDoors){
        if(door.link) continue;
        const pad=door.pad??building.pad;
        const approach=!(door.walkIn??building.walkIn);
        const shaftTerminal=building.type===20,pier=approach || shaftTerminal;
        const sideClearance=shaftTerminal?8:4;
        const x0=pier?Math.min(door.x-4,pad.x-pad.w/2-sideClearance):door.x-5;
        const x1=pier?Math.max(door.x+4,pad.x+pad.w/2+sideClearance):door.x+5;
        const z0=pier?Math.min(door.z-5,pad.z-pad.d/2-4):door.z-6;
        const z1=pier?Math.max(door.z+5,pad.z+pad.d/2+4):door.z+6;
        const y=level.y+door.y;
        access.push([x0,x1,y-2.7,y+(approach?52:10),z0,z1]);
      }
      if(detailed){
        const doors=localDoors.map(door=>({...door,x:ox+door.x,y:level.y+door.y,z:oz+door.z}));
        for(const door of doors.filter(door=>!door.link || building.connector)){
          const {x,y,z,floor}=door,entryBand=levelAt(y),pad=door.pad??building.pad;
          deckEntrances[entryBand].push({...building,x,y,z,entryFloor:floor,doors,cx,cz,band:entryBand,owner,walkIn:door.walkIn??building.walkIn,
            centerX:ox+building.centerX,centerZ:oz+building.centerZ,
            pad:{...pad,x:ox+pad.x,y,z:oz+pad.z}});
        }
      }
      owner=0;
    };
    if(top) buildSurface(add,seed,cx,cz,shaft,detailed);
    else if(band>0) addDeckSlab(add,shaft,SURFACE_DECK,DISTRICT_DEPTH,band<3?0x554f4e:0x59666e);
    else buildScrapyard(add,seed,cx,cz,detailed);
    buildDeck(add,band,shaft,detailed);
    if(shaft && band>0) buildShaftTerminal(add,attach,shaft,band,cx,cz,detailed,themeDocks);
    if(band>3){
      const ceiling=SURFACE_DECK-(top?SURFACE_DEPTH:DISTRICT_DEPTH);
      buildDeckTowers(attach,seed,cx,cz,band,shaft,core,-1,ceiling,deckSpacing(band-1)*.52,true,detailed);
    }
    if(!top){
      buildIntermediateDecks(add,attach,seed,cx,cz,band,shaft,core,detailed,themeDocks,powerTerminals,places,districtStreets,access);
      canyonBuilders.push(()=>{
        const ceiling=decks[0].y-decks[0].depth;
        buildCanyonCanopy(canyonVolumes(add,access,level.y,level.y+ceiling-178,level.y+ceiling+1),seed,cx,cz,band,ceiling,detailed,shaft);
        for(const {index,atrium} of decks){
          const section=canyonSection(band,index);
          const passages=access.filter(box=>box[2]<section.top+2 && box[3]>section.y-2);
          const volumes=canyonVolumes(add,passages,level.y,section.y-2,section.top+2);
          buildAirCanyon(volumes,put,attach,seed,cx,cz,section,atrium,decks[index+1]?.atrium,shaft,detailed,
            themeDocks,places,districtStreets,passages,solids[band]);
        }
      });
    }
    if(mainRoad) for(const [route,y] of [[mainRoad.primary,.14],[mainRoad.branch,.15]] as const){
      for(let i=1;i<route.length;i++){
        const a=route[i-1],b=route[i];
        districtSpan(add,{...a,y},{...b,y},14,level.metal,level.wall,level.light,detailed,false);
      }
    }
    const options=siteTypes[band];
    const poiType=home && band===0?0:home && top?5:home && band===3?2:r()<.22?options[Math.floor(r()*options.length)]:-1;
    const placeSide=home?-1:(r()<.5?-1:1);
    const placeRow=shaft && band>0?1:home?-1:(r()<.5?-1:1);
    const lots: (DistrictLot | LandmarkLot)[]=[];
    const complex=complexAt(seed,cx,cz,band);
    const register=(b: BuildingRecord,x: number,z: number,centerX=b.x??x,centerZ=b.z??z)=>{
      const heading=Math.atan2(x-centerX,z-centerZ);
      const program=b.type===4 || b.type===5?"civic":b.type===0?"market":b.program;
      if(top) access.push([x-9,x+9,level.y+(b.raise??0)-1,level.y+(b.raise??0)+16,z-10,z+10]);
      entrances[band].push({...b,program,x:ox+x,z:oz+z,centerX:ox+centerX,centerZ:oz+centerZ,cx,cz,band,
        heading,y:level.y+(b.raise??0),owner});
    };
    if(!complex){
      const upperLots=randomFor(seed,cx,cz,"upper-lots/"+band);
      const upperSide=upperLots()<.5?-1:1,upperRow=upperLots()<.5?-1:1;
      const secondLot=upperLots()<(top?.43:.68);
      for(const sx of [-1,1]) for(const sz of [-1,1]){
        if(poiType!==-1 && sx===placeSide && sz===placeRow){
          const record=SITES[poiType];
          const id=cx+":"+cz+":"+band;
          const title=record.name+(home?"":" №"+(hash(seed+"/site/"+cx+"/"+cz+"/"+band)%900+100));
          const floors=[2,4,6,9,10,19,8,7][poiType];
          lots.push({id,title,x:sx*120,z:sz*103,edge:sx*44,type:poiType,floors,w:151,d:154,kind:poiType===3?5:3});
          places.push({id,x:ox+sx*44,z:oz+sz*103,y:level.y,level:band,type:poiType,title,w:150,d:154,cx:ox+sx*120,cz:oz+sz*103});
        }else if(band===0 && !home && !shaft && (poiType===-1 || sx!==placeSide)){
          if(sz===1) lots.push(districtBuilding(seed,cx,cz,band,sx,0,null));
        }else if(band<5 || sx===upperSide && sz===upperRow ||
          secondLot && poiType===-1 && sx===-upperSide && sz===-upperRow){
          lots.push(districtBuilding(seed,cx,cz,band,sx,sz,shaft));
        }
      }
    }
    const buildings=lots.map(b=>{
      const onShaft=shaft && b.z===shaft.z;
      const cap=[7,12,16,19,24,27,31][band];
      const rise=Math.floor(lerp(cap*.54,cap,hash(seed+"/"+b.id+"/terrace")/4294967296));
      const permitted=!onShaft && !b.airEntry && !(home && band===0 && b.type===0);
      return Object.assign(b,{raise:permitted?Math.min(rise,b.type>=0?8:rise):0});
    });
    const plan=concoursePlan(seed,cx,cz,band,shaft,complex,buildings);
    const square=top && (poiType===4 || poiType===5 || hash(seed+"/"+cx+"/"+cz+"/public-square")%5===0);
    if(square) plan.accessRamp=publicSquareRamp(plan);
    if(plan.accessRamp){
      const a=plan.accessRamp.a;
      a.y=streetHeight(a.x,a.z,SURFACE_DECK,top?SURFACE_DEPTH:DISTRICT_DEPTH,shaft);
    }
    for(const b of buildings) if(b.type>=0){
      const place=places.find(item=>item.id===b.id);
      if(place) place.y+=b.raise;
    }
    plans.push(plan);
    buildSupport(add,attach,seed,cx,cz,band,core,detailed);
    buildConcourse(add,band,plan,detailed);
    if(top && shaft){
      shuttleDock=surfaceShuttlePier(cx,cz,plan.dock);
      buildSpaceport(add,plan.dock,detailed);
    }
    buildRail(put,band,!complex,detailed);
    if(complex){
      owner=buildingKey(complex.x+":"+complex.z+":"+band+":complex");
      buildComplex(add,band,complex,overhead,detailed);
      const title=band<3?"Многоуровневый грузовой комплекс":"Межрайонный пересадочный комплекс";
      const door=complex.axis==="x"?{x:-119*complex.join,z:0}:{x:0,z:-119*complex.join};
      register({id:cx+":"+cz+":"+band+":entrance",title,type:band<3?1:2,kind:3,
        floors:Math.max(6,Math.floor(overhead/storeyHeight)),w:126,d:108},door.x,door.z,
        complex.axis==="x"?-42*complex.join:0,complex.axis==="z"?-42*complex.join:0);
      owner=0;
      buildComplexRoof(add,attach,complex,band,overhead,ox,oz,detailed,themeDocks);
      if(complex.join===1){
        const long=complex.length*2;
        places.push({id:cx+":"+cz+":"+band+":complex",x:ox+plan.hub.x*.82,z:oz+plan.hub.z*.82,y:level.y,level:band,type:band<3?1:2,title,
          w:complex.axis==="x"?long:complex.width,d:complex.axis==="z"?long:complex.width,
          cx:ox+(complex.axis==="x"?SIZE/2:0),cz:oz+(complex.axis==="z"?SIZE/2:0)});
      }
    }else{
      for(const b of buildings){
        if(b.airEntry){
          const sx=Math.sign(b.x),roof=b.airEntry==="roof";
          const entryFloor=roof?b.floors-1:Math.floor(b.floors*.53);
          const y=(roof?b.floors:entryFloor)*storeyHeight+.14;
          const edge=b.x-sx*b.w*(roof?.62:1)/2;
          const face=roof?b.x-sx*b.w*.62*TOWER_SHOULDER_ROOF_EDGE:edge;
          const pad={x:edge-sx*22,y,z:b.z,w:45,d:27};
          const section: NonNullable<Building["section"]>=[];
          attach({...b,x:face+sx*(roof?towerRoofDoorInset:-2.7),y,centerX:b.x,centerZ:b.z,heading:-sx*Math.PI/2,
            entryFloor,floorHeight:storeyHeight,baseY:level.y,w:b.d,d:b.w,pad,section},build=>{
            buildTower(build,band,b,detailed,section);
            if(detailed) buildTowerLanding(build,pad,face,sx,level.metal,towerStyles[band].trim,roof);
          });
          continue;
        }
        const side=Math.sign(b.x);
        if(b.raise>0){
          const base=band===0?-29:SURFACE_DECK-.65;
          const depth=Math.min(b.d+14,2*(190-Math.abs(b.z)));
          const center=b.x+side*9;
          const inner=shaft && b.type>=0 && b.z>0?51:25;
          const outer=b.raise>21?198:218;
          const width=Math.min(b.w+10,2*TERRACE_CROWN*Math.min(Math.abs(center)-inner,outer-Math.abs(center)));
          addTerrace(add,center,b.z,base,b.raise-.22,width,depth,level.wall);
        }
        if(band>0){
          const h=40+b.raise;
          add(b.x,(b.raise-40)/2,b.z,b.w*.69,h,b.d*.66,level.metal,MAT.panel,true,false,0,"deckHaunch");
        }
        owner=buildingKey(b.id);
        const section: NonNullable<Building["section"]>=[];
        const megablock=band===0 && b.type===-1 && b.floors>2;
        if(b.type===-1 && band<=2){
          const setback=band===0 && !megablock?b.floors:Math.round(b.floors*.64);
          section.push({until:setback-1,w:b.d,d:b.w});
          if(setback<b.floors) section.push({until:b.floors-1,w:b.d*.94,d:b.w*.94});
        }
        register({...b,w:b.d,d:b.w,section:b.type===-1?section:undefined,
          ...(megablock?{floorHeight:storeyHeight,large:true}:{})},b.edge-side*1.6,b.z);
        const raised: AddBox=(x,y,z,...args)=>add(x,y+b.raise,z,...args);
        if(b.type!==-1){
          buildLandmark(raised,b.type,b,side,level.wall,level.metal,detailed);
        }else if(band===0 && !megablock){
          buildShack(raised,b,detailed);
        }else if(band<=2){
          buildIndustrialBlock(raised,band,b,detailed);
        }else{
          buildTower(raised,band,b,detailed,section);
        }
      }
      owner=0;
      const registerLink: Parameters<typeof buildIndustrialLinks>[4]=(a,b,x,z0,z1,w,y)=>{
        const id=a.id+":link";
        const wy=level.y+y,wx=ox+x;
        const doors: Door[]=[];
        for(const [lot,z,heading] of [[a,z0,0],[b,z1,Math.PI]] as const){
          const building=entrances[band].find(entry=>entry.id===lot.id);
          if(!building) return;
          const floor=clamp(Math.round((wy-building.y)/storeyHeight),0,building.floors-1);
          building.doors??=[{x:building.x,y:building.y,z:building.z,floor:0}];
          building.doors.push({x:wx,y:building.y+floor*storeyHeight,z:oz+z,floor,heading,link:id});
          doors.push({x:wx,y:wy,z:oz+z,floor:0,heading:Math.PI-heading,link:lot.id});
        }
        entrances[band].push({id,title:"Межкорпусный переход",x:wx,y:wy,z:oz+z0,centerX:wx,centerZ:oz+(z0+z1)/2,
          heading:0,floors:1,floorHeight:storeyHeight,w,d:z1-z0,type:-1,cx,cz,band,owner:0,doors,connector:true,
          section:[{until:0,w,d:z1-z0}]});
      };
      if(band===1 || band===2) buildIndustrialLinks(add,band,buildings,detailed,registerLink);
      if(band>=3 && !top) buildJoinedPodiums(add,band,buildings,detailed,registerLink);
      if(band===0) fires.push(...buildCamp(add,plan,home,detailed));
      if(square) buildPublicSquare(add,plan,detailed);
    }
    if(top){
      const ramps=plan.accessRamp?[{...plan.accessRamp,width:6.6}]:[];
      for(const {a,b,width} of [...plan.segments,...ramps]){
        const margin=width/2+1;
        const steps=Math.max(1,Math.ceil(distances(a,b)/19));
        for(let i=0;i<steps;i++){
          const x0=lerp(a.x,b.x,i/steps),x1=lerp(a.x,b.x,(i+1)/steps);
          if(Math.max(Math.abs(x0),Math.abs(x1))+margin<57) continue;
          const z0=lerp(a.z,b.z,i/steps),z1=lerp(a.z,b.z,(i+1)/steps);
          const y0=lerp(a.y,b.y,i/steps),y1=lerp(a.y,b.y,(i+1)/steps);
          access.push([Math.min(x0,x1)-margin,Math.max(x0,x1)+margin,level.y+Math.min(y0,y1)-.9,
            level.y+Math.max(y0,y1)+4.8,Math.min(z0,z1)-margin,Math.max(z0,z1)+margin]);
        }
      }
      for(const p of plan.joints){
        if(Math.abs(p.x)+p.w/2<57) continue;
        access.push([p.x-p.w/2-1,p.x+p.w/2+1,level.y+p.y-.9,level.y+p.y+4.8,p.z-p.d/2-1,p.z+p.d/2+1]);
      }
      buildRidgeCanyon(add,access,solids[band],seed,cx,cz,shaft,detailed,themeDocks,places);
    }
  }
  for(const {a,b,band} of districtStreets){
    const steps=Math.max(1,Math.ceil(distances(a,b)/24));
    for(let i=0;i<steps;i++){
      const start=i/steps,end=(i+1)/steps;
      const x0=lerp(a.x,b.x,start),x1=lerp(a.x,b.x,end);
      const z0=lerp(a.z,b.z,start),z1=lerp(a.z,b.z,end);
      const y=LEVELS[band].y+a.y;
      access.push([Math.min(x0,x1)-9,Math.max(x0,x1)+9,y-.12,y+5.5,Math.min(z0,z1)-9,Math.max(z0,z1)+9]);
    }
  }
  // Docks can belong to a whole plaza, independently of its walk-in doors.
  for(const dock of themeDocks){
    const x=dock.x-ox,z=dock.z-oz,margin=4;
    access.push([x-dock.w/2-margin,x+dock.w/2+margin,dock.y+.15,dock.y+160,
      z-dock.d/2-margin,z+dock.d/2+margin]);
  }
  for(const build of canyonBuilders) build();
  return {cx,cz,ox,oz,bands,solids,surfaces,places,shaft,plans,entrances,deckEntrances,themeDocks,powerTerminals,districtStreets,fires,detailed,shuttleDock};
}

export {
  THEMED_LEVELS, themedAltitude, themedAt, buildingKey, newAltitude, CITY_FLOOR, WASTE_LIMIT,
  SURFACE_DECK, SURFACE_DEPTH, DISTRICT_DEPTH, SITES, MAT, landHeight, chunkCoord, clamp, lerp,
  smoothstep, distances, chunkKey, levelAt, hash, randomFor, shaftSector, shaftIn, nearestShaft,
  buildSector,
};
export type Sector = ReturnType<typeof buildSector>;
