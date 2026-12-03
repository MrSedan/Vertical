import { MAT, lerp } from "../world/world.ts";
import type { HorizontalPoint } from "../world/world-types.ts";
import type { AddRoomBox } from "./interiors.ts";

type WalkArea = HorizontalPoint & { w: number; d: number; angle: number };
type StationRoom = WalkArea & { door: HorizontalPoint };
type StationType = 0 | 1 | 2;
type StationDeck = { areas: WalkArea[]; rooms: StationRoom[]; lift: HorizontalPoint };

const stationDecks=[
  ["Жилое кольцо","Общественное кольцо","Служебное кольцо"],
  ["Торговый ярус","Жилой ярус","Служебный ярус"],
  ["Терминал верфи","Мастерские","Палуба экипажа"],
] as const;
const stationDeckHeights=[0,12,24];
const stationDeckHatchZ=194.35,shipyardDeckHatchZ=-416;
const ringRadius=439,ringCenter=-130,ringSegments=16;
const wall=0x455b70,metal=0x435361,height=8.6;
const accents=[0x8feaff,0xffcb8b,0xff9273];

function stationWalkable(deck: StationDeck,x: number,z: number){
  return deck.areas.some(area=>{
    const dx=x-area.x,dz=z-area.z,c=Math.cos(area.angle),s=Math.sin(area.angle);
    return Math.abs(dx*c-dz*s)<=area.w/2 && Math.abs(dx*s+dz*c)<=area.d/2;
  });
}

