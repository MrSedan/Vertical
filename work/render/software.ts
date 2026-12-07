import { exhaustAngle } from "./exhaust-motion.ts";
import { surfaceVariation } from "./city-streaming.ts";
import orbitTexture from "../assets/ORBIT.webp" with { type: "file" };
import concreteTexture from "../assets/CONCRETE.webp" with { type: "file" };
import metalTexture from "../assets/METAL.webp" with { type: "file" };
import panelTexture from "../assets/PANEL.webp" with { type: "file" };
import facadeTexture from "../assets/FACADE.webp" with { type: "file" };
import asphaltTexture from "../assets/ASPHALT.webp" with { type: "file" };
import signTexture from "../assets/SIGN.webp" with { type: "file" };
import walkSheet from "../assets/RESIDENTS.webp" with { type: "file" };
import * as THREE from "three/webgpu";
import { canyonFogDepth } from "./atmosphere.ts";
import { fogDatum } from "./atmosphere-nodes.ts";
import { BOX_POINTS, shapes } from "../world/geometry.ts";
import { horizon } from "./horizon.ts";
import {
  fireFlames, flowingTraffic, pedestrians, powerBolts, trafficClasses, walkerSprite,
} from "../game/inhabitants.ts";
import { floorAltitude, interior, interiorScene } from "../game/interiors.ts";
import { orbitSectors, orbitTrafficParts } from "../game/orbit.ts";
import { orbitViewActive, sectors } from "../game/play.ts";
import { graphics } from "../ui/preferences.ts";
import {
  camera, renderShape, renderSlice, visibleSlices, cityEdge, cityMist, enclosedCity, fogTone, grade, hiddenOwner, hull, layerAir,
  lightLevel, mistTime, neighboringTier, nightSky, origin, skyAltitude, spaceMix, vehicle, type Renderer,
} from "./render.ts";
import { interiorWorkerPhase } from "../game/interior-layout.ts";
import { residentParts, residentSprite, residentSpriteCell } from "../game/residents.ts";
import { trainParts, trainVisual } from "../game/transit.ts";
import { SIZE, TOP } from "../world/world-constants.ts";
import { MAT, clamp, hash, lerp, levelAt, smoothstep } from "../world/world.ts";
import type { FloorOpening } from "../world/world-types.ts";

type CanvasPolygon = {
  points: number[]; hole?: number[]; depth: number; fill: string; kind: number; distance: number;
  minX: number; maxX: number; minY: number; maxY: number; side: number; fog: number;
  width: number; height: number; warm: boolean; closeSeam: boolean; fixedShading: boolean;
};
type CanvasFace = CanvasPolygon | {
  depth: number;
  sprite: { column: number; row: number; sx: number; sy: number; w: number; h: number };
};

const coarseScrap: Record<string,string>={scrapHeap:"flare",scrapPlating:"canopy",scrapEngine:"oct",scrapTank:"tank"};

