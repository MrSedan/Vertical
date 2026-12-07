import {
  AdditiveBlending,BufferGeometry,CatmullRomCurve3,Color,Curve,CurvePath,DataTexture,DoubleSide,DynamicDrawUsage,EllipseCurve,Float32BufferAttribute,
  FloatType,Group,InstancedBufferAttribute,InstancedMesh,LineCurve,MeshBasicNodeMaterial,NotEqualStencilFunc,Object3D,PlaneGeometry,
  RGBAFormat,Vector2,Vector3,
} from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  Fn,If,attribute,cameraFar,cameraNear,depth,instanceIndex,ivec2,materialColor,modelViewProjection,mrt,normalView,output,positionView,
  perspectiveDepthToLogarithmicDepth,positionGeometry,positionLocal,positionViewDirection,smoothstep,textureLoad,vec3,vec4,
} from "three/tsl";
import { chunkCoord, randomFor } from "../world/world.ts";
import { skylaneTurn } from "../world/layout.ts";
import { skylaneBend, skylaneDirection } from "../world/structure.ts";
import { LEVELS, SIZE, SKYLANE_HEIGHTS as heights } from "../world/world-constants.ts";
import type { Position } from "../world/world-types.ts";
import type { MatrixComposer } from "./instance-matrices.ts";

const SPEEDERS=300,TRAIL_STEPS=13,TRAIL_LENGTH=14,GATE_INTERVAL=250;
const CRUISE_SPEED=90/3.6,LAP_ANGLE=2*Math.PI,SPEED_WAVE=50/90/LAP_ANGLE;
const paint=[0x86bcbf,0xe29d66,0xaabbd0,0x966d68,0xddd4bd];
const amber=new Color(0xfff0d0),red=new Color(0xff1818);

type Skylane={length: number; samples: Float64Array};

function roundedTurn(bend: number){
  const corners=skylaneTurn(bend).map(({x,z})=>new Vector2(x,z));
  const curve=new CurvePath<Vector2>();
  let start=corners[0];
  for(let i=1;i<corners.length-1;i++){
    const corner=corners[i],previous=corners[i-1],next=corners[i+1];
    const radius=36;
    const entry=corner.clone().lerp(previous,radius/corner.distanceTo(previous));
    const exit=corner.clone().lerp(next,radius/corner.distanceTo(next));
    const center=entry.clone().add(exit).sub(corner);
    const from=Math.atan2(entry.y-center.y,entry.x-center.x);
    const to=Math.atan2(exit.y-center.y,exit.x-center.x);
    const clockwise=(corner.x-previous.x)*(next.y-corner.y)<(corner.y-previous.y)*(next.x-corner.x);
    curve.add(new LineCurve(start,entry));
    curve.add(new EllipseCurve(center.x,center.y,radius,radius,from,to,clockwise));
    start=exit;
  }
  curve.add(new LineCurve(start,corners.at(-1)!));
  return curve;
}

function createSkylaneRoutes(seed: string,anchor: Position){
  const cx=chunkCoord(anchor.x),direction=skylaneDirection(anchor.y);
  // Narrower spacing leaves room for the inside lanes at canyon corners.
  const laneScale=anchor.y<LEVELS[4].y?.62:1;
  const bends=new Map<number,CurvePath<Vector2> | null>();
  class SkylaneCurve extends Curve<Vector3>{
    constructor(private base: CatmullRomCurve3){super();}
    override getPoint(t: number,target=new Vector3()){
      const point=this.base.getPoint(t,target);
      const lateral=(point.x-anchor.x)*laneScale;
      point.x=anchor.x+lateral;
      const cz=chunkCoord(point.z),localZ=(point.z-cz*SIZE)*direction;
      if(localZ<=0) return point;
      let turn=bends.get(cz);
      if(turn===undefined){
        const bend=skylaneBend(seed,cx,cz,anchor.y);
        turn=bend?roundedTurn(bend):null;
        bends.set(cz,turn);
      }
      if(turn){
        const progress=localZ/(SIZE/2);
        const center=turn.getPoint(progress),heading=turn.getTangent(progress);
        point.x=anchor.x+center.x+lateral*heading.y;
        point.z=cz*SIZE+(center.y-lateral*heading.x)*direction;
      }
      return point;
    }
  }
  return heights.map((height,lane)=>{
    const random=randomFor(seed,anchor.x,anchor.z,"skylane/"+anchor.y+"/"+lane);
    const radius=14+random()*5,span=SIZE*(4.1+random()*.8);
    const x=anchor.x+(lane%2?24:-24),y=anchor.y+height+(random()-.5)*5,z=anchor.z;
    const points: Vector3[]=[];
    for(const direction of [1,-1]){
      for(let index=0;index<=6;index++){
        const angle=Math.PI*index/6;
        points.push(new Vector3(x+direction*radius*Math.cos(angle),y,z+direction*(span+radius*Math.sin(angle))));
      }
      for(let index=1;index<10;index++){
        points.push(new Vector3(x-direction*radius+(random()-.5)*8,y+(random()-.5)*9,z+direction*span*(1-index/5)));
      }
    }
    if(lane%2) points.reverse();
    const curve=new SkylaneCurve(new CatmullRomCurve3(points,true));
    curve.arcLengthDivisions=laneScale===1?8192:32768;
    const length=curve.getLength(),segments=Math.ceil(length/1.5);
    const samples=new Float64Array((segments+1)*3),point=new Vector3();
    for(let index=0;index<=segments;index++) curve.getPointAt(index/segments,point).toArray(samples,index*3);
    return {length,samples};
  });
}

