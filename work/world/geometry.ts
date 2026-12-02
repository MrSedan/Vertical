import "../assets/street-assets.js";
import "../assets/modular-assets.js";
import { models } from "../assets/asset-meshes.js";
import {
  RAIL_Y, SHAFT_FLOOR_RADIUS, SHAFT_GATE, SHAFT_RADIUS, SHAFT_RAIL_RADIUS, SHAFT_WALL_RADIUS,
  SHAFT_Z, SIZE, STAIRS_BASE, STAIRS_DEPTH,
} from "./world-constants.ts";
import { clamp } from "./world.ts";

const BOX_POINTS=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]];
const BOX_FACES=[[0,3,7,4],[1,5,6,2],[0,4,5,1],[3,2,6,7],[0,1,2,3],[4,7,6,5]];
type Shape = { points: number[][]; faces: number[][]; normals: number[][]; paint: number[][] | null; preserveWinding: boolean };
const shapes: Record<string, Shape>={};
function defineShape(name: string,points: number[][],faces: number[][],paint: number[][] | null=null,preserveWinding=false){
  const normals=faces.map(face=>{
    const a=points[face[0]],b=points[face[1]],c=points[face[2]];
    const u=b.map((value,i)=>value-a[i]),v=c.map((value,i)=>value-a[i]);
    let x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0];
    const d=Math.hypot(x,y,z)||1;
    if(!paint && !preserveWinding && x*a[0]+y*a[1]+z*a[2]<0){face.reverse();x=-x;y=-y;z=-z;}
    return [x/d,y/d,z/d];
  });
  shapes[name]={points,faces,normals,paint,preserveWinding};
}
function defineRing(name: string,rings: [number, number][],angles: number[]){
  const count=angles.length;
  const points=rings.flatMap(([y,s])=>angles.map(a=>[Math.cos(a)*s,y,Math.sin(a)*s]));
  const faces=[Array.from({length:count},(_,i)=>i),Array.from({length:count},(_,i)=>points.length-1-i)];
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<count;i++){
    const a=j*count+i,b=j*count+(i+1)%count;
    faces.push([a,b,b+count,a+count]);
  }
  defineShape(name,points,faces);
}
const octagon=Array.from({length:8},(_,i)=>(i+.5)*Math.PI/4);
const OCT_EDGE=.54*Math.cos(Math.PI/8);
const OCT_DIAGONAL=OCT_EDGE+.54*Math.sin(Math.PI/8);
defineRing("oct", [[-.5,.54],[.5,.54]],octagon);
defineRing("flare",[[-.5,.53],[.19,.53],[.5,.39]],octagon);
defineRing("steeple",[[-.5,.54],[.33,.39],[.5,.09]],octagon);
defineRing("tank",[[-.5,.31],[-.36,.54],[.36,.54],[.5,.31]],octagon);
defineShape("canopy",[[-.5,-.5,-.5],[.5,-.5,-.5],[.47,.5,-.5],[-.34,.5,-.5],[-.36,-.5,.5],[.5,-.5,.5],[.47,.5,.22],[-.30,.5,.22]],BOX_FACES.map(f=>[...f]));

const roundTower=Array.from({length:16},(_,i)=>(i+.5)*Math.PI/8);
defineRing("rotunda",[[-.5,.51],[.5,.51]],roundTower);
for(const name of ["oct","rotunda"]){
  const ring=shapes[name];
  defineShape(name+"Rim",ring.points,ring.faces.slice(2).map(face=>[...face]));
}
defineRing("vault",[[-.5,.51],[-.20,.51],[.20,.44],[.41,.32],[.5,.14]],roundTower);
defineRing("spire", [[-.5,.51],[-.35,.49],[-.05,.36],[.24,.23],[.5,.035]],roundTower);
defineRing("observatory", [[-.5,.21],[-.34,.40],[-.10,.51],[.16,.52],[.39,.42],[.5,.20]],roundTower);
defineRing("blade", [[-.5,.50],[-.23,.51],[.11,.40],[.38,.26],[.5,.10]],octagon);

