import type { RaisedLot } from "./districts.ts";
import { SIZE, STAIRS_START, STOP_X, TOP } from "./world-constants.ts";
import { SURFACE_DECK, distances, lerp, randomFor, shaftIn } from "./world.ts";
import type { HorizontalPoint, LandingPad, Position, Shaft } from "./world-types.ts";

type Complex = HorizontalPoint & { axis: "x" | "z"; join: 1 | -1; length: number; width: number };
type ConcoursePad = HorizontalPoint & { y?: number; w: number; d: number };
type ConcourseSegment<P extends HorizontalPoint> = {
  a: P; b: P; dx: number; dz: number; length: number; width: number; railStart: number; railEnd: number;
};
type Concourse = {
  dock: ConcoursePad;
  segments: ConcourseSegment<HorizontalPoint & { y?: number }>[];
  joints: ConcoursePad[];
  court?: ConcoursePad | null;
  accessRamp?: { a: Position; b: Position };
};
type ConcoursePlan = Concourse & {
  hub: Position;
  dock: LandingPad;
  segments: ConcourseSegment<Position>[];
  joints: LandingPad[];
  complex: Complex | null;
};
type PathPoint = Position & ({ w: number; d: number } | { w?: never; d?: never });

function complexAt(seed: string,cx: number,cz: number,band: number): Complex | null{
  if(band===TOP) return null;
  const gx=Math.floor(cx/3),gz=Math.floor(cz/3);
  const x0=gx*3,z0=gz*3;
  const r=randomFor(seed,gx,gz,"complex-"+band);
  const forced=gx===0 && gz===0 && (band===0 || band===2);
  if(!forced && r()>[.91,.81,.72,.56,.34,.12][band]) return null;
  const axis=forced || r()<.55?"x":"z";
  const along=forced?1:Math.floor(r()*2), across=forced?0:Math.floor(r()*3);
  const x=x0+(axis==="x"?along:across),z=z0+(axis==="z"?along:across);
  const dx=Number(axis==="x"),dz=Number(axis==="z");
  if((x===0 && z===0) || shaftIn(seed,x,z) || shaftIn(seed,x+dx,z+dz)) return null;
  const first=cx===x && cz===z;
  if(!first && (cx!==x+dx || cz!==z+dz)) return null;
  return {x,z,axis,join:first?1:-1,length:342,width:[376,362,348,286,274,264][band]};
}

function circuitSpan(seed: string,cell: number,axis: "x" | "z"){
  const start=Math.floor((cell-1)/10)*10+1;
  const split=start+4+Math.floor(randomFor(seed,start,0,"city-streets/"+axis)()*3);
  return cell<split?[start,split-1] as const:[split,start+9] as const;
}

function streetCircuit(seed: string,cx: number,cz: number){
  const [west,east]=circuitSpan(seed,cx,"x"),[north,south]=circuitSpan(seed,cz,"z");
  const cross=randomFor(seed,west,north,"street-crossing");
  const branch=cross()<.72?west+1+Math.floor(cross()*(east-west-1)):null;
  return {west,east,north,south,branch};
}

const groundStreetInset=108;

function circuitStreet(seed: string,cx: number,cz: number,z: number,inset=0): HorizontalPoint[]{
  const {west,east,north,south}=streetCircuit(seed,cx,cz),edge=SIZE/2;
  const x=cx===west?inset:-inset;
  if(cz===north || cz===south){
    if(cx===west || cx===east) return [{x,z:cz===north?edge:-edge},{x,z},{x:cx===west?edge:-edge,z}];
    return [{x:-edge,z},{x:edge,z}];
  }
  return cx===west || cx===east?[{x,z:-edge},{x,z:edge}]:[];
}

function circuitBranch(seed: string,cx: number,cz: number,z: number,inset=0): HorizontalPoint[]{
  const {branch,north,south}=streetCircuit(seed,cx,cz),edge=SIZE/2;
  if(cx!==branch) return [];
  if(cz===north || cz===south) return [{x:inset,z:cz===north?edge:-edge},{x:inset,z}];
  return [{x:inset,z:-edge},{x:inset,z:edge}];
}

function streetWallCorner(seed: string,cx: number,cz: number){
  const {west,east,north,south}=streetCircuit(seed,cx,cz);
  return cx===west && cz===north || cx===east && cz===south;
}

function namedStreetZ(id: string | undefined){
  return id==="buried"?88:-21;
}