function sampleSkylane(route: Skylane,distance: number,target: Vector3){
  const {length,samples}=route;
  const remainder=distance%length;
  const offset=(remainder<0?remainder+length:remainder)/length*(samples.length/3-1);
  const index=Math.floor(offset)*3,weight=offset%1;
  return target.set(
    samples[index]+(samples[index+3]-samples[index])*weight,
    samples[index+1]+(samples[index+4]-samples[index+1])*weight,
    samples[index+2]+(samples[index+5]-samples[index+2])*weight,
  );
}

function trafficGeometry(hull: BufferGeometry){
  const positions: number[]=[],normals: number[]=[],colors: number[]=[],parts: number[]=[],indices: number[]=[];
  const vertex=(x: number,y: number,z: number,nx: number,ny: number,nz: number,color: Color,
    power: number,step=-1,width=0)=>{
    const index=positions.length/3;
    positions.push(x,y,z);
    normals.push(nx,ny,nz);
    colors.push(color.r,color.g,color.b);
    parts.push(power,step,width);
    return index;
  };
  const position=hull.getAttribute("position"),normal=hull.getAttribute("normal"),tint=hull.getAttribute("color");
  const color=new Color();
  for(let index=0;index<position.count;index++){
    if(tint) color.setRGB(tint.getX(index),tint.getY(index),tint.getZ(index));
    vertex(position.getX(index)*2.85,position.getY(index)*1.38,position.getZ(index)*4.7,
      normal.getX(index),normal.getY(index),normal.getZ(index),color,0);
  }
  if(hull.index) indices.push(...hull.index.array);
  else for(let index=0;index<position.count;index++) indices.push(index);

  const strip=(a: number,b: number,c: number,d: number)=>indices.push(a,b,c,b,d,c);
  for(const vertical of [0,1]){
    const ribbon=positions.length/3;
    for(let step=0;step<TRAIL_STEPS;step++){
      const fade=1-step/(TRAIL_STEPS-1);
      for(const side of [-1,1]) vertex(0,vertical,0,0,1,0,red,8*fade,step,side*.42*fade);
      if(step>0) strip(ribbon+step*2-2,ribbon+step*2-1,ribbon+step*2,ribbon+step*2+1);
    }
  }

  const geometry=new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("normal",new Float32BufferAttribute(normals,3));
  geometry.setAttribute("aColor",new Float32BufferAttribute(colors,3));
  geometry.setAttribute("aPart",new Float32BufferAttribute(parts,3));
  return geometry;
}

