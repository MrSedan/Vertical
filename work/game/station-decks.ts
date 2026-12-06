import { MAT, lerp } from "../world/world.ts";
import type { HorizontalPoint } from "../world/world-types.ts";
import { blocksInterior, type RoomObstacle, type RoomWorker } from "./interior-layout.ts";
import type { AddRoomBox } from "./interiors.ts";
import { residentProfiles } from "./residents.ts";
import { furnishRingHub, furnishStationBay, furnishTradeHall, type StationPost } from "./station-furnishings.ts";

type WalkArea = HorizontalPoint & { w: number; d: number; angle: number; ellipse?: true };
type StationRoom = WalkArea & { door: HorizontalPoint };
type StationType = 0 | 1 | 2;
type StationDeck = { areas: WalkArea[]; rooms: StationRoom[]; lift: HorizontalPoint; crew: StationPost[] };

const stationDecks=[
  ["Жилое кольцо","Общественное кольцо","Служебное кольцо"],
  ["Торговый ярус","Жилой ярус","Служебный ярус"],
  ["Терминал верфи","Мастерские","Палуба экипажа"],
] as const;
const stationDeckHeights=[0,24,48],stationDeckHeight=19.2;
const stationDeckHatchZ=194.35,shipyardDeckHatchZ=-416;
const ringRadius=439,ringCenter=-130,ringSegments=16;
const metal=0x475967,trim=0x283d4c,ivory=0xc6d4d7;
const accents=[0x8feaff,0xffcb8b,0xff9273];
const hullPaint=[0x637b93,0x887d70,0x736e72];

function stationWalkable(deck: StationDeck,x: number,z: number){
  return deck.areas.some(area=>{
    const dx=x-area.x,dz=z-area.z,c=Math.cos(area.angle),s=Math.sin(area.angle);
    const u=dx*c-dz*s,v=dx*s+dz*c;
    return area.ellipse?(2*u/area.w)**2+(2*v/area.d)**2<=1:Math.abs(u)<=area.w/2 && Math.abs(v)<=area.d/2;
  });
}