function canvasRenderer(): Renderer {
  const canvas=document.createElement("canvas");
  const context=canvas.getContext("2d",{alpha:false});
  if(!context) throw new Error("Missing Canvas 2D context");
  const ctx=context;
  const assetImage=(src: string)=>{const image=new Image();image.src=src;return image;};
  const concrete=assetImage(concreteTexture);
  const metal=assetImage(metalTexture);
  const panel=assetImage(panelTexture);
  const facade=assetImage(facadeTexture);
  const asphalt=assetImage(asphaltTexture);
  const signsImage=assetImage(signTexture);
  const skylineShapes=new Set(["spire","observatory","crownArch","blade","grade","terrace","streetDeck","stationArmor","stationCarapace","facadePier","industrialShell","civicShell","spireCrown","rotundaRim","octRim"]);
  const atlasWalk=assetImage(walkSheet);
  const orbitLights=assetImage(orbitTexture);
  const orbitBuffer=document.createElement("canvas");
  const orbitContext=orbitBuffer.getContext("2d");
  let orbitSource: ImageData | undefined;
  let orbitFrame: ImageData | undefined;
  let orbitProjection="";
  let concretePattern: CanvasPattern | null, metalPattern: CanvasPattern | null, panelPattern: CanvasPattern | null;
  let asphaltPattern: CanvasPattern | null, facadePattern: CanvasPattern | null;
  const faces=[
    [0,3,7,4,-1,0,0,.65],[1,5,6,2,1,0,0,.82],
    [0,4,5,1,0,-1,0,.53],[3,2,6,7,0,1,0,1.08],
    [0,1,2,3,0,0,-1,.76],[4,7,6,5,0,0,1,.95]
  ];
  const signs=BOX_POINTS;
  const corners=Array.from({length:16},()=>[0,0,0]);
  const billboard=[[1,2,0],[2,3,1],null,null,[2,3,1],[1,2,0]];
  const allFaces: CanvasFace[]=[];
  const skyDirection=new THREE.Vector3();
  let focal=0, centerX=0, centerY=0, matrix=camera.matrixWorldInverse.elements, last=-1000, exteriorRendered=false;
  let fogRed=0,fogGreen=0,fogBlue=0;
  const NEAR=.22;
  const rgb=(r: number,g: number,b: number)=>"rgb("+Math.round(r)+","+Math.round(g)+","+Math.round(b)+")";
  function background(){
    if(enclosedCity.value){
      ctx.fillStyle=rgb(fogRed*.68,fogGreen*.68,fogBlue*.68);
      ctx.fillRect(0,0,canvas.width,canvas.height);
      return;
    }
    skyDirection.set(0,0,-1).applyQuaternion(camera.quaternion);
    const line=clamp(centerY+skyDirection.y*focal*.94,0,canvas.height);
    const skyTop=nightSky.value>.5?"#08131f":rgb(17+grade.value*65,27+grade.value*80,36+grade.value*95);
    const dawn=nightSky.value>.5?"#293f51":rgb(49+grade.value*153,61+grade.value*157,73+grade.value*150);
    const sky=ctx.createLinearGradient(0,0,0,canvas.height);
    sky.addColorStop(0,skyTop);
    sky.addColorStop(clamp(line/canvas.height,.01,.95),dawn);
    sky.addColorStop(1,rgb(fogRed*.62,fogGreen*.61,fogBlue*.66));
    ctx.fillStyle=sky;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    if(grade.value>.22 && nightSky.value<.5){
      const vx=-.57,vz=-.81,vy=.10;
      const x=matrix[0]*vx+matrix[4]*vy+matrix[8]*vz;
      const y=matrix[1]*vx+matrix[5]*vy+matrix[9]*vz;
      const depth=-(matrix[2]*vx+matrix[6]*vy+matrix[10]*vz);
      if(depth>.2){
        const px=centerX+x*focal/depth,py=centerY-y*focal/depth;
        const glow=ctx.createRadialGradient(px,py,0,px,py,95);
        glow.addColorStop(0,"#ffcf83b8");
        glow.addColorStop(1,"#eba17800");
        ctx.fillStyle=glow;
        ctx.fillRect(px-95,py-95,190,190);
        ctx.beginPath();ctx.arc(px,py,8,0,6.3);
        ctx.fillStyle="#f8d4a7";ctx.fill();
      }
    }
  }
  function projectOrbitLights(distance: number,limb: number,world: number[]){
    if(!orbitContext || !orbitLights.naturalWidth) return;
    if(!orbitSource){
      orbitBuffer.width=orbitLights.naturalWidth;
      orbitBuffer.height=orbitLights.naturalHeight;
      orbitContext.drawImage(orbitLights,0,0);
      orbitSource=orbitContext.getImageData(0,0,orbitBuffer.width,orbitBuffer.height);
    }
    const width=Math.ceil(canvas.width/3),height=Math.ceil(canvas.height/3);
    if(!orbitFrame || orbitFrame.width!==width || orbitFrame.height!==height){
      orbitBuffer.width=width;
      orbitBuffer.height=height;
      orbitFrame=orbitContext.createImageData(width,height);
    }
    const key=[width,height,distance,centerX,centerY,focal,camera.rotation.x,camera.rotation.y,camera.rotation.z].join("/");
    if(orbitProjection!==key){
      orbitProjection=key;
      const frame=orbitFrame.data,lights=orbitSource.data;
      const sw=orbitSource.width,sh=orbitSource.height;
      for(let y=0;y<height;y++){
        const v=(centerY-(y+.5)*canvas.height/height)/focal;
        for(let x=0;x<width;x++){
          const u=((x+.5)*canvas.width/width-centerX)/focal;
          const length=Math.hypot(u,v,1),down=-(world[1]*u+world[5]*v-world[9])/length;
          const pixel=(y*width+x)*4;
          if(down<=limb){
            frame[pixel+3]=0;
            continue;
          }
          const t=(distance*down-Math.sqrt(Math.max(0,1-distance*distance*(1-down*down))))/length;
          const nx=t*(world[0]*u+world[4]*v-world[8]),nz=t*(world[2]*u+world[6]*v-world[10]);
          const sx=clamp(Math.round((.5+.5*(.91*nx+.41*nz))*(sw-1)),0,sw-1);
          const sy=clamp(Math.round((.5+.5*(.91*nz-.41*nx))*(sh-1)),0,sh-1);
          const source=(sy*sw+sx)*4;
          frame[pixel]=lights[source];
          frame[pixel+1]=lights[source+1];
          frame[pixel+2]=lights[source+2];
          frame[pixel+3]=Math.round(204*smoothstep(limb,limb+.028,down));
        }
      }
      orbitContext.putImageData(orbitFrame,0,0);
    }
    ctx.globalCompositeOperation="screen";
    ctx.drawImage(orbitBuffer,0,0,canvas.width,canvas.height);
    ctx.globalCompositeOperation="source-over";
  }
  function spaceBackground(){
    const space=spaceMix.value;
    if(space<.005) return;
    ctx.globalAlpha=space;
    ctx.fillStyle="#040812";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    for(let i=0;i<515;i++){
      const lat=(hash("space-lat/"+i)%10001)/5000-1;
      const angle=(hash("space-long/"+i)%10000)*.00062832;
      const radius=Math.sqrt(1-lat*lat),a=Math.sin(angle)*radius,b=Math.cos(angle)*radius;
      const u=matrix[0]*a+matrix[4]*lat+matrix[8]*b;
      const v=matrix[1]*a+matrix[5]*lat+matrix[9]*b;
      const depth=-(matrix[2]*a+matrix[6]*lat+matrix[10]*b);
      if(depth<.05) continue;
      ctx.fillStyle=i%8===0?"#a8c6f4":"#697eab";
      const size=i%8===0?1.9:1;
      ctx.fillRect(centerX+u*focal/depth,centerY-v*focal/depth,size,size);
    }
    const distance=1+Math.max(3,skyAltitude.value)/4800;
    const limb=Math.sqrt(1-1/(distance*distance));
    const world=camera.matrixWorld.elements;
    const edge=centerY/focal;
    const disc=(limit: number,paint: string | CanvasGradient)=>{
      const upper: [number, number][]=[],lower: [number, number][]=[];
      const a=-world[5],qa=a*a-limit*limit;
      for(let x=0;x<=canvas.width+4;x+=4){
        const u=(x-centerX)/focal,b=world[9]-u*world[1];
        const qb=2*a*b,qc=b*b-limit*limit*(1+u*u);
        const roots=[-edge,edge];
        const cut=(v: number)=>{if(Math.abs(v)<edge) roots.push(v);};
        if(Math.abs(qa)<1e-7){
          if(Math.abs(qb)>1e-7) cut(-qc/qb);
        }else{
          const discriminant=qb*qb-4*qa*qc;
          if(discriminant>0){
            const r=Math.sqrt(discriminant);
            cut((-qb-r)/(2*qa));
            cut((-qb+r)/(2*qa));
          }
        }
        roots.sort((v,w)=>v-w);
        for(let i=1;i<roots.length;i++){
          const v=(roots[i]+roots[i-1])*.5;
          if(a*v+b<limit*Math.sqrt(1+u*u+v*v)) continue;
          upper.push([x,centerY-roots[i]*focal]);
          lower.push([x,centerY-roots[i-1]*focal]);
        }
      }
      if(upper.length<2) return;
      ctx.beginPath();
      ctx.moveTo(...upper[0]);
      for(const point of upper.slice(1)) ctx.lineTo(...point);
      for(const point of lower.reverse()) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fillStyle=paint;
      ctx.fill();
    };
    disc(limb-.030,"#131f35");
    disc(limb-.011,"#294666");
    const earth=ctx.createLinearGradient(0,canvas.height*.36,0,canvas.height);
    earth.addColorStop(0,"#253d59");
    earth.addColorStop(1,"#122337");
    disc(limb,earth);
    projectOrbitLights(distance,limb,world);
    ctx.globalAlpha=1;
  }
  function projectFloorOpening({left,right,back,front}: FloorOpening){
    const start=corners[3],east=corners[2],south=corners[7];
    const vertices=[[left,back],[right,back],[right,front],[left,front]].map(([x,z])=>
      start.map((value,axis)=>value+(x+.5)*(east[axis]-value)+(z+.5)*(south[axis]-value)));
    const points: number[]=[];
    const add=(x: number,y: number,z: number)=>points.push(centerX+x*focal/z,centerY-y*focal/z);
    for(let i=0;i<vertices.length;i++){
      const a=vertices[i],b=vertices[(i+1)%vertices.length];
      if(a[2]>=NEAR) add(a[0],a[1],a[2]);
      if((a[2]<NEAR)!==(b[2]<NEAR)){
        const t=(NEAR-a[2])/(b[2]-a[2]);
        add(lerp(a[0],b[0],t),lerp(a[1],b[1],t),NEAR);
      }
    }
    return points.length>=6?points:undefined;
  }
  function box(x: number,y: number,z: number,w: number,h: number,d: number,paint: number,kind: number,angle=0,shape="",roll=0,storey=0,pitch=0,
    clipping?: {top?: number; floor?: FloorOpening}){
    const clipTop=clipping?.top;
    const dx=x-camera.position.x,dy=y-camera.position.y,dz=z-camera.position.z;
    const distance=Math.hypot(dx,dy,dz);
    const radius=.5*Math.hypot(w,h,d);
    if(distance-radius>(spaceMix.value>.5?6700:nightSky.value>.5?4500:2460) || (distance>370 && Math.max(w,h,d)*focal/distance<1.6)) return;
    const viewX=matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12];
    const viewY=matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13];
    const viewZ=-(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14]);
    if(viewZ+radius < NEAR || Math.abs(viewX)>((viewZ+radius)*centerX/focal+radius) || Math.abs(viewY)>(viewZ+radius)*centerY/focal+radius) return;
    const ca=Math.cos(angle),sa=Math.sin(angle),cr=Math.cos(roll),sr=Math.sin(roll);
    const cp=Math.cos(pitch),sp=Math.sin(pitch);
    const localX=dx*ca-dz*sa,localZ=dx*sa+dz*ca;
    const up=dy*cp+localZ*sp,forward=localZ*cp-dy*sp;
    const eyeX=-(localX*cr+up*sr)/w,eyeY=(localX*sr-up*cr)/h,eyeZ=-forward/d;
    if(shape.startsWith("scrap") && distance>240) shape=coarseScrap[shape]??"";
    const model=shape && shapes[shape];
    const roof=shape==="shaftFoundation" || shape.startsWith("streetDeck") || shape==="surfacePanel" || shape==="atriumPanel";
    const objects=model && (roof || shape==="atriumRim" || skylineShapes.has(shape) || distance<820 || model.paint || (model.preserveWinding && distance<1900)) ? model:null;
    const source=objects?objects.points:signs;
    while(corners.length<source.length) corners.push([0,0,0]);
    for(let i=0;i<source.length;i++){
      const sign=source[i];
      const px=sign[0]*w,pz=sign[2]*d,py=sign[1]*h;
      const rx=px*cr-py*sr,ry=px*sr+py*cr;
      const up=ry*cp-pz*sp,forward=ry*sp+pz*cp;
      const a=rx*ca+forward*sa,b=-rx*sa+forward*ca;
      const c=corners[i];
      c[0]=viewX+matrix[0]*a+matrix[4]*up+matrix[8]*b;
      c[1]=viewY+matrix[1]*a+matrix[5]*up+matrix[9]*b;
      c[2]=viewZ-matrix[2]*a-matrix[6]*up-matrix[10]*b;
    }
    const tier=neighboringTier(y,distance);
    const cityHaze=1-Math.exp(-(Math.max(distance-20,0)*(.00061-grade.value*.00034)+tier*.97)*graphics.fog);
    const mist=cityMist.value;
    const depthFog=mist.z>0?mist.z*(.61+.37*Math.sin(x*.041+z*.013+mistTime.value*.36)*Math.cos(z*.027-mistTime.value*.28))*
      (1-smoothstep(mist.x,mist.x+mist.y,y))*smoothstep(3,68,distance)*graphics.fog:0;
    const edge=enclosedCity.value*smoothstep(cityEdge.value.x,cityEdge.value.y,distance);
    const lowerFog=canyonFogDepth(y,fogDatum.value)*(1-spaceMix.value);
    const haze=Math.max(edge,lowerFog,lerp(cityHaze+(1-cityHaze)*depthFog,.12*smoothstep(750,4300,distance)+.78*smoothstep(4300,6750,distance),spaceMix.value));
    const airTint=lerp(1-tier*(y<layerAir.value.x?.54:.32),.68,edge);
    const r=(paint>>16)&255,g=(paint>>8)&255,b=paint&255;
    for(let side=0;side<(objects?.faces.length??6);side++){
      const f=objects?objects.faces[side]:faces[side];
      const fCount=objects?f.length:4;
      const normal=objects?objects.normals[side]:[f[4],f[5],f[6]];
      const o=source[f[0]];
      if((eyeX-o[0])*normal[0]+(eyeY-o[1])*normal[1]+(eyeZ-o[2])*normal[2]<=0) continue;
      const points: number[]=[];
      let depth=0, minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      const push=(x: number,y: number,z: number)=>{
        const px=centerX+x*focal/z,py=centerY-y*focal/z;
        points.push(px,py);
        depth+=z;
        minX=Math.min(minX,px);maxX=Math.max(maxX,px);
        minY=Math.min(minY,py);maxY=Math.max(maxY,py);
      };
      let clipped: number[][]|undefined;
      if(clipTop!==undefined){
        clipped=[];
        for(let i=0;i<fCount;i++){
          const a=f[i],b=f[(i+1)%fCount];
          const from=source[a][1],to=source[b][1];
          if(from<=clipTop) clipped.push(corners[a]);
          if((from<=clipTop)!==(to<=clipTop)){
            const t=(clipTop-from)/(to-from);
            clipped.push(corners[a].map((value,axis)=>lerp(value,corners[b][axis],t)));
          }
        }
      }
      const count=clipped?.length??fCount;
      for(let i=0;i<count;i++){
        const next=(i+1)%count;
        const a=clipped?clipped[i]:corners[f[i]],b=clipped?clipped[next]:corners[f[next]];
        if(a[2]>=NEAR) push(a[0],a[1],a[2]);
        if((a[2]<NEAR)!==(b[2]<NEAR)){
          const t=(NEAR-a[2])/(b[2]-a[2]);
          push(lerp(a[0],b[0],t),lerp(a[1],b[1],t),NEAR);
        }
      }
      if(points.length<6 || maxX<0 || maxY<0 || minX>canvas.width || minY>canvas.height || maxX-minX<.52 || maxY-minY<.52) continue;
      const dot=normal[0]*-.36+normal[1]*.83+normal[2]*.42;
      const light=(kind===MAT.light?1.32:(.43+lightLevel.value*.36+Math.max(0,dot)*.41))*(1-tier*.56);
      const tint=objects?.paint?.[side]??[1,1,1];
      const hole=side===3 && clipping?.floor?projectFloorOpening(clipping.floor):undefined;
      allFaces.push({points,hole,depth:depth*2/points.length,fill:rgb(
        lerp(Math.min(r*light*Math.max(.17,tint[0]),255),lerp(fogRed*airTint,16,lowerFog),haze),
        lerp(Math.min(g*light*Math.max(.17,tint[1]),255),lerp(fogGreen*airTint,23,lowerFog),haze),
        lerp(Math.min(b*light*Math.max(.17,tint[2]),255),lerp(fogBlue*airTint,34,lowerFog),haze)
      ),kind, distance, minX,maxX,minY,maxY, side:objects?(Math.abs(normal[1])>.83?normal[1]>0?3:2:-1):side, fog:haze, width:side<2?d:w,height:h,
        warm:storey<0,closeSeam:roof && Math.abs(normal[1])>.8,fixedShading:shape.startsWith("shaft")});
    }
  }
  function pedestrian(p: (typeof pedestrians)[number]){
    if(!atlasWalk.complete || !atlasWalk.naturalWidth) return;
    const px=p.x-origin.x,py=p.y-origin.y,pz=p.z-origin.z;
    const x=matrix[0]*px+matrix[4]*py+matrix[8]*pz+matrix[12];
    const y=matrix[1]*px+matrix[5]*py+matrix[9]*pz+matrix[13];
    const depth=-(matrix[2]*px+matrix[6]*py+matrix[10]*pz+matrix[14]);
    if(depth<1) return;
    const {width,height,pixelsPerUnit,ground}=residentSprite;
    const scale=focal/depth/pixelsPerUnit;
    const h=height*scale,w=width*scale;
    const sx=centerX+x*focal/depth-w/2,sy=centerY-y*focal/depth-ground*scale;
    if(sx+w<0 || sx>canvas.width || sy+h<0 || sy>canvas.height || h<5) return;
    const frame=walkerSprite(p,camera.position.x+origin.x,camera.position.z+origin.z);
    const phase=p.dist>48?p.phase-(p.phase%2):p.phase;
    allFaces.push({sprite:{...residentSpriteCell(p.kind,phase,frame),sx,sy,w,h},depth});
  }
  function face(p: CanvasFace){
    if("sprite" in p){
      const o=p.sprite;
      const {width,height}=residentSprite;
      ctx.drawImage(atlasWalk,o.column*width,o.row*height,width,height,o.sx,o.sy,o.w,o.h);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(p.points[0],p.points[1]);
    for(let i=2;i<p.points.length;i+=2) ctx.lineTo(p.points[i],p.points[i+1]);
    ctx.closePath();
    if(p.hole){
      ctx.moveTo(p.hole[0],p.hole[1]);
      for(let i=2;i<p.hole.length;i+=2) ctx.lineTo(p.hole[i],p.hole[i+1]);
      ctx.closePath();
    }
    const fillRule=p.hole?"evenodd":"nonzero";
    ctx.fillStyle=p.fill;
    if(p.kind===MAT.glazing){
      ctx.globalAlpha=.30;
      ctx.fill();
      ctx.globalAlpha=1;
      return;
    }
    if(p.kind<MAT.holo) ctx.fill(fillRule);
    if(p.closeSeam){
      ctx.strokeStyle=p.fill;
      ctx.lineWidth=.85;
      ctx.stroke();
    }
    const wide=p.maxX-p.minX, tall=p.maxY-p.minY;
    if(p.kind>=MAT.sign && p.points.length===8 && p.side>=0 && signsImage.complete && signsImage.naturalWidth){
      const ids=billboard[p.side];
      if(ids){
        const [i,j,k]=ids.map(x=>x*2);
        const tile=p.kind-MAT.sign;
        const x=p.points[i],y=p.points[i+1];
        ctx.save();
        ctx.clip();
        ctx.transform(p.points[j]-x,p.points[j+1]-y,p.points[k]-x,p.points[k+1]-y,x,y);
        ctx.globalAlpha=1-p.fog;
        ctx.drawImage(signsImage,(tile%4)*512,Math.floor(tile/4)*256,512,256,0,0,1.015,1.015);
        ctx.restore();
      }
    }
    if(!p.fixedShading && p.distance<320 && wide>12 && tall>11){
      const pavers=p.kind===MAT.steel && p.side===3 && p.width>20;
      const pattern=pavers?concretePattern:p.kind===MAT.panel?panelPattern:p.kind===MAT.steel?metalPattern:p.kind===MAT.grating?metalPattern:p.kind===MAT.glasswall?facadePattern:p.kind===MAT.deck?asphaltPattern:(p.kind===MAT.concrete || p.kind===MAT.tower)?concretePattern:null;
      if(pattern){
        ctx.globalCompositeOperation=p.kind===MAT.glasswall?"source-over":"soft-light";
        const pavement=p.side===3 && p.width>20;
        ctx.globalAlpha=(p.kind===MAT.grating?.52:p.kind===MAT.glasswall?.45:pavement?.28:.76)*(1-p.fog);
        ctx.fillStyle=pattern;
        ctx.fill(fillRule);
        ctx.globalAlpha=1;
        ctx.globalCompositeOperation="source-over";
      }
    }
    if((p.kind===MAT.tower || p.kind===MAT.glasswall) && p.side!==2 && p.side!==3 && p.distance<1130 && p.points.length===8 && p.width>12 && p.height>18){
      const ox=p.points[0],oy=p.points[1];
      const ax=p.points[2]-ox,ay=p.points[3]-oy,bx=p.points[6]-ox,by=p.points[7]-oy;
      const axisA=Math.abs(ay)>Math.abs(by);
      const columns=clamp(Math.round(p.width/(p.side<0?22:14)),1,p.side<0?4:12), rows=clamp(Math.round(p.height/8.4),2,28);
      if(Math.min(Math.hypot(ax,ay),Math.hypot(bx,by))<10) return;
      ctx.save();
      ctx.clip();
      ctx.globalAlpha=(1-p.fog)*.79;
      for(let row=1;row<=rows;row++){
        for(let col=1;col<=columns;col++){
          if((col*17+row*11+row*col*7)%29>10 || (col+row)%7===0) continue;
          const U=col/(columns+1), V=row/(rows+1);
          const u=axisA?V:U,v=axisA?U:V;
          const px=ox+ax*u+bx*v,py=oy+ay*u+by*v;
          if(px<0||py<0||px>canvas.width||py>canvas.height) continue;
          const amber=p.warm?(col+row)%4!==0:(col+row)%4===0;
          ctx.fillStyle=amber?"#ffb676":"#97dfe9";
          const size=clamp(focal/p.distance*1.85,.85,12);
          const vertical=col%3===0;
          ctx.fillRect(px,py,size*(vertical?.51:2.26),size*(vertical?1.54:.42));
        }
      }
      ctx.restore();
    }
  }
  return {
    domElement:canvas,
    outputColorSpace:THREE.SRGBColorSpace,
    setPixelRatio(){},
    setSize(w,h){const resolution=Math.min(1,880*graphics.scale/Math.max(w,h));canvas.width=Math.round(w*resolution);canvas.height=Math.round(h*resolution);},
    render(renderScene){
      const now=performance.now();
      const room=renderScene===interiorScene;
      if(!room){
        exteriorRendered=now-last>=42 && Boolean(canvas.width && canvas.height);
        if(!exteriorRendered) return;
        last=now;
      }else if(!exteriorRendered) return;
      camera.updateMatrixWorld();
      matrix=camera.matrixWorldInverse.elements;
      centerX=canvas.width*.5;
      centerY=canvas.height*.5;
      focal=centerY/Math.tan(camera.fov*Math.PI/360);
      const fog=fogTone.getHex();
      fogRed=(fog>>16)&255;fogGreen=(fog>>8)&255;fogBlue=fog&255;
      const pattern=(image: HTMLImageElement,scale: number)=>{
        if(!image.complete || !image.naturalWidth) return null;
        const result=ctx.createPattern(image,"repeat");
        result?.setTransform(new DOMMatrix().scale(scale));
        return result;
      };
      concretePattern??=pattern(concrete,.29);
      metalPattern??=pattern(metal,.24);
      asphaltPattern??=pattern(asphalt,.46);
      facadePattern??=pattern(facade,.23);
      panelPattern??=pattern(panel,.42);
      if(!room){background();spaceBackground();}
      allFaces.length=0;
      if(renderScene===interiorScene && interior){
        const {building,floor,center,lift,liftDoor}=interior;
        const c=Math.cos(building.heading),s=Math.sin(building.heading),y=floorAltitude(building,floor)-origin.y;
        for(const b of interior.boxes) box(center.x-origin.x+b.x*c+b.z*s,y+b.y,
          center.z-origin.z+b.z*c-b.x*s,b.w,b.h,b.d,b.color,b.material,b.angle+building.heading,b.shape,b.roll,0,0,
          b.floorOpening?{floor:b.floorOpening}:undefined);
        if(liftDoor && liftDoor.offset<1){
          const x=lift.x,z=liftDoor.z;
          box(center.x-origin.x+x*c+z*s,y+liftDoor.y,center.z-origin.z+z*c-x*s,
            liftDoor.width,liftDoor.height,liftDoor.depth,0xffffff,MAT.steel,building.heading,"liftDoor",0,0,0,{top:1-liftDoor.y/liftDoor.height});
        }
        for(const worker of interior.workers){
          const yaw=worker.yaw+building.heading;
          const cos=Math.cos(yaw),sin=Math.sin(yaw);
          const x=center.x-origin.x+worker.x*c+worker.z*s;
          const z=center.z-origin.z+worker.z*c-worker.x*s;
          const phase=interiorWorkerPhase(worker,interior.activityTime);
          for(const part of residentParts(worker.kind,phase,"work")){
            box(x+part.x*cos+part.z*sin,y+worker.y+part.y,z+part.z*cos-part.x*sin,
              part.w,part.h,part.d,part.color,MAT.steel,yaw,part.shape,0,0,part.pitch);
          }
        }
        allFaces.sort((a,b)=>b.depth-a.depth);
        for(const p of allFaces) face(p);
        return;
      }
      if(horizon.visible){
        for(const b of horizon.boxes){
          const x=b.x+horizon.x*SIZE-origin.x,z=b.z+horizon.z*SIZE-origin.z;
          box(x,b.y-origin.y,z,b.w,b.h,b.d,b.color,b.material,b.angle,b.shape,b.roll);
        }
        for(const [y,depth,color] of horizon.plates){
          for(const entry of horizon.pending){
            box(entry.x*SIZE-origin.x,y-origin.y,entry.z*SIZE-origin.z,SIZE,depth,SIZE,color,MAT.concrete,0,"surfacePanel");
          }
        }
      }
      const worldY=camera.position.y+origin.y,band=levelAt(worldY),slice=renderSlice(worldY);
      for(const sector of orbitViewActive?orbitSectors.values():sectors.values()){
        if("stations" in sector && !sector.visible) continue;
        const offX=sector.ox-origin.x,offZ=sector.oz-origin.z;
        if(!orbitViewActive && horizon.kind!=="surface" && Math.hypot(offX-camera.position.x,offZ-camera.position.z)>1810) continue;
        const detailed="detailed" in sector?sector.detailed:undefined;
        for(const {boxes} of visibleSlices(sector,band,detailed===undefined?undefined:slice)) for(const b of boxes){
          if(hiddenOwner.value && hiddenOwner.value===b.owner) continue;
          if(b.shape.startsWith("prop") && Math.hypot(b.x+offX-camera.position.x,b.y-origin.y-camera.position.y,b.z+offZ-camera.position.z)>214) continue;
          if(b.shape==="surfacePanel" && (levelAt(b.y)===TOP ||
              (Math.abs(b.y-origin.y-camera.position.y)<250 && Math.hypot(offX-camera.position.x,offZ-camera.position.z)<900))){
            const tile=SIZE/4;
            for(let iz=0;iz<4;iz++) for(let ix=0;ix<4;ix++){
              box(b.x+offX+(ix-1.5)*tile,b.y-origin.y,b.z+offZ+(iz-1.5)*tile,
                tile,b.h,tile,b.color,b.material,0,b.shape);
            }
            continue;
          }
          const count=!b.shape&&(b.material===MAT.tower||b.material===MAT.glasswall)?Math.min(7,Math.ceil(b.h/355)):1;
          const height=b.h/count;
          const roll=b.shape==="exhaustRotor"?exhaustAngle(b.w,mistTime.value,surfaceVariation(b,sector.ox,sector.oz)/250):b.roll;
          for(let sub=0;sub<count;sub++) box(b.x+offX,b.y-origin.y+(sub+.5-count/2)*height,b.z+offZ,b.w,height,b.d,b.color,b.material,b.angle,renderShape(b.shape,detailed),roll,b.storey);
        }
      }
      for(const part of orbitTrafficParts) box(part.x-origin.x,part.y-origin.y,part.z-origin.z,
        part.w,part.h,part.d,part.color,part.glow?MAT.light:MAT.steel,part.heading,part.shape,0,0,part.pitch);
      for(const bolt of powerBolts) box(bolt.x-origin.x,bolt.y-origin.y,bolt.z-origin.z,.87,bolt.h,.87,bolt.color,MAT.light,bolt.yaw,"",bolt.roll);
      if(trainVisual){
        const {x,y,z,dir}=trainVisual;
        for(const offset of [0,-19.2,-38.4]) for(const [a,b,c,w,h,d,tint,kind] of trainParts){
          box(x+(a+offset)*dir-origin.x,y+b-origin.y,z+c*dir-origin.z,w,h,d,tint,kind);
        }
      }
      flowingTraffic.forEach(car=>{
        const type=trafficClasses[car.kind], high=car.dist<220;
        box(car.x-origin.x,car.y-origin.y,car.z-origin.z,high?type.w:type.w*.52,high?type.h:.35,type.d,
            high?car.tint:0xffb392,high?MAT.steel:MAT.light,car.yaw,high?type.shape:"");
      });
      for(const person of pedestrians){
        if(person.pose!=="rest" && person.dist>24){
          pedestrian(person);
          continue;
        }
        const sin=Math.sin(person.yaw),cos=Math.cos(person.yaw);
        for(const part of residentParts(person.kind,person.phase,person.pose)){
          box(person.x-origin.x+part.x*cos+part.z*sin,person.y-origin.y+part.y,person.z-origin.z+part.z*cos-part.x*sin,
            part.w,part.h,part.d,part.color,MAT.steel,person.yaw,part.shape,0,0,part.pitch);
        }
      }
      for(const {x,y,z,w,h,d,yaw,roll} of fireFlames){
        box(x-origin.x,y-origin.y,z-origin.z,w,h,d,0xffffff,MAT.light,yaw,"campfireFlame",roll);
      }
      if(vehicle.visible) for(const part of vehicle.children){
        if(!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.MeshBasicMaterial)) continue;
        const a=vehicle.rotation.y;
        const x=vehicle.position.x+part.position.x*Math.cos(a)+part.position.z*Math.sin(a);
        const z=vehicle.position.z+part.position.z*Math.cos(a)-part.position.x*Math.sin(a);
        box(x,vehicle.position.y+part.position.y,z,part.scale.x,part.scale.y,part.scale.z,part.material.color.getHex(),part.userData.emissive?MAT.light:MAT.steel,a+part.rotation.y,part===hull?"speeder":part.userData.shape||"");
      }
      allFaces.sort((a,b)=>b.depth-a.depth);
      for(const p of allFaces) face(p);
    }
  };
}

export { canvasRenderer };