function headlightGeometry(){
  const positions: number[]=[],normals: number[]=[],falloff: number[]=[],indices: number[]=[];
  const sides=12,rings=[[2.34,.10,1],[4,.3,.48],[13.2,1.35,0]];
  for(const lightX of [-.54,.54]){
    const start=positions.length/3;
    for(const [z,radius,intensity] of rings){
      for(let side=0;side<sides;side++){
        const angle=side*LAP_ANGLE/sides,nx=Math.cos(angle),ny=Math.sin(angle);
        positions.push(lightX+radius*nx,-.14+radius*ny,z);
        normals.push(nx,ny,0);
        falloff.push(intensity);
      }
    }
    for(let ring=0;ring<rings.length-1;ring++) for(let side=0;side<sides;side++){
      const a=start+ring*sides+side,b=start+ring*sides+(side+1)%sides;
      indices.push(a,b,a+sides,b,b+sides,a+sides);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("normal",new Float32BufferAttribute(normals,3));
  geometry.setAttribute("aFalloff",new Float32BufferAttribute(falloff,1));
  return geometry;
}

function createSkylanes(hull: BufferGeometry){
  const group=new Group();
  group.name="Skylanes";
  group.visible=false;
  const geometry=trafficGeometry(hull);
  const colors=new Float32Array(SPEEDERS*3),paintAttribute=new InstancedBufferAttribute(colors,3);
  geometry.setAttribute("aPaint",paintAttribute);
  const path=new Float32Array(SPEEDERS*TRAIL_STEPS*4);
  const pathTexture=new DataTexture(path,TRAIL_STEPS,SPEEDERS,RGBAFormat,FloatType);
  const material=new MeshBasicNodeMaterial({side:DoubleSide});
  const part=attribute("aPart","vec3"),base=attribute("aColor","vec3");
  const power=part.x,step=part.y,width=part.z;
  material.positionNode=Fn(()=>{
    const center=positionLocal.toVar();
    If(step.greaterThanEqual(0),()=>{
      const point=textureLoad(pathTexture,ivec2(step,instanceIndex));
      const angle=point.w;
      const across=positionGeometry.y.equal(1).select(vec3(0,1,0),vec3(angle.cos(),0,angle.sin().negate()));
      center.assign(point.xyz.add(across.mul(width)));
    });
    return center;
  })();
  material.colorNode=vec4(step.lessThan(0).and(power.equal(0)).select(base.mul(attribute("aPaint","vec3")),vec3(0)),1);
  Object.assign(material,{emissiveNode:base.mul(power)});
  const traffic=new InstancedMesh(geometry,material,SPEEDERS);
  traffic.name="Skylane speeders";
  traffic.frustumCulled=false;
  traffic.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(traffic);

  const headlightMaterial=new MeshBasicNodeMaterial({color:amber,blending:AdditiveBlending,
    transparent:true,depthWrite:false,side:DoubleSide});
  headlightMaterial.forceSinglePass=true;
  const edge=smoothstep(.04,.65,normalView.dot(positionViewDirection).abs());
  const falloff=attribute("aFalloff","float");
  headlightMaterial.opacityNode=falloff.mul(falloff).mul(edge).mul(.42);
  // Add light to the HDR buffers without changing the surface data used by AO and SSR.
  headlightMaterial.mrtNode=mrt({emissive:vec4(materialColor.mul(falloff).mul(4),output.a),surface:vec4(0)});
  const headlights=new InstancedMesh(headlightGeometry(),headlightMaterial,SPEEDERS);
  headlights.name="Skylane headlights";
  headlights.frustumCulled=false;
  headlights.instanceMatrix=traffic.instanceMatrix;
  group.add(headlights);

  // Use two front faces so both directions get the same stencil test in WebGPU.
  const gateMarks: BufferGeometry[]=[];
  for(const x of [-1,1]) for(const y of [-1,1]){
    gateMarks.push(new PlaneGeometry(2.2,.10).translate(x*6.9,y*3,0));
    gateMarks.push(new PlaneGeometry(.10,.82).translate(x*8,y*2.59,0));
  }
  const gateFace=mergeGeometries(gateMarks)!;
  const gateGeometry=mergeGeometries([gateFace,gateFace.clone().rotateY(Math.PI)])!;
  for(const mark of gateMarks) mark.dispose();
  gateFace.dispose();
  const gateMaterial=new MeshBasicNodeMaterial({color:0x8dd3de,transparent:true,opacity:.36,
    depthTest:true,depthWrite:false,stencilWrite:true,stencilFunc:NotEqualStencilFunc,stencilWriteMask:0});
  // Three r170 skips logarithmic depth setup when depthWrite is false.
  gateMaterial.colorNode=Fn(()=>{
    depth.assign(perspectiveDepthToLogarithmicDepth(modelViewProjection().w,cameraNear,cameraFar)).append();
    return materialColor;
  })();
  gateMaterial.opacityNode=smoothstep(230,520,positionView.z.negate()).oneMinus().mul(.36);
  gateMaterial.mrtNode=mrt({emissive:vec4(0),surface:vec4(0)});
  let gates: InstancedMesh<BufferGeometry,MeshBasicNodeMaterial>;

  const boxes=Array.from({length:SPEEDERS},()=>({x:0,y:0,z:0,w:1,h:1,d:1,angle:0,roll:0}));
  const speeders=boxes.map((_,index)=>({lane:index%heights.length,phase:0}));
  const matrix=new Object3D(),point=new Vector3(),next=new Vector3(),gateOrigin=new Vector3(Infinity,Infinity,Infinity);
  let routes: Skylane[]=[];
  let key="";
  const heading=(route: Skylane,distance: number)=>{
    sampleSkylane(route,distance-.75,point);
    sampleSkylane(route,distance+.75,next);
    return Math.atan2(next.x-point.x,next.z-point.z);
  };

  function update(seed: string,anchor: Position,seconds: number,origin: Vector3,compose?: MatrixComposer){
    const nextKey=JSON.stringify([seed,anchor.x,anchor.y,anchor.z]);
    const changed=key!==nextKey;
    if(changed){
      key=nextKey;
      routes=createSkylaneRoutes(seed,anchor);
      const random=randomFor(seed,anchor.x,anchor.z,"speeders/"+anchor.y);
      const color=new Color();
      for(const [index,speeder] of speeders.entries()){
        speeder.phase=(Math.floor(index/heights.length)+.25+.5*random())/(SPEEDERS/heights.length);
        color.setHex(paint[Math.floor(paint.length*random())]).toArray(colors,index*3);
      }
      paintAttribute.needsUpdate=true;
      if(gates){
        gates.removeFromParent();
        gates.dispose();
      }
      gates=new InstancedMesh(gateGeometry,gateMaterial,routes.reduce((sum,route)=>sum+Math.ceil(route.length/GATE_INTERVAL),0));
      gates.name="Skylane gates";
      gates.frustumCulled=false;
      gates.renderOrder=2;
      group.add(gates);
    }
    if(changed || !gateOrigin.equals(origin)){
      gateOrigin.copy(origin);
      let index=0;
      for(const route of routes) for(let distance=0;distance<route.length;distance+=GATE_INTERVAL){
        matrix.rotation.set(0,heading(route,distance),0);
        sampleSkylane(route,distance,matrix.position).sub(origin);
        matrix.updateMatrix();
        gates.setMatrixAt(index++,matrix.matrix);
      }
      gates.instanceMatrix.needsUpdate=true;
    }
    for(const [index,{lane,phase}] of speeders.entries()){
      const route=routes[lane],box=boxes[index];
      // Share a speed curve across the lane so staggered speeders cannot overtake.
      const progress=(phase+seconds*CRUISE_SPEED/route.length)%1;
      const along=route.length*(progress+SPEED_WAVE*Math.sin(progress*LAP_ANGLE));
      box.angle=heading(route,along);
      sampleSkylane(route,along,point).sub(origin);
      box.x=point.x;
      box.y=point.y;
      box.z=point.z;
      const sin=Math.sin(box.angle),cos=Math.cos(box.angle);
      let previousX=box.x,previousZ=box.z;
      for(let step=0;step<TRAIL_STEPS;step++){
        const distance=along-2.34-step*TRAIL_LENGTH/(TRAIL_STEPS-1);
        const offset=(index*TRAIL_STEPS+step)*4;
        sampleSkylane(route,distance,point).sub(origin);
        const x=point.x-box.x,z=point.z-box.z;
        // The vertex shader applies the hull's instance matrix to the ribbon.
        path[offset]=x*cos-z*sin;
        path[offset+1]=point.y-box.y-.14;
        path[offset+2]=x*sin+z*cos;
        path[offset+3]=Math.atan2(previousX-point.x,previousZ-point.z)-box.angle;
        previousX=point.x;
        previousZ=point.z;
      }
    }
    if(compose) compose(boxes,0,traffic.instanceMatrix.array as Float32Array);
    else for(const [index,box] of boxes.entries()){
      matrix.position.set(box.x,box.y,box.z);
      matrix.rotation.set(0,box.angle,0,"YXZ");
      matrix.updateMatrix();
      traffic.setMatrixAt(index,matrix.matrix);
    }
    traffic.instanceMatrix.needsUpdate=true;
    pathTexture.needsUpdate=true;
    group.visible=true;
  }

  return {group,traffic,trail:pathTexture,get gates(){return gates;},update};
}

export { createSkylaneRoutes,createSkylanes,sampleSkylane };