function buildStationDeck(type: StationType,floor: number,add: AddRoomBox): StationDeck{
  const light=accents[type],areas: WalkArea[]=[],rooms: StationRoom[]=[];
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
  const sideWall=(a: HorizontalPoint,b: HorizontalPoint,opening?: [number,number])=>{
    if(!opening){
      line(a,b,height/2,.68,height,wall,MAT.panel,true);
      return;
    }
    const p=(t: number)=>point(lerp(a.x,b.x,t),lerp(a.z,b.z,t));
    const [start,end]=opening;
    if(start>0) line(a,p(start),height/2,.68,height,wall,MAT.panel,true);
    if(end<1) line(p(end),b,height/2,.68,height,wall,MAT.panel,true);
    line(p(start),p(end),height-.95,.86,1.9,metal,MAT.steel);
    line(p(start),p(end),height-1.94,.39,.11,light,MAT.light);
  };
  const corridor=(a: HorizontalPoint,b: HorizontalPoint,width: number,guard=true)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);
    patch((a.x+b.x)/2,(a.z+b.z)/2,width,length+.45,angle);
    line(a,b,.027,.24,.055,light,MAT.light);
    if(guard) for(const side of [-1,1]){
      const x=side*dz/length*width/2,z=-side*dx/length*width/2;
      sideWall(point(a.x+x,a.z+z),point(b.x+x,b.z+z));
    }
  };
  const endHatch=(x: number,z: number,width: number)=>{
    sideWall(point(x-width/2,z),point(x+width/2,z));
    if(floor!==0) return;
    add(x,1.9,z-.41,6.6,3.8,.24,metal,MAT.steel);
    add(x,3.86,z-.56,6.8,.14,.12,light,MAT.light);
  };
  const opening=(length: number,center: number,half: number): [number,number]=>
    [(center-half)/length,(center+half)/length];
  const moduleRoom=(at: (x: number,z: number)=>HorizontalPoint,angle: number,width: number,length: number,program: number)=>{
    const center=at(width/2,0),door=at(0,0),room={...center,w:width,d:length,angle,door};
    rooms.push(room);
    patch(center.x,center.z,width+.36,length,angle);
    const half=length/2;
    sideWall(at(0,-half),at(0,half),[.5-2.25/length,.5+2.25/length]);
    sideWall(at(0,-half),at(width,-half));
    sideWall(at(0,half),at(width,half));
    const left=at(width,-half),right=at(width,half);
    line(left,right,.79,.72,1.58,metal,MAT.steel,true);
    line(left,right,3.54,.38,3.94,0x829fae,MAT.glazing,true);
    line(left,right,(height+5.51)/2,.72,height-5.51,wall,MAT.panel,true);
    for(const z of [-half*.8,0,half*.8]){
      const post=at(width,z);
      add(post.x,3.52,post.z,.78,4.0,.62,metal,MAT.steel,true,"",angle);
    }
    for(const z of [-half*.56,half*.56]){
      const p=at(width*.65,z);
      const shape=["propBench","propCargo","propPanel","tank"][(floor+program)%4];
      add(p.x,1.02,p.z,Math.min(width*.4,9),2.04,Math.min(length*.24,9),[0x718984,0x966d50,0x62798b,0x617b73][(floor+program)%4],
        MAT.steel,true,shape,angle);
    }
    const sign=at(.61,0);
    add(sign.x,height-1.2,sign.z,.27,.87,3.8,light,MAT.light,false,"",angle);
    line(at(width*.83,-half*.73),at(width*.83,half*.73),height-.32,.45,.18,light,MAT.light);
  };

  if(type===0){
    const hub=point(0,ringCenter);
    const corridorWidth=16,skew=Math.PI/ringSegments;
    const lean=Math.tan(skew),diagonalHalf=corridorWidth/(2*Math.cos(skew));
    patch(hub.x,hub.z,92,94);
    sideWall(point(-46,ringCenter-47),point(46,ringCenter-47),opening(92,46+47*lean,diagonalHalf));
    sideWall(point(-46,ringCenter+47),point(46,ringCenter+47),opening(92,46,corridorWidth/2));
    sideWall(point(-46,ringCenter-47),point(-46,ringCenter+47),opening(94,47-46*lean,diagonalHalf));
    sideWall(point(46,ringCenter-47),point(46,ringCenter+47),opening(94,47+46*lean,diagonalHalf));
    for(const x of [-34,34]) for(const z of [-35,35]){
      add(x,3.9,ringCenter+z,2.4,7.8,2.4,metal,MAT.steel,true,"facadePier");
      add(x,7.76,ringCenter+z,3.1,.22,3.1,light,MAT.light,false,"octRim");
    }
    corridor(point(0,ringCenter+46),point(0,stationDeckHatchZ),corridorWidth);
    endHatch(0,stationDeckHatchZ,corridorWidth);
    const vertex=(i: number,r: number)=>point(Math.sin(i*Math.PI*2/ringSegments)*r,ringCenter+Math.cos(i*Math.PI*2/ringSegments)*r);
    const trim=10.4/Math.cos(Math.PI/ringSegments);
    for(let i=0;i<ringSegments;i++){
      const a=vertex(i,ringRadius),b=vertex(i+1,ringRadius);
      const length=Math.hypot(b.x-a.x,b.z-a.z),tx=(b.x-a.x)/length,tz=(b.z-a.z)/length;
      const nx=-tz,nz=tx,x=(a.x+b.x)/2,z=(a.z+b.z)/2,angle=Math.atan2(tx,tz);
      const at=(u: number,v: number)=>point(x+(u+10.4)*nx+tx*v,z+(u+10.4)*nz+tz*v);
      patch(x,z,21.5,length+9,angle);
      line(a,b,.028,.28,.05,light,MAT.light);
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
    return {areas,rooms,lift:point(19,ringCenter+12)};
  }

  if(type===1){
    corridor(point(0,-91),point(0,stationDeckHatchZ),17);
    endHatch(0,stationDeckHatchZ,17);
    patch(0,-101,32,20);
    sideWall(point(-16,-111),point(16,-111));
    for(const side of [-1,1]){
      sideWall(point(side*8.5,-91),point(side*16,-91));
      corridor(point(side*16,-101),point(side*149,-101),20);
      corridor(point(side*151,-351),point(side*151,143),26,false);
      const w=side*164;
      const positions=[-318,-246,-172,-31,47,114];
      let start=-351;
      for(const [i,z] of positions.entries()){
        sideWall(point(w,start),point(w,z-29));
        moduleRoom((u,v)=>point(w+side*u,z+v),0,61,58,i);
        start=z+29;
      }
      if(start<143) sideWall(point(w,start),point(w,143));
      for(const [a,b] of [[-351,-111],[-91,143]]){
        sideWall(point(side*138,a),point(side*138,b));
      }
      for(const z of [-351,143]) sideWall(point(side*138,z),point(w,z));
    }
    return {areas,rooms,lift:point(13,-104)};
  }

  corridor(point(-275,-520),point(275,-520),25,false);
  let start=-275;
  for(const [i,x] of [-245,-185,-125,-65,-5,55,115,175,235].entries()){
    sideWall(point(start,-532.5),point(x-26,-532.5));
    moduleRoom((u,v)=>point(x+v,-532.5-u),Math.PI/2,46,52,i);
    start=x+26;
  }
  sideWall(point(start,-532.5),point(275,-532.5));
  const yardCorridorWidth=17;
  for(const side of [-1,1]){
    corridor(point(side*100,-509.4),point(side*100,shipyardDeckHatchZ),yardCorridorWidth);
    endHatch(side*100,shipyardDeckHatchZ,yardCorridorWidth);
    sideWall(point(side*(100+yardCorridorWidth/2),-507.5),point(side*275,-507.5));
    sideWall(point(side*275,-507.5),point(side*275,-532.5));
  }
  const aisle=100-yardCorridorWidth/2;
  sideWall(point(-aisle,-507.5),point(aisle,-507.5));
  return {areas,rooms,lift:point(0,-518)};
}

function lerpPoint(a: HorizontalPoint,b: HorizontalPoint,t: number): HorizontalPoint{
  return {x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t)};
}

export { buildStationDeck, stationDeckHeights, stationDeckHatchZ, shipyardDeckHatchZ, stationDecks, stationWalkable, ringRadius, ringCenter, ringSegments };
export type { StationDeck, StationType };
