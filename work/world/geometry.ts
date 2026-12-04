import "../assets/street-assets.js";
import "../assets/modular-assets.js";
import { models } from "../assets/asset-meshes.js";
import { workwear } from "../assets/workwear.js";
import {
  RAIL_Y, SHAFT_FLOOR_RADIUS, SHAFT_GATE, SHAFT_RADIUS, SHAFT_RAIL_RADIUS, SHAFT_WALL_RADIUS,
  SHAFT_Z, SHAFT_FOUNDATION_HALF_WIDTH, SHAFT_FOUNDATION_FRONT, SIZE, STAIRS_BASE, STAIRS_DEPTH,
} from "./world-constants.ts";
import { clamp } from "./world.ts";

const BOX_POINTS=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,.5,-.5],[-.5,.5,-.5],[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]];
const BOX_FACES=[[0,3,7,4],[1,5,6,2],[0,4,5,1],[3,2,6,7],[0,1,2,3],[4,7,6,5]];
type Shape = { points: number[][]; faces: number[][]; normals: number[][]; paint: number[][] | null; preserveWinding: boolean };
const shapes: Record<string, Shape>={};
function defineShape(name: string,points: number[][],faces: number[][],paint: number[][] | null=null,preserveWinding=false){
  const keptFaces: number[][]=[],normals: number[][]=[],keptPaint: number[][] | null=paint?[]:null;
  for(const [i,face] of faces.entries()){
    const a=points[face[0]],b=points[face[1]],c=points[face[2]];
    const u=b.map((value,i)=>value-a[i]),v=c.map((value,i)=>value-a[i]);
    let x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0];
    const area=Math.hypot(x,y,z);
    if(face.length===3 && area<1e-10) continue;
    if(!paint && !preserveWinding && x*a[0]+y*a[1]+z*a[2]<0){face.reverse();x=-x;y=-y;z=-z;}
    const d=area||1;
    keptFaces.push(face);
    normals.push([x/d,y/d,z/d]);
    if(keptPaint && paint) keptPaint.push(paint[i]);
  }
  shapes[name]={points,faces:keptFaces,normals,paint:keptPaint,preserveWinding};
}
function defineRing(name: string,rings: [number, number, number?, number?][],angles: number[]){
  const count=angles.length;
  const points=rings.flatMap(([y,w,d=w,z=0])=>angles.map(a=>[Math.cos(a)*w,y,Math.sin(a)*d+z]));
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
defineRing("residentTorso",[[-.5,.35,.47],[-.21,.39,.45],[.22,.54,.54],[.41,.51,.44],[.5,.24,.31]],octagon);
defineRing("residentHead",[[-.5,.26,.27,.15],[-.34,.40,.42,.07],[.01,.50,.53],[.31,.48,.51,-.015],[.5,.28,.29,-.027]],octagon);
defineRing("residentLimb",[[-.5,.34],[-.20,.43],[.29,.54],[.5,.40]],octagon);
defineRing("residentBoot",[[-.5,.50,.52],[-.23,.54,.54],[.16,.52,.46,-.04],[.5,.43,.31,-.17]],octagon);
for(const [name,[points,faces]] of Object.entries(workwear)) defineShape(name,points,faces,null,true);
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
defineRing("towerShoulder", [[-.5,.54],[-.28,.54],[.19,.47],[.5,.40]],octagon);
defineRing("spireCrown",[[-.5,.49],[-.39,.54],[-.21,.47],[.09,.29],[.37,.13],[.5,.045]],octagon);
defineRing("civicShell",[[-.5,.53],[-.39,.53],[-.31,.45],[.12,.42],[.32,.49],[.5,.34]],roundTower);
defineRing("facadePier",[[-.5,.33],[-.35,.53],[.30,.52],[.5,.26]],octagon);
defineRing("industrialShell",[[-.5,.52],[-.27,.52],[-.13,.46],[.28,.46],[.5,.31]],octagon);
const squareCorners=[Math.PI*.25,Math.PI*.75,Math.PI*1.25,Math.PI*1.75];
const deckProfiles: Record<string, [number, number, number][]>={
  deckHaunch:[[-.5,.25,.48],[-.28,.33,.62],[.16,.60,.69],[.5,Math.SQRT1_2,Math.SQRT1_2]],
  bridgeKeel:[[-.5,.30,.68],[-.15,.62,.70],[.24,Math.SQRT1_2,Math.SQRT1_2],[.5,Math.SQRT1_2,Math.SQRT1_2]],
};
for(const [shape,profile] of Object.entries(deckProfiles)) defineRing(shape,profile,squareCorners);

defineRing("stationArmor",[[-.5,.42,.49],[-.37,.64,.65],[.27,.70,.70],[.5,.56,.655]],squareCorners);
defineRing("stationCarapace",[[-.5,.51],[-.28,.56],[.03,.51],[.32,.36],[.5,.21]],roundTower);

function deckProfileContains(shape: string,x: number,z: number,w: number,d: number,y: number,r: number){
  const profile=deckProfiles[shape];
  if(!profile || y>=.5) return true;
  for(let i=1;i<profile.length;i++){
    const [upper,width,depth]=profile[i];
    if(y>upper) continue;
    const [lower,baseW,baseD]=profile[i-1];
    const t=clamp((y-lower)/(upper-lower),0,1);
    return Math.abs(x)<(baseW+(width-baseW)*t)*Math.SQRT1_2*w+r &&
      Math.abs(z)<(baseD+(depth-baseD)*t)*Math.SQRT1_2*d+r;
  }
  return true;
}

{
  const outline=[[-.5,-.5],[.5,-.5],[.5,.29],[.37,.5],[-.37,.5],[-.5,.29]];
  const points=[[-.5,1],[.14,1],[.5,.83]].flatMap(([z,scale])=>
    outline.map(([x,y])=>[x*scale,y*scale,z]));
  const faces=[[5,4,3,2,1,0],[12,13,14,15,16,17]];
  for(let row=0;row<2;row++) for(let i=0;i<6;i++){
    const a=row*6+i,b=row*6+(i+1)%6;
    faces.push([a,b,b+6,a+6]);
  }
  defineShape("bulkhead",points,faces);
}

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
defineRing("terrace", [[-.5,Math.SQRT1_2],[.5,Math.SQRT1_2*TERRACE_CROWN]],squareCorners);
defineShape("grade",BOX_POINTS.map(([x,y,z])=>[x,z<0 && y>0?-.30:z>0 && y<0?.30:y,z]),BOX_FACES.map(face=>[...face]));

const streetProfile=[
  [0,0,0,0,0],
  [0,.38,.38,.20,0],
  [0,.38,1,.62,0],
  [0,.38,1,.62,0],
  [0,0,0,0,0],
];
const streetDepth=.28;
const streetDrop=1-streetDepth;
function defineStreetDeck(name: string,profile: number[][],open=false){
  const size=profile.length;
  const top=profile.flatMap((row,z)=>row.map((drop,x)=>[x/(size-1)-.5,.5-drop*streetDrop,z/(size-1)-.5]));
  const points=[...top,...top.map(([x,y,z])=>[x,y-streetDepth,z])];
  const count=top.length,faces=[],paint=[];
  for(let z=0;z<size-1;z++) for(let x=0;x<size-1;x++){
    const a=z*size+x;
    if(open && x===2 && z===2){
      for(const [i,j] of [[a,a+1],[a+1,a+size+1],[a+size+1,a+size],[a+size,a]]){
        faces.push([i,i+count,j+count,j]);
        paint.push([.54,.59,.63]);
      }
      continue;
    }
    for(const face of [[a,a+size,a+1],[a+1,a+size,a+size+1]]){
      faces.push(face);
      const depth=face.reduce((sum,i)=>sum+profile[Math.floor(i/size)][i%size],0)/3;
      paint.push(depth>.65?[.63,.69,.66]:depth>.23?[.84,.77,.66]:[.91,.96,1]);
      faces.push(face.map(i=>i+count).reverse());
      paint.push([.63,.67,.67]);
    }
  }
  for(let i=0;i<size-1;i++){
    const east=(i+1)*size-1,south=count-1-i,west=count-(i+1)*size;
    for(const [a,b] of [[i,i+1],[east,east+size],[south,south-1],[west,west-size]]){
      faces.push([a,b,b+count,a+count]);
      paint.push([.54,.59,.63]);
    }
  }
  defineShape(name,points,faces,paint,true);
}
defineStreetDeck("streetDeck",streetProfile);
defineStreetDeck("streetDeckOpening",streetProfile,true);
defineStreetDeck("streetDeckLow",[[0,0,0],[0,.66,0],[0,0,0]]);

function streetDeckHole(x: number,z: number,dx=0,dz=0){
  return x>dx && x<.25-dx && z>dz && z<.25-dz;
}

function streetDeckHeight(x: number,z: number){
  const u=clamp((x+.5)*4,0,4),v=clamp((z+.5)*4,0,4);
  const i=Math.min(3,Math.floor(u)),j=Math.min(3,Math.floor(v));
  const a=u-i,b=v-j;
  const [north,south]=[streetProfile[j],streetProfile[j+1]];
  const nw=north[i],ne=north[i+1],sw=south[i],se=south[i+1];
  const drop=a+b<=1?nw+(ne-nw)*a+(sw-nw)*b:se+(sw-se)*(1-a)+(ne-se)*(1-b);
  return .5-streetDrop*drop;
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
    decks.push([a+1,b+1,b+3,a+3],[a,a+2,b+2,b],[a,b,b+1,a+1],[a+2,a+3,b+3,b+2]);
    walls.push([k,k+2,k+3,k+1]);
  }
  const end=points.length-4;
  decks.push([0,1,3,2],[end,end+2,end+3,end+1]);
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
const shaftFoundationDepth=SIZE/2+SHAFT_FOUNDATION_FRONT;
const shaftFoundationZ=SHAFT_FOUNDATION_FRONT-shaftFoundationDepth/2;
const shaftAngles=roundAngles(48,[
  -SHAFT_GATE,SHAFT_GATE,Math.PI-SHAFT_GATE,Math.PI+SHAFT_GATE,
  ...[-SHAFT_FOUNDATION_HALF_WIDTH,SHAFT_FOUNDATION_HALF_WIDTH].flatMap(x=>
    [-SIZE/2,SHAFT_FOUNDATION_FRONT].map(z=>Math.atan2(z-SHAFT_Z,x)))
]);

function defineShaftShape(name: string,inner: number,doors=false,foundation=false){
  // Share the shaft profile so adjacent segments meet along the same edge.
  const angles=shaftAngles;
  const points=[],faces=[];
  for(const angle of angles){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const outer=foundation?Math.min(
      Math.abs(cos)<1e-8?Infinity:SHAFT_FOUNDATION_HALF_WIDTH/Math.abs(cos),
      Math.abs(sin)<1e-8?Infinity:((sin>0?SHAFT_FOUNDATION_FRONT:-SIZE/2)-SHAFT_Z)/sin
    ):.5;
    const xScale=foundation?1/(2*SHAFT_FOUNDATION_HALF_WIDTH):1;
    const zScale=foundation?1/shaftFoundationDepth:1;
    const zCenter=foundation?SHAFT_Z-shaftFoundationZ:0;
    points.push([inner*cos*xScale,-.5,(zCenter+inner*sin)*zScale],[inner*cos*xScale,.5,(zCenter+inner*sin)*zScale],
      [outer*cos*xScale,-.5,(zCenter+outer*sin)*zScale],[outer*cos*xScale,.5,(zCenter+outer*sin)*zScale]);
  }
  for(let i=0;i<angles.length;i++){
    const j=(i+1)%angles.length,a=i*4,b=j*4;
    const mid=(angles[i]+(j?angles[j]:2*Math.PI))/2;
    if(doors && Math.abs(Math.sin(mid))<Math.sin(SHAFT_GATE)){
      continue;
    }
    faces.push([a+1,b+1,b+3,a+3],[a,a+2,b+2,b],[a,b,b+1,a+1],[a+2,a+3,b+3,b+2]);
    if(doors && Math.abs(Math.abs(Math.sin(angles[i]))-Math.sin(SHAFT_GATE))<1e-8) faces.push([a,a+1,a+3,a+2]);
    if(doors && Math.abs(Math.abs(Math.sin(angles[j]))-Math.sin(SHAFT_GATE))<1e-8) faces.push([b,b+2,b+3,b+1]);
  }
  defineShape(name,points,faces,null,true);
}
defineShaftShape("shaftFoundation",SHAFT_RADIUS,false,true);
defineShaftShape("shaftFloor",SHAFT_RADIUS/(2*SHAFT_FLOOR_RADIUS));
defineShaftShape("shaftWall",SHAFT_RADIUS/(2*SHAFT_WALL_RADIUS));
defineShaftShape("shaftGate",SHAFT_RADIUS/(2*SHAFT_WALL_RADIUS),true);
defineShaftShape("shaftRail",SHAFT_RADIUS/(2*SHAFT_RAIL_RADIUS),true);

function defineTrafficHull(name: string,sections: [number, number, number, number, number][],windowFaces: number[]){
  const points=sections.flatMap(([z,w,bottom,shoulder,roof])=>[
    [-w*.72,bottom,z],[w*.72,bottom,z],[w,shoulder,z],[w*.73,roof,z],[-w*.73,roof,z],[-w,shoulder,z]
  ]);
  const count=points.length;
  const faces=[[5,4,3,2,1,0],[count-6,count-5,count-4,count-3,count-2,count-1]];
  const paint=[[.46,.54,.56],[.19,.33,.41]];
  for(let row=0;row<sections.length-1;row++){
    for(let i=0;i<6;i++){
      const a=row*6+i,b=row*6+(i+1)%6;
      faces.push([a,b,b+6,a+6]);
      paint.push(windowFaces.includes(row) && i>=2 && i<=4?[.18,.36,.45]:
        i===0?[.35,.44,.49]:i===1 || i===5?[.60,.70,.72]:[1,.94,.87]);
    }
  }
  defineShape(name,points,faces,paint,true);
}
defineTrafficHull("courier",[
  [-.5,.32,-.26,.08,.20],[-.30,.50,-.39,.06,.29],[-.12,.43,-.42,.09,.49],
  [.15,.34,-.34,.08,.43],[.37,.38,-.24,.02,.15],[.5,.24,-.17,.01,.09]
],[2,3]);
defineTrafficHull("speeder",[
  [-.5,.43,-.32,.10,.26],[-.31,.50,-.48,.13,.42],[-.05,.43,-.47,.11,.50],
  [.17,.39,-.34,.10,.46],[.36,.41,-.29,.06,.21],[.5,.29,-.19,.02,.12]
],[2,3]);
defineTrafficHull("shuttle",[
  [-.5,.39,-.36,.17,.31],[-.31,.50,-.49,.20,.43],[-.02,.46,-.50,.19,.50],
  [.21,.37,-.40,.12,.43],[.40,.34,-.30,.06,.28],[.5,.23,-.19,.03,.15]
],[2,3,4]);
defineTrafficHull("liner",[
  [-.5,.36,-.31,.20,.32],[-.40,.47,-.44,.22,.47],[-.20,.50,-.50,.24,.50],
  [.28,.50,-.46,.24,.49],[.42,.37,-.34,.20,.40],[.5,.29,-.24,.14,.24]
],[1,2,3,4]);
defineTrafficHull("freighter",[
  [-.5,.42,-.32,.19,.27],[-.35,.50,-.50,.32,.50],[.06,.50,-.50,.32,.50],
  [.24,.40,-.45,.11,.34],[.40,.41,-.39,.10,.31],[.5,.27,-.28,.07,.22]
],[3]);

defineTrafficHull("pilot",[
  [-.5,.37,-.30,.11,.22],[-.31,.46,-.45,.16,.34],[-.09,.40,-.41,.20,.50],
  [.17,.35,-.34,.12,.46],[.35,.45,-.29,.06,.27],[.5,.23,-.15,.02,.14]
],[2,3]);
defineTrafficHull("orbitalCourier",[
  [-.5,.39,-.30,.12,.20],[-.29,.50,-.48,.18,.38],[-.07,.33,-.38,.19,.50],
  [.24,.27,-.29,.12,.43],[.43,.30,-.20,.07,.25],[.5,.19,-.12,.02,.15]
],[2,3]);
defineTrafficHull("orbitalFreighter",[
  [-.5,.41,-.39,.12,.23],[-.37,.50,-.50,.31,.48],[-.14,.50,-.50,.32,.50],
  [.16,.43,-.47,.26,.45],[.32,.35,-.39,.08,.27],[.46,.37,-.31,.06,.25],[.5,.29,-.26,.05,.18]
],[4]);

export {
  BOX_POINTS, shapes, OCT_EDGE, OCT_DIAGONAL, TERRACE_CROWN, atriumWallDistance,
  atriumHalfWidth, deckProfileContains, streetDeckHeight, streetDeckHole, streetDepth,
};