function buildStationDeck(type: StationType,floor: number,add: AddRoomBox): StationDeck{
  const light=accents[type],wall=hullPaint[type],height=stationDeckHeight;
  const areas: WalkArea[]=[],rooms: StationRoom[]=[],crew: StationPost[]=[];
  const point=(x: number,z: number)=>({x,z});
  const patch=(x: number,z: number,w: number,d: number,angle=0)=>{
    areas.push({x,z,w,d,angle});
    const y=areas.length*.0003;
    add(x,-.3+y,z,w,.6,d,metal,MAT.deck,false,"",angle);
    add(x,height+y,z,w+.16,.5,d,wall,MAT.panel,false,"",angle);
  };
  const line=(a: HorizontalPoint,b: HorizontalPoint,y: number,w: number,h: number,color: number,mat: number,solid=false)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
    if(length<.1) return;
    add((a.x+b.x)/2,y,(a.z+b.z)/2,w,h,length+.06,color,mat,solid,"",Math.atan2(dx,dz));
  };
  const sideWall=(a: HorizontalPoint,b: HorizontalPoint,gap?: [number,number],head=height-1.9,yaw?: number)=>{
    if(!gap){
      line(a,b,height/2,.68,height,wall,MAT.panel,true);
      line(a,b,.41,.83,.82,trim,MAT.steel);
      line(a,b,5.25,.78,.26,metal,MAT.steel);
      return;
    }
    const p=(t: number)=>point(lerp(a.x,b.x,t),lerp(a.z,b.z,t));
    const [start,end]=gap;
    if(start>0) line(a,p(start),height/2,.68,height,wall,MAT.panel,true);
    if(end<1) line(p(end),b,height/2,.68,height,wall,MAT.panel,true);
    line(p(start),p(end),(height+head)/2,.86,height-head,metal,MAT.steel);
    const center=p((start+end)/2),span=Math.hypot(b.x-a.x,b.z-a.z)*(end-start)+2;
    const facing=yaw??Math.atan2(b.x-a.x,b.z-a.z)+Math.PI/2;
    add(center.x,head/2,center.z,span,head+.04,.93,wall,MAT.panel,false,"stationPortalInfill",facing);
    add(center.x,head/2,center.z,span,head,2.4,ivory,MAT.steel,false,"stationBulkhead",facing);
    for(const side of [-1,1]){
      const pad=side*span*.462;
      add(center.x+pad*Math.cos(facing),1.1,center.z-pad*Math.sin(facing),span*.077,2.2,2.4,trim,MAT.steel,true,"",facing);
    }
  };
  const aisle=(a: HorizontalPoint,b: HorizontalPoint,width: number,guard: boolean)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
    const at=(u: number,t: number)=>point(lerp(a.x,b.x,t)+u*dz/length,lerp(a.z,b.z,t)-u*dx/length);
    const count=Math.ceil(length/23);
    const center=at(0,.5);
    add(center.x,14.25,center.z,width+.42,9.5,length+.28,wall,MAT.steel,false,"stationCanopy",angle);
    line(a,b,.023,width*.43,.024,trim,MAT.deck);
    for(const s of [-1,1]){
      line(at(s*width*.225,0),at(s*width*.225,1),.039,.14,.026,light,MAT.light);
      line(at(s*width*.32,0),at(s*width*.32,1),15.95,.21,.12,light,MAT.light);
    }
    for(let i=0;i<count;i++){
      const t=(i+.5)/count,p=at(0,t);
      add(p.x,13.9,p.z,width+.23,10.0,1.24,ivory,MAT.steel,false,"stationCanopy",angle);
      if(guard) for(const side of [-1,1]){
        const foot=at(side*width*.459,t);
        add(foot.x,5.5,foot.z,width*.09,11,1.24,trim,MAT.steel,true,"",angle);
        add(foot.x,5.55,foot.z,width*.093,5.35,1.28,ivory,MAT.steel,false,"facadePier",angle);
      }
      if(!guard || i%3!==0) continue;
      const s=i%2===0?1:-1,yaw=angle-s*Math.PI/2,offset=t+3.6/length;
      for(const side of [-1,1]){
        const panel=at(side*(width/2-.48),offset);
        add(panel.x,4.2,panel.z,.34,4.6,6.0,trim,MAT.steel,false,"ringArmor",angle);
      }
      const rest=at(s*(width/2-2.0),offset);
      add(rest.x,.47,rest.z,4.7,.94,1.3,ivory,MAT.steel,true,"marketBench",yaw);
      const post=at(-s*(width/2-2.0),offset);
      add(post.x,.83,post.z,2.4,1.66,1.55,ivory,MAT.steel,true,"stationConsole",yaw+Math.PI);
      const worker=at(-s*(width/2-3.49),offset);
      crew.push({...worker,yaw});
    }
  };
  const corridor=(a: HorizontalPoint,b: HorizontalPoint,width: number,guard=true)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
    patch((a.x+b.x)/2,(a.z+b.z)/2,width,length+.45,angle);
    aisle(a,b,width,guard);
    if(guard) for(const side of [-1,1]){
      const x=side*dz/length*width/2,z=-side*dx/length*width/2;
      sideWall(point(a.x+x,a.z+z),point(b.x+x,b.z+z));
    }
  };
  const endHatch=(x: number,z: number,width: number)=>{
    sideWall(point(x-width/2,z),point(x+width/2,z));
    add(x,1.9,z-.41,6.6,3.8,.24,metal,MAT.steel);
    add(x,3.86,z-.56,6.8,.14,.12,light,MAT.light);
    add(x,4.69,z-.59,3.6,.96,.18,0xffffff,MAT.sign+14);
  };
  const opening=(length: number,center: number,half: number): [number,number]=>
    [(center-half)/length,(center+half)/length];
  const moduleRoom=(at: (x: number,z: number)=>HorizontalPoint,angle: number,width: number,length: number,index: number)=>{
    const center=at(width/2,0),door=at(0,0),room={...center,w:width,d:length,angle,door};
    rooms.push(room);
    patch(center.x,center.z,width+.36,length,angle);
    const half=length/2;
    const halfDoor=type===2?18:10,head=type===2?12:10.5;
    const front=at(-1,0),yaw=Math.atan2(front.x-door.x,front.z-door.z);
    sideWall(at(0,-half),at(0,half),opening(length,half,halfDoor),head,yaw);
    sideWall(at(0,-half),at(width,-half));
    sideWall(at(0,half),at(width,half));
    const left=at(width,-half),right=at(width,half);
    line(left,right,.65,.79,1.3,metal,MAT.steel,true);
    line(left,right,6.45,.31,10.3,0x829fae,MAT.glazing,true);
    line(left,right,(height+11.6)/2,.85,height-11.6,wall,MAT.panel,true);
    for(const f of [-.8,-.4,0,.4,.8]){
      const post=at(width-.2,half*f);
      add(post.x,6.3,post.z,1.35,12.6,1.1,metal,MAT.steel,true,"",angle);
    }
    const sign=type===2?floor<2?5:6:floor===2?10:floor===1?4:7;
    const fascia=at(-1.3,0);
    add(fascia.x,head+.82,fascia.z,5.4,2.33,.28,0xffffff,MAT.sign+sign,false,"",yaw);
    furnishStationBay(add,crew,at,yaw,width,length,height,type,floor,index,light,wall);
  };

  if(type===0){
    const hub=point(0,ringCenter);
    const corridorWidth=16,skew=Math.PI/ringSegments;
    const lean=Math.tan(skew),diagonalHalf=corridorWidth/(2*Math.cos(skew));
    patch(hub.x,hub.z,92,94);
    sideWall(point(-46,ringCenter-47),point(46,ringCenter-47),opening(92,46+47*lean,diagonalHalf));
    sideWall(point(-46,ringCenter+47),point(46,ringCenter+47),floor===0?opening(92,46,corridorWidth/2):undefined);
    sideWall(point(-46,ringCenter-47),point(-46,ringCenter+47),opening(94,47-46*lean,diagonalHalf));
    sideWall(point(46,ringCenter-47),point(46,ringCenter+47),opening(94,47+46*lean,diagonalHalf));
    for(const x of [-34,34]) for(const z of [-35,35]){
      add(x,height/2,ringCenter+z,3.4,height,3.4,ivory,MAT.steel,true,"facadePier");
      add(x,height*.71,ringCenter+z,3.9,.26,3.9,light,MAT.light,false,"octRim");
    }
    furnishRingHub(add,crew,ringCenter,height,light);
    if(floor===0){
      corridor(point(0,ringCenter+46),point(0,stationDeckHatchZ),corridorWidth);
      endHatch(0,stationDeckHatchZ,corridorWidth);
    }
    const vertex=(i: number,r: number)=>point(Math.sin(i*Math.PI*2/ringSegments)*r,ringCenter+Math.cos(i*Math.PI*2/ringSegments)*r);
    const trim=10.4/Math.cos(Math.PI/ringSegments);
    for(let i=0;i<ringSegments;i++){
      const a=vertex(i,ringRadius),b=vertex(i+1,ringRadius);
      const length=Math.hypot(b.x-a.x,b.z-a.z),tx=(b.x-a.x)/length,tz=(b.z-a.z)/length;
      const nx=-tz,nz=tx,x=(a.x+b.x)/2,z=(a.z+b.z)/2,angle=Math.atan2(tx,tz);
      const at=(u: number,v: number)=>point(x+(u+10.4)*nx+tx*v,z+(u+10.4)*nz+tz*v);
      patch(x,z,21.5,length+9,angle);
      aisle(a,b,21.5,false);
      const outsideA=vertex(i,ringRadius+trim),outsideB=vertex(i+1,ringRadius+trim);
      sideWall(outsideA,lerpPoint(outsideA,outsideB,.32));
      sideWall(lerpPoint(outsideA,outsideB,.68),outsideB);
      const roomLength=Math.hypot(outsideB.x-outsideA.x,outsideB.z-outsideA.z)*.36;
      moduleRoom(at,angle,34,roomLength,i);
      const innerA=vertex(i,ringRadius-trim),innerB=vertex(i+1,ringRadius-trim);
      if(i===3 || i===7 || i===11){
        const from=point(nx*45,ringCenter+nz*45);
        const to=point(x-nx*9.95,z-nz*9.95);
        const innerLength=Math.hypot(innerB.x-innerA.x,innerB.z-innerA.z);
        sideWall(innerA,innerB,opening(innerLength,innerLength/2,corridorWidth/2));
        corridor(from,to,corridorWidth);
      }else sideWall(innerA,innerB);
    }
    return {areas,rooms,crew,lift:point(19,ringCenter+12)};
  }

  if(type===1){
    const center=-90,rx=168,rz=216,halfEntry=8.5;
    const at=(a: number,r=1)=>point(rx*r*Math.sin(a),center+rz*r*Math.cos(a));
    const entryAngle=floor===0?Math.asin(halfEntry/rx):0;
    const span=Math.PI*2-entryAngle*2,bays=48;
    areas.push({x:0,z:center,w:rx*2-.5,d:rz*2-.5,angle:0,ellipse:true});
    add(0,-.3,center,rx*2,.6,rz*2,metal,MAT.deck,false,"tradeHallFloor");
    // The flat insert uses the same recessed lift threshold as the other decks.
    add(0,-.299,center,rx*.25+.06,.6,rz*.24+.06,0x69716e,MAT.deck);
    add(0,14.28,center,rx*2+.6,10.36,rz*2+.6,wall,MAT.panel,false,"tradeHallVault");
    for(let i=0;i<bays;i++){
      const a=at(entryAngle+i*span/bays),b=at(entryAngle+(i+1)*span/bays);
      line(a,b,.72,1.08,1.44,trim,MAT.steel,true);
      line(a,b,5.03,.33,7.18,0x9ca9a5,MAT.glazing,true);
      line(a,b,9.28,1.28,1.42,ivory,MAT.panel);
      line(a,b,8.52,.62,.12,light,MAT.light);
      const yaw=Math.atan2(-a.x,center-a.z);
      add(a.x,5.15,a.z,1.56,10.3,1.84,ivory,MAT.steel,true,"facadePier",yaw);
      const p=at(entryAngle+i*span/bays,.746),q=at(entryAngle+(i+1)*span/bays,.746);
      line(p,q,.021,.18,.042,light,MAT.light);
    }
    if(floor===0){
      const right=at(entryAngle),left=at(-entryAngle);
      sideWall(left,right,[0,1],11.6,0);
      corridor(point(0,right.z-.35),point(0,stationDeckHatchZ),halfEntry*2);
      endHatch(0,stationDeckHatchZ,halfEntry*2);
    }
    furnishTradeHall(add,crew,at,center,rx,rz,floor,light);
    return {areas,rooms,crew,lift:point(13,-104)};
  }

  corridor(point(-275,-520),point(275,-520),25,false);
  let start=-275;
  for(const [i,x] of [-245,-185,-125,-65,-5,55,115,175,235].entries()){
    sideWall(point(start,-532.5),point(x-26,-532.5));
    moduleRoom((u,v)=>point(x+v,-532.5-u),Math.PI/2,46,52,i);
    start=x+26;
  }
  sideWall(point(start,-532.5),point(275,-532.5));
  if(floor===0){
    const yardCorridorWidth=17;
    const innerWall=100-yardCorridorWidth/2;
    for(const side of [-1,1]){
      corridor(point(side*100,-509.4),point(side*100,shipyardDeckHatchZ),yardCorridorWidth);
      endHatch(side*100,shipyardDeckHatchZ,yardCorridorWidth);
      sideWall(point(side*innerWall,-507.5),point(side*275,-507.5),[0,yardCorridorWidth/(275-innerWall)]);
    }
    sideWall(point(-innerWall,-507.5),point(innerWall,-507.5));
  }else sideWall(point(-275,-507.5),point(275,-507.5));
  for(const side of [-1,1]){
    sideWall(point(side*275,-507.5),point(side*275,-532.5));
  }
  return {areas,rooms,crew,lift:point(0,-518)};
}

function lerpPoint(a: HorizontalPoint,b: HorizontalPoint,t: number): HorizontalPoint{
  return {x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t)};
}

function stationWorkers(deck: StationDeck,obstacles: RoomObstacle[],seed: ()=>number): RoomWorker[]{
  return deck.crew.filter(({x,z})=>stationWalkable(deck,x,z) && !blocksInterior(obstacles,x,0,z,.33))
    .map(post=>({...post,y:.02,kind:Math.floor(seed()*residentProfiles.length),offset:seed()*8}));
}

export { buildStationDeck, stationDeckHeight, stationDeckHeights, stationDeckHatchZ, shipyardDeckHatchZ, stationDecks, stationWalkable, stationWorkers, ringRadius, ringCenter, ringSegments };
export type { StationDeck, StationType };