function defineCrownArch(){
  const points=[],faces=[];
  for(let i=0;i<=16;i++){
    const angle=Math.PI*i/16,cos=Math.cos(angle),sin=Math.sin(angle);
    points.push([.5*cos,sin-.5,-.5],[.5*cos,sin-.5,.5],[.36*cos,.68*sin-.5,-.5],[.36*cos,.68*sin-.5,.5]);
  }
  for(let i=0;i<16;i++){
    const a=4*i,b=a+4;
    faces.push([a,b,b+1,a+1],[a+2,a+3,b+3,b+2],[a,a+2,b+2,b],[a+1,b+1,b+3,a+3]);
  }
  faces.push([0,1,3,2],[64,66,67,65]);
  defineShape("crownArch",points,faces,null,true);
}
defineCrownArch();

defineShape("tent",[[-.5,-.5,-.5],[.5,-.5,-.5],[0,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[0,.5,.5]],
  [[0,2,5,3],[2,1,4,5],[0,3,4,1],[0,1,2]]);
for(const [name,[points,polygons,paints]] of Object.entries(models)) defineShape(name,points,polygons,paints);

// Adjacent deck panels meet along internal edges, so only their top and underside are visible.
defineShape("surfacePanel",BOX_POINTS,BOX_FACES.slice(2,4).map(face=>[...face]));

const TERRACE_CROWN=.78;
const terraceCorners=[Math.PI*.25,Math.PI*.75,Math.PI*1.25,Math.PI*1.75];
defineRing("terrace", [[-.5,Math.SQRT1_2],[.5,Math.SQRT1_2*TERRACE_CROWN]],terraceCorners);
defineShape("grade",BOX_POINTS.map(([x,y,z])=>[x,z<0 && y>0?-.30:z>0 && y<0?.30:y,z]),BOX_FACES.map(face=>[...face]));

const reliefProfile=[
  [0,0,0,0,0],
  [0,.16,.54,.42,0],
  [0,.38,.94,.76,0],
  [0,.20,.65,.65,0],
  [0,0,0,0,0]
];
{
  const points=reliefProfile.flatMap((row,z)=>row.map((height,x)=>[x/4-.5,height-.5,z/4-.5]));
  const faces=[];
  for(let z=0;z<4;z++) for(let x=0;x<4;x++){
    const a=z*5+x;
    for(const face of [[a,a+5,a+1],[a+1,a+5,a+6]]){
      if(face.some(i=>points[i][1]>-.5)) faces.push(face);
    }
  }
  defineShape("deckRelief",points,faces,null,true);
}
function reliefHeight(x: number,z: number){
  const u=clamp((x+.5)*4,0,4),v=clamp((z+.5)*4,0,4);
  const i=Math.min(3,Math.floor(u)),j=Math.min(3,Math.floor(v));
  const a=u-i,b=v-j;
  const north=reliefProfile[j],south=reliefProfile[j+1];
  const nw=north[i],ne=north[i+1],sw=south[i],se=south[i+1];
  return a+b<=1?nw+(ne-nw)*a+(sw-nw)*b:se+(sw-se)*(1-a)+(ne-se)*(1-b);
}

const stairLow=-.5+STAIRS_DEPTH/(RAIL_Y-STAIRS_BASE+STAIRS_DEPTH);
defineShape("railStairs",BOX_POINTS.map(([x,y,z])=>[x,z<0 && y>0?stairLow:y,z]),BOX_FACES.map(face=>[...face]));

const ATRIUM_HALF=SIZE-16;
const ATRIUM_RADIUS=218;
const ATRIUM_CORNER=ATRIUM_HALF-ATRIUM_RADIUS;
const ATRIUM_STEP=Math.PI/48;

function atriumWallDistance(x: number,z: number){
  const u=Math.abs(x)-ATRIUM_CORNER,v=Math.abs(z)-ATRIUM_CORNER;
  if(u<=0 || v<=0) return Math.max(u,v)-ATRIUM_RADIUS;
  const mid=(Math.floor(Math.atan2(v,u)/ATRIUM_STEP)+.5)*ATRIUM_STEP;
  return u*Math.cos(mid)+v*Math.sin(mid)-ATRIUM_RADIUS*Math.cos(ATRIUM_STEP/2);
}

function atriumHalfWidth(z: number){
  const v=Math.abs(z);
  if(v>=ATRIUM_HALF) return 0;
  if(v<=ATRIUM_CORNER) return ATRIUM_HALF;
  return ATRIUM_CORNER+Math.sqrt(ATRIUM_RADIUS**2-(v-ATRIUM_CORNER)**2);
}

function defineAtriumPanel(){
  const profile=[[ATRIUM_HALF,0]];
  for(let i=0;i<=24;i++){
    const angle=i*ATRIUM_STEP;
    profile.push([ATRIUM_CORNER+ATRIUM_RADIUS*Math.cos(angle),ATRIUM_CORNER+ATRIUM_RADIUS*Math.sin(angle)]);
  }
  profile.push([0,ATRIUM_HALF]);
  const points=[],rim=[],decks=[],walls=[];
  for(const [x,z] of profile){
    const scale=SIZE/Math.max(x,z);
    points.push([x/SIZE-.5,-.5,z/SIZE-.5],[x/SIZE-.5,.5,z/SIZE-.5],
      [x*scale/SIZE-.5,-.5,z*scale/SIZE-.5],[x*scale/SIZE-.5,.5,z*scale/SIZE-.5]);
    const nx=Math.max(0,x-ATRIUM_CORNER)/ATRIUM_RADIUS;
    const nz=Math.max(0,z-ATRIUM_CORNER)/ATRIUM_RADIUS;
    rim.push([(x-.14*nx)/SIZE-.5,-.5,(z-.14*nz)/SIZE-.5],
      [(x-.14*nx)/SIZE-.5,.5,(z-.14*nz)/SIZE-.5]);
  }
  for(let i=0;i<profile.length-1;i++){
    const a=i*4,b=a+4,k=i*2;
    decks.push([a+1,b+1,b+3,a+3],[a,a+2,b+2,b],[a,b,b+1,a+1]);
    walls.push([k,k+2,k+3,k+1]);
  }
  defineShape("atriumPanel",points,decks,null,true);
  defineShape("atriumRim",rim,walls,null,true);
}
defineAtriumPanel();

function roundAngles(steps: number,extras: number[]){
  const circle=2*Math.PI;
  const angles=Array.from({length:steps},(_,i)=>circle*i/steps);
  for(const a of extras){
    const value=(a+circle)%circle;
    if(!angles.some(angle=>Math.abs(angle-value)<1e-8)) angles.push(value);
  }
  return angles.sort((a,b)=>a-b);
}
const shaftCenterZ=SHAFT_Z/SIZE;
const shaftAngles=roundAngles(48,[
  -SHAFT_GATE,SHAFT_GATE,Math.PI-SHAFT_GATE,Math.PI+SHAFT_GATE,
  ...[-.5,.5].flatMap(x=>[-.5,.5].map(z=>Math.atan2(z-shaftCenterZ,x)))
]);

function defineShaftShape(name: string,inner: number,doors=false,square=false){
  const zCenter=square?shaftCenterZ:0;
  // Share the shaft profile so adjacent segments meet along the same edge.
  const angles=shaftAngles;
  const points=[],faces=[];
  for(const angle of angles){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const outer=square?Math.min(
      Math.abs(cos)<1e-8?Infinity:.5/Math.abs(cos),
      Math.abs(sin)<1e-8?Infinity:((sin>0?.5:-.5)-zCenter)/sin
    ):.5;
    points.push([inner*cos,-.5,zCenter+inner*sin],[inner*cos,.5,zCenter+inner*sin],
      [outer*cos,-.5,zCenter+outer*sin],[outer*cos,.5,zCenter+outer*sin]);
  }
  for(let i=0;i<angles.length;i++){
    const j=(i+1)%angles.length,a=i*4,b=j*4;
    const mid=(angles[i]+(j?angles[j]:2*Math.PI))/2;
    if(doors && Math.abs(Math.sin(mid))<Math.sin(SHAFT_GATE)){
      continue;
    }
    faces.push([a+1,b+1,b+3,a+3],[a,a+2,b+2,b],[a,b,b+1,a+1]);
    if(!square) faces.push([a+2,a+3,b+3,b+2]);
    if(doors && Math.abs(Math.abs(Math.sin(angles[i]))-Math.sin(SHAFT_GATE))<1e-8) faces.push([a,a+1,a+3,a+2]);
    if(doors && Math.abs(Math.abs(Math.sin(angles[j]))-Math.sin(SHAFT_GATE))<1e-8) faces.push([b,b+2,b+3,b+1]);
  }
  defineShape(name,points,faces,null,true);
}
defineShaftShape("surfaceDeck",SHAFT_RADIUS/SIZE,false,true);
defineShaftShape("shaftFloor",SHAFT_RADIUS/(2*SHAFT_FLOOR_RADIUS));
defineShaftShape("shaftWall",SHAFT_RADIUS/(2*SHAFT_WALL_RADIUS));
defineShaftShape("shaftGate",SHAFT_RADIUS/(2*SHAFT_WALL_RADIUS),true);
defineShaftShape("shaftRail",SHAFT_RADIUS/(2*SHAFT_RAIL_RADIUS),true);

function defineTrafficHull(name: string,sections: [number, number, number, number, number][],windowFaces: number[]){
  const points=sections.flatMap(([z,w,bottom,shoulder,roof])=>[
    [-w*.72,bottom,z],[w*.72,bottom,z],[w,shoulder,z],[w*.73,roof,z],[-w*.73,roof,z],[-w,shoulder,z]
  ]);
  const count=points.length;
  const faces=[[0,1,2,3,4,5],[count-1,count-2,count-3,count-4,count-5,count-6]];
  const paint=[[.46,.54,.56],[.19,.33,.41]];
  for(let row=0;row<sections.length-1;row++){
    for(let i=0;i<6;i++){
      const a=row*6+i,b=row*6+(i+1)%6;
      faces.push([a,a+6,b+6,b]);
      paint.push(windowFaces.includes(row) && (i===2 || i===4)?[.19,.35,.43]:i===0?[.40,.49,.51]:[1,.92,.79]);
    }
  }
  defineShape(name,points,faces);
  shapes[name].paint=paint;
}
defineTrafficHull("courier",[
  [-.5,.39,-.27,.0,.10],[-.27,.50,-.32,.09,.49],[.15,.42,-.33,.06,.47],[.5,.22,-.18,.00,.13]
],[1,2]);
defineTrafficHull("liner",[
  [-.5,.40,-.44,.15,.41],[-.39,.50,-.5,.21,.50],[.29,.50,-.5,.23,.50],[.5,.31,-.27,.11,.34]
],[1,2]);
defineTrafficHull("freighter",[
  [-.5,.46,-.44,.36,.48],[-.34,.50,-.49,.38,.50],[.11,.50,-.49,.37,.50],[.25,.44,-.45,.09,.27],[.5,.31,-.33,.08,.23]
],[3]);

defineTrafficHull("pilot",[
  [-.5,.41,-.37,.11,.21],[-.31,.50,-.45,.19,.38],[-.05,.44,-.41,.19,.48],
  [.21,.32,-.34,.10,.46],[.5,.11,-.18,.01,.15]
],[2,3]);

export {
  BOX_POINTS, shapes, OCT_EDGE, OCT_DIAGONAL, TERRACE_CROWN, reliefHeight, atriumWallDistance,
  atriumHalfWidth,
};