function concoursePlan(seed: string,cx: number,cz: number,band: number,shaft: Shaft | null,complex: Complex | null,buildings: RaisedLot[]): ConcoursePlan{
  const r=randomFor(seed,cx,cz,"concourse-"+band);
  const home=cx===0 && cz===0;
  const point=(x: number,z: number,y=0)=>({x,z,y});
  const hub=complex?(complex.axis==="x"?point(-170*complex.join,0):point(0,-170*complex.join))
    :home && band===0?point(8,55):point(lerp(-8,9,r()),shaft?48:lerp(-10,14,r()));
  const dock={...hub,w:complex && complex.axis==="x"?44:57,d:complex && complex.axis==="z"?44:57};
  const segments: ConcourseSegment<Position>[]=[],joints: LandingPad[]=[];
  const junction=(x: number,z: number,w=22,d=22,y=0)=>{
    const pad={x,z,w,d,y};
    joints.push(pad);
    return pad;
  };
  const path=(from: PathPoint,to: PathPoint,width: number,farTrim=3,lot: RaisedLot | null=null)=>{
    const length=distances(from,to);
    if(length<.1) return;
    const dx=(to.x-from.x)/length,dz=(to.z-from.z)/length;
    const edge=(p: PathPoint)=>p.w?Math.min(p.w/2/(Math.abs(dx)||.001),p.d/2/(Math.abs(dz)||.001)):0;
    const overlap=from.y===to.y?3:.08;
    const start=Math.min(length*.46,Math.max(0,edge(from)-overlap));
    const end=Math.min(length*.40,Math.max(0,edge(to)-overlap));
    if(lot) to.y=lot.raise=Math.max(0,Math.min(lot.raise,Math.floor((length-start-end)*.17)));
    const a=point(from.x+dx*start,from.z+dz*start,from.y);
    const b=point(to.x-dx*end,to.z-dz*end,to.y);
    segments.push({a,b,dx,dz,length:length-start-end,width,railStart:from.w?5.5:2,railEnd:to.w?5.5:farTrim});
  };
  if(complex){
    const from=(u: number,v: number)=>complex.axis==="x"?point(complex.join*u,v):point(v,complex.join*u);
    path(dock,from(-105,0),18,10);
    return {hub,dock,segments,joints,complex};
  }
  for(const side of [-1,1]){
    const lots=buildings.filter(b=>Math.sign(b.x)===side && !b.airEntry);
    const hasLandmark=lots.some(b=>b.type>=0);
    const industrial=band===1 || band===2;
    const near=lots.length?Math.min(...lots.map(lot=>Math.abs(lot.edge))):77;
    const split=junction(side*(hasLandmark?35:Math.min(59,near-14)),hub.z+side*6,20,25);
    path(dock,split,14);
    if(shaft && band>0){
      const elbow=junction(side*113,-28,23,23);
      if(hasLandmark && lots.some(b=>b.type>=0 && b.z>0)){
        const corner=junction(side*37,12,16,16);
        path(split,corner,13);
        const turn=junction(side*37,-28,20,20);
        path(corner,turn,13);
        path(turn,elbow,13);
      }else{
        const turn=junction(side*43,-28,20,20);
        path(split,turn,13);
        path(turn,elbow,13);
      }
      path(elbow,point(side*113,shaft.z+12),14,9);
    }
    for(const b of lots){
      const north=shaft && band>0 && b.z===shaft.z?shaft:null;
      const porch=junction(b.edge-side*8,b.z,16,b.type>=0?25:20,b.raise);
      path(north?point(side*124,north.z):split,porch,b.type>=0?15:11,3,b);
      const end=b.type<0 && (industrial || band===0 && b.floors>2)?b.edge-side*1.6:b.edge+side*3;
      path(porch,point(end,b.z,b.raise),11,3);
    }
  }
  if(shaft && band===0) path(dock,point(0,shaft.z+11),12,8);
  const station=point(STOP_X,STAIRS_START+.12);
  if(band===0){
    path(dock,station,12,4);
    return {hub,dock,segments,joints,complex};
  }
  const bend=junction(lerp(-17,-9,r()),lerp(103,120,r()),17,18);
  path(dock,bend,12);
  path(bend,station,11,4);
  const accessRamp={
    a:point(dock.x+10,dock.z+dock.d/2+39,SURFACE_DECK),
    b:point(dock.x+10,dock.z+dock.d/2-.16)
  };
  let court: LandingPad | null=null;
  if(!shaft){
    const side=r()<.5?-1:1;
    const turn=junction(side*lerp(10,17,r()),lerp(-45,-37,r()),17,19);
    court=junction(side*lerp(15,22,r()),lerp(-112,-90,r()),23,22);
    path(dock,turn,9);
    path(turn,court,8.5);
  }
  return {hub,dock,segments,joints,complex,court,accessRamp};
}

export { circuitBranch, circuitStreet, complexAt, concoursePlan, groundStreetInset, namedStreetZ, streetCircuit, streetWallCorner };
export type { Complex, Concourse, ConcoursePad, ConcoursePlan };
