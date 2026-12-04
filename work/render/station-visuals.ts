import * as THREE from "three/webgpu";
import { materialColor, mrt } from "three/tsl";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { AssetLod } from "./lod.ts";
import { MATERIAL_DURASTEEL } from "./materials.ts";
import { makeGeometry } from "./shape-geometry.ts";
import { ringCenter } from "../game/station-decks.ts";
import type { Position } from "../world/world-types.ts";

type Point = [number, number, number];
type Dock = Position & { w: number; d: number };
type OrbitalStation = Position & { id: string; type: 0 | 1 | 2; title: string; shuttlePier: Dock };
type Animated = (now: number) => void;
type Material = THREE.MeshStandardNodeMaterial | THREE.MeshBasicNodeMaterial;

const tau=Math.PI*2;
const alongY=new THREE.Vector3(0,1,0);
const alongZ=new THREE.Vector3(0,0,1);
const ribs=0x78949d,armor=0x42596a,navy=0x1a2838,white=0xf0f4f8,amber=0xffac43;
const blue=0x60ccff,green=0x64ffe1,red=0xff5646,yellow=0xeaba4b;

class StationKit {
  group=new THREE.Group();
  animations: Animated[]=[];
  materials=new Map<string, Material>();
  textures: THREE.Texture[]=[];

  constructor(id: string){this.group.name=id;}

  paint(color: number,vertexColors=false){
    const key=`paint:${color}:${vertexColors}`;
    if(!this.materials.has(key)) this.materials.set(key,new THREE.MeshStandardNodeMaterial({...MATERIAL_DURASTEEL,color,vertexColors}));
    return this.materials.get(key)!;
  }

  light(color: number,power=2){
    const key=`light:${color}:${power}`;
    if(!this.materials.has(key)){
      const material=new THREE.MeshBasicNodeMaterial({color:new THREE.Color(color).multiplyScalar(power)});
      material.mrtNode=mrt({emissive:materialColor});
      this.materials.set(key,material);
    }
    return this.materials.get(key)!;
  }

  groupAt(name: string,parent: THREE.Group,position: Point){
    const group=new THREE.Group();
    group.name=name;
    group.position.set(...position);
    parent.add(group);
    return group;
  }

  mesh(parent: THREE.Group,name: string,geometry: THREE.BufferGeometry,material: Material,position: Point){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  }

  update(now: number){for(const animate of this.animations) animate(now);}

  dispose(){
    this.group.removeFromParent();
    this.group.traverse(object=>{if(object instanceof THREE.Mesh) object.geometry.dispose();});
    for(const material of this.materials.values()) material.dispose();
    for(const texture of this.textures) texture.dispose();
  }
}

class StationBatch {
  parts=new Map<Material, THREE.BufferGeometry[]>();

  add(geometry: THREE.BufferGeometry,material: Material,position: Point,rotation=0){
    geometry.rotateY(rotation).translate(...position);
    const parts=this.parts.get(material)??[];
    parts.push(geometry);
    this.parts.set(material,parts);
  }

  box(material: Material,position: Point,[w,h,d]: Point,rotation=0){
    this.add(new THREE.BoxGeometry(w,h,d),material,position,rotation);
  }

  model(name: string,material: Material,position: Point,[w,h,d]: Point,rotation=0){
    this.add(makeGeometry(name).clone().scale(w,h,d),material,position,rotation);
  }

  cylinder(material: Material,position: Point,top: number,bottom: number,height: number,segments=12){
    this.add(new THREE.CylinderGeometry(top,bottom,height,segments),material,position);
  }

  ring(material: Material,position: Point,radius: number,tube: number,segments: number,horizontal=true,flatten=1){
    const geometry=new THREE.TorusGeometry(radius,tube,6,segments);
    if(horizontal) geometry.rotateX(-Math.PI/2);
    else geometry.rotateZ(Math.PI/8).scale(1,flatten,1);
    this.add(geometry,material,position);
  }

  beam(material: Material,start: Point,end: Point,w: number,h=w){
    const direction=new THREE.Vector3(...end).sub(new THREE.Vector3(...start));
    const center=new THREE.Vector3(...start).addScaledVector(direction,.5);
    const geometry=new THREE.BoxGeometry(w,h,direction.length());
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(alongZ,direction.normalize()));
    this.add(geometry,material,center.toArray());
  }

  finish(group: THREE.Group){
    for(const [material,parts] of this.parts){
      const geometry=mergeGeometries(parts)!;
      group.add(new THREE.Mesh(geometry,material));
      for(const part of parts) part.dispose();
    }
  }
}

function radial(angle: number,distance: number,y: number,center=0): Point{
  return [Math.sin(angle)*distance,y,center+Math.cos(angle)*distance];
}

function customRing(kit: StationKit,group: THREE.Group,lod: AssetLod){
  const detail=lod===0,mid=lod===1,segments=detail?96:mid?48:24;
  const hull=kit.paint(armor),edge=kit.paint(ribs),dark=kit.paint(navy),mark=kit.light(blue,1.12);
  const ring=new THREE.TorusGeometry(570,30,detail?14:mid?8:4,segments);
  ring.rotateX(-Math.PI/2);
  kit.mesh(group,"class-a-ring",ring,hull,[0,160,ringCenter]);
  const parts=new StationBatch();
  parts.ring(mark,[0,167,ringCenter],594,2.2,segments);
  parts.ring(edge,[0,151,ringCenter],624,5,segments);
  for(let i=0;i<4;i++){
    const angle=i*tau/4;
    parts.beam(hull,radial(angle,89,160,ringCenter),radial(angle,632,160,ringCenter),25,20);
    parts.box(edge,radial(angle,566,163,ringCenter),[60,44,114],angle);
    if(lod===2) continue;
    const base=radial(angle,619,177,ringCenter);
    parts.cylinder(dark,base,14,20,19,10);
    for(const side of [-1,1]){
      const x=Math.cos(angle)*side*7,z=-Math.sin(angle)*side*7;
      const source=radial(angle,618,188,ringCenter),target=radial(angle,672,198,ringCenter);
      parts.beam(edge,[source[0]+x,source[1],source[2]+z],[target[0]+x,target[1],target[2]+z],4.5);
    }
    const [x,,z]=radial(angle,573,0,ringCenter);
    parts.beam(edge,[x,180,z],[x,251,z],4.2);
    parts.ring(edge,[x,247,z],19,1.5,12);
    if(detail) for(const offset of [-15,15]){
      parts.beam(edge,[x-12,237,z+offset],[x+12,253,z+offset],2);
      parts.beam(edge,[x+12,237,z+offset],[x-12,253,z+offset],2);
    }
  }
  // The cradle sits below the existing habitable hub and leaves the center open.
  for(const x of [-89,89]){
    parts.box(dark,[x,-121,ringCenter],[19,22,280]);
    parts.box(mark,[x,-108,ringCenter],[4,2,271]);
    if(lod===2) continue;
    for(const z of [-230,-130,-30]){
      parts.beam(edge,[x,-122,z],[x*.65,-69,z],7);
      parts.box(hull,[x*.65,-67,z],[28,6,15]);
    }
  }
  if(detail) for(let i=0;i<24;i++){
    const angle=i*tau/24;
    parts.model("ringArmor",kit.paint(0xe0e9ed,true),radial(angle,580,188,ringCenter),[38,23,55],angle);
  }
  parts.finish(group);
}

function cargoFrame(kit: StationKit,group: THREE.Group,lod: AssetLod){
  const detail=lod===0,hull=kit.paint(armor),edge=kit.paint(ribs),track=kit.paint(yellow),strip=kit.light(blue,1.2);
  const parts=new StationBatch();
  const containerPaint=[kit.paint(0x9d6455),kit.paint(0x476a78),kit.paint(0xb78c59),kit.paint(0x5e7569)];
  for(const side of [-1,1]){
    const x=side*385,outer=side*452;
    for(const y of [31,134]){
      parts.box(hull,[outer,y,-199],[9,9,800]);
      parts.box(hull,[x,y,-199],[9,9,800]);
      parts.box(strip,[outer,y+5,-199],[2.5,1.2,795]);
    }
    for(let i=0;i<5;i++){
      const z=-593+i*192;
      parts.beam(edge,[outer,31,z],[outer,134,z],9);
      parts.beam(edge,[outer,134,z],[x,134,z],7);
      if(lod===2) continue;
      if(i<4) parts.beam(edge,[outer,31,z],[outer,134,z+192],5.5);
      for(const row of [-1,1]){
        const offset=row*38;
        const tint=(i+(row+1)/2)%4;
        if(detail){
          const color=containerPaint[tint].color.getHex();
          parts.model("cargoPod",kit.paint(color,true),[side*417,50,z+offset],[64,34,47],side*Math.PI/2);
          parts.box(containerPaint[(i+2)%4],[side*417,82,z+offset],[47,26,64]);
        }else parts.box(containerPaint[tint],[side*417,50,z+offset],[47,34,64]);
      }
    }
    for(const lane of [-1,1]) parts.box(track,[side*416+lane*31,140,-199],[4,4,794]);
    if(lod<2){
      const crane=kit.groupAt(`cargo-crane-${side}`,group,[side*416,144,-186]);
      const frame=new StationBatch();
      frame.box(track,[0,16,0],[71,7,9]);
      frame.box(edge,[0,7,0],[16,17,14]);
      frame.box(track,[0,3,-7],[12,2,10]);
      frame.finish(crane);
      kit.animations.push(now=>{crane.position.z=-194+side*155*Math.sin(now*.23);});
    }
    parts.add(new THREE.SphereGeometry(43,detail?24:12,detail?16:8),hull,[side*438,-48,-286]);
    parts.ring(strip,[side*438,-48,-286],43,1.8,detail?32:16);
    if(lod<2){
      parts.ring(edge,[side*438,-66,-286],39.5,2.8,24);
      parts.beam(edge,[side*410,-35,-286],[side*387,29,-286],7);
      for(const y of [-70,-61,-52,-43,-34,-25]) parts.box(strip,[side*479,y,-276],[2.1,4,11]);
    }
    if(detail){
      const drone=kit.groupAt(`cargo-drone-${side}`,group,[side*462,167,-202]);
      const body=new StationBatch();
      body.box(edge,[0,0,0],[11,4,15]);
      body.box(kit.paint(navy),[0,-4,0],[9,6,11]);
      for(const arm of [-1,1]){
        body.box(track,[arm*8,0,0],[6,2,9]);
        body.box(strip,[arm*9,-1.2,0],[2,1.2,6]);
      }
      body.finish(drone);
      kit.animations.push(now=>{
        const phase=now*.48+(side+1)*Math.PI/2;
        drone.position.set(side*(457+34*Math.cos(phase)),135+32*Math.sin(phase)**2,-200+197*Math.sin(phase));
        drone.rotation.y=Math.atan2(-side*34*Math.sin(phase),197*Math.cos(phase));
      });
    }
  }
  parts.finish(group);
}


function atmosphereMooring(kit: StationKit,group: THREE.Group,lod: AssetLod){
  const parts=new StationBatch();
  const hull=kit.paint(armor),shell=kit.paint(white),edge=kit.paint(ribs),dark=kit.paint(navy);
  const glow=kit.light(blue,1.25),approach=kit.light(green,1.45),segments=lod===0?32:lod===1?16:8;
  parts.cylinder(hull,[0,37,0],41,55,339,segments);
  parts.cylinder(shell,[0,217,0],9,41,95,segments);
  parts.cylinder(hull,[0,-139,0],55,19,128,segments);
  for(const y of [-164,-124,-84]){
    parts.ring(shell,[0,y,0],76,11,segments);
    parts.ring(glow,[0,y-3,0],82,4,segments);
    for(let i=0;i<4;i++){
      const angle=i*tau/4;
      parts.beam(edge,radial(angle,27,y-21),radial(angle,79,y),9);
    }
  }
  for(const [index,y] of [15,78,141].entries()){
    parts.cylinder(shell,[0,y,0],114,96,10,segments);
    parts.cylinder(hull,[0,y+43,0],79,112,11,segments);
    parts.ring(glow,[0,y+47,0],82,2.5,segments);
    for(let i=0;i<6;i++){
      const angle=(i+index*.5)*tau/6;
      parts.box(dark,radial(angle,101,y+21),[8,42,15],angle);
      parts.box(shell,radial(angle,136,y),[32,8,66],angle);
      parts.box(approach,radial(angle,158,y+4.4),[25,1.2,3],angle);
      if(lod===2) continue;
      parts.beam(edge,radial(angle,110,y+38),radial(angle,179,y+14),6);
      if(lod===0) parts.model("ringArmor",kit.paint(0xc3d0db,true),radial(angle,176,y+14),[15,9,31],angle);
      else parts.box(hull,radial(angle,176,y+14),[15,9,31],angle);
      parts.box(approach,radial(angle,189,y+16),[9,2,2],angle);
      if(lod===0) for(const side of [-1,1]){
        const a=angle+side*.12;
        parts.beam(edge,radial(a,110,y+6),radial(a,163,y+6),1.8);
        parts.beam(edge,radial(a,130,y+4),radial(a,130,y+6),1.4);
        parts.beam(edge,radial(a,160,y+4),radial(a,160,y+6),1.4);
      }
    }
  }
  parts.finish(group);
}

function docking(kit: StationKit,parent: THREE.Group,name: string,x: number,z: number,w: number,height: number,exitSide: number,lod: AssetLod){
  const radius=w*.51,half=height/2,flatten=half/radius;
  const dock=kit.groupAt(name,parent,[x,half,z]);
  const parts=new StationBatch(),hull=kit.paint(armor),edge=kit.paint(ribs),seal=kit.paint(navy);
  const safety=kit.paint(yellow),guide=kit.light(amber,1.8);
  // Tie the octagonal seal into the surrounding rectangular hangar structure.
  const outer=w/2+3,bottom=-half-1,top=56-half;
  const bulkhead=new THREE.Shape([
    new THREE.Vector2(-outer,bottom),new THREE.Vector2(outer,bottom),
    new THREE.Vector2(outer,top),new THREE.Vector2(-outer,top),
  ]);
  bulkhead.holes.push(new THREE.Path(Array.from({length:8},(_,index)=>{
    const angle=Math.PI/8+index*tau/8;
    return new THREE.Vector2(Math.cos(angle)*(radius+1),Math.sin(angle)*(radius+1)*flatten);
  })));
  const casing=new THREE.ExtrudeGeometry(bulkhead,{depth:5,bevelEnabled:false});
  parts.add(mergeVertices(casing),hull,[0,0,-3]);
  casing.dispose();
  parts.ring(hull,[0,0,.8],radius+2,2.4,8,false,flatten);
  parts.ring(guide,[0,0,3.8],radius+2,.28,8,false,flatten);
  for(const z of lod===0?[2,3.7,5.4,7.1]:lod===1?[2,6]:[]){
    parts.ring(seal,[0,0,z],radius+1,1.12,8,false,flatten);
  }
  for(const angle of [Math.PI/2,Math.PI*7/6,Math.PI*11/6]){
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const anchor: Point=[dx*(radius+6),dy*(half+5),4];
    const tip: Point=[dx*(radius+1.5),dy*(half+1.5),14];
    if(lod===0){
      const start=new THREE.Vector3(...anchor),end=new THREE.Vector3(...tip);
      const axis=end.clone().sub(start);
      const geometry=makeGeometry("dockActuator").clone().scale(3.9,axis.length(),3.9);
      geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(alongY,axis.normalize()));
      parts.add(geometry,kit.paint(0xe0e9ed,true),start.lerp(end,.5).toArray());
      parts.beam(seal,tip,[tip[0]-.9*dx,tip[1]-.9*dy,17.5],2.2);
    }else parts.beam(edge,anchor,tip,3.1);
  }
  for(const sign of [-1,1]){
    const axis=sign*radius*.7;
    parts.box(guide,[axis,-half+2,56],[.2,.22,95]);
    if(lod===2) continue;
    const gantry=sign*(radius+3.4),rail=gantry+sign*2;
    parts.box(hull,[gantry,-half+1,10],[4.2,.42,24]);
    parts.box(safety,[rail,-half+2.55,10],[.18,.18,25]);
    for(const z of [0,5,10,15,20]){
      parts.box(safety,[rail,-half+1.85,z],[.18,1.4,.18]);
      parts.box(guide,[gantry,-half+1.24,z],[.52,.11,.5]);
    }
    if(lod===0){
      const swing=kit.groupAt(`refueling-boom-${sign}`,dock,[gantry,7,3]);
      const machinery=new StationBatch();
      machinery.beam(edge,[0,0,0],[sign*4,-3,14],1.7);
      machinery.beam(edge,[sign*4,-3,14],[sign*2,-6,19],1.25);
      const conduit=new THREE.CatmullRomCurve3([[0,0,0],[sign*6,-5,9],[sign*4,-5,15],[sign*2,-6,19]]
        .map(pos=>new THREE.Vector3(...pos)));
      machinery.add(new THREE.TubeGeometry(conduit,10,.45,6,false),seal,[0,0,0]);
      const umbilical=new THREE.CatmullRomCurve3([[0,-.8,0],[sign*3,-7,7],[sign*4,-6,13],[sign*2,-6,19]]
        .map(pos=>new THREE.Vector3(...pos)));
      machinery.add(new THREE.TubeGeometry(umbilical,10,.22,5,false),safety,[0,0,0]);
      machinery.finish(swing);
      kit.animations.push(now=>{swing.rotation.y=sign*.12*Math.sin(now*.5);});
    }
  }
  parts.finish(dock);
  if(lod===2) return;
  for(const route of [-1,1]){
    const exit=route===1;
    const corridor=kit.groupAt(exit?"exit-corridor":"entry-corridor",dock,[route*exitSide*w*.23,0,0]);
    const projection=new StationBatch(),light=kit.light(exit?red:green,1.5);
    const spanX=w*.16,spanY=height*.23;
    for(const [i,distance] of [28,76,144].entries()){
      for(let j=0;j<4;j++){
        const a=(j+.5)*tau/4;
        const [u,v]=[Math.cos(a),Math.sin(a)];
        projection.beam(light,[u*spanX,v*spanY,distance],[(u-Math.sign(u)*.21)*spanX,v*spanY,distance],.55-i*.09);
        projection.beam(light,[u*spanX,v*spanY,distance],[u*spanX,(v-Math.sign(v)*.21)*spanY,distance],.55-i*.09);
      }
    }
    projection.finish(corridor);
    kit.animations.push(now=>{corridor.rotation.z=route*now*.25;});
  }
}

const glyphs: Record<string, string>={
  0:"01110100011001110101110011000101110",1:"00100011000010000100001000010001110",2:"01110100010000100110010001000011111",
  3:"11110000010000101110000010000111110",4:"00010001100101010010111110001000010",5:"11111100001000011110000010000111110",
  6:"01110100001000011110100011000101110",7:"11111000010001000100010000100001000",8:"01110100011000101110100011000101110",
  9:"01110100011000101111000010000101110",C:"01111100001000010000100001000001111",M:"10001110111010110101100011000110001",
  R:"11110100011000111110101001001010001","-":"00000000000000001110000000000000000",
};

function telemetry(kit: StationKit,parent: THREE.Group,callsign: string,position: Point,width: number){
  const pixels=callsign.length*6+1,mask=new Uint8Array(pixels*9*4);
  for(const [i,char] of [...callsign].entries()) for(const [j,value] of [...glyphs[char]].entries()){
    const column=1+i*6+j%5,row=7-Math.floor(j/5),offset=(row*pixels+column)*4;
    mask.set([168,244,255,value==="1"?255:0],offset);
  }
  const texture=new THREE.DataTexture(mask,pixels,9);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.needsUpdate=true;
  kit.textures.push(texture);
  const material=new THREE.MeshBasicNodeMaterial({map:texture,color:new THREE.Color().setScalar(1.7),alphaTest:.5,side:THREE.DoubleSide});
  kit.materials.set("callsign",material);
  kit.mesh(parent,"callsign",new THREE.PlaneGeometry(width,width*9/pixels),material,position);
  const emitters=new StationBatch();
  for(const side of [-1,1]){
    const x=position[0]+side*width*.53,y=position[1]-width*.12,z=position[2]-14;
    emitters.box(kit.paint(navy),[x,y,z],[4,4,8]);
    emitters.box(kit.light(blue,2),[x,y,z+4],[2.5,2.5,.4]);
  }
  emitters.finish(parent);
}

function strobes(kit: StationKit,points: Point[]){
  const lights=kit.groupAt("perimeter-strobes",kit.group,[0,0,0]);
  const lamps=new StationBatch();
  for(const point of points) lamps.add(new THREE.IcosahedronGeometry(3.2,0),kit.light(0xffffff,7),point);
  lamps.finish(lights);
  kit.animations.push(now=>{lights.visible=now%.5<.075;});
}

function stationVisual(kit: StationKit,tiers: THREE.Group[]){
  const bounds=new THREE.Box3().setFromObject(kit.group);
  const update=(lod: AssetLod,now: number)=>{
    for(const [i,tier] of tiers.entries()) tier.visible=i===lod;
    kit.update(now);
  };
  update(0,0);
  return {group:kit.group,bounds,update,dispose:()=>kit.dispose()};
}

function buildOrbitalStationVisual(site: OrbitalStation,hangarLip: number){
  const kit=new StationKit(site.id),tiers=[];
  const custom=site.type===0;
  for(const lod of [0,1,2] as const){
    const tier=kit.groupAt(`lod-${lod}`,kit.group,[0,0,0]);
    if(custom) customRing(kit,tier,lod);
    else cargoFrame(kit,tier,lod);
    docking(kit,tier,"flight-collar",0,hangarLip,107,45,-1,lod);
    docking(kit,tier,"shuttle-collar",site.shuttlePier.x-site.x,hangarLip,61,36,1,lod);
    tiers.push(tier);
  }
  const number=site.title.match(/\d+$/)?.[0]??"000";
  telemetry(kit,kit.group,`${custom?"R":"C"}-${number}`,[site.shuttlePier.x-site.x,64,hangarLip+20],48);
  strobes(kit,custom?Array.from({length:4},(_,i)=>radial(i*tau/4,635,170,ringCenter)):
    [[-453,146,-600],[453,146,-600],[-453,146,209],[453,146,209]]);
  return stationVisual(kit,tiers);
}

function buildAtmosphericStationVisual(id: string){
  const kit=new StationKit(id),tiers=[];
  for(const lod of [0,1,2] as const){
    const tier=kit.groupAt(`lod-${lod}`,kit.group,[0,0,0]);
    atmosphereMooring(kit,tier,lod);
    tiers.push(tier);
  }
  const number=id.match(/\d+$/)?.[0]??"000";
  telemetry(kit,kit.group,`M-${number}`,[0,50,154],37);
  strobes(kit,Array.from({length:6},(_,i)=>radial(i*tau/6,192,15)));
  return stationVisual(kit,tiers);
}

function observation(kit: StationKit,w: number,d: number,h: number){
  const glass=new THREE.MeshBasicNodeMaterial({color:0x7dbbdc,opacity:.12,transparent:true,side:THREE.BackSide,depthWrite:false});
  kit.materials.set("observation-glass",glass);
  const geometry=new THREE.SphereGeometry(1,48,16,0,tau,0,Math.PI/2).scale(w*.65,h*.51,d*.65);
  kit.mesh(kit.group,"observation-dome",geometry,glass,[0,h-.68,0]);
  const frame=new StationBatch(),rib=kit.paint(ribs),trim=kit.paint(navy),display=kit.light(blue,1.7);
  for(let i=0;i<8;i++){
    const angle=i*tau/8;
    const points=Array.from({length:9},(_,j)=>{
      const a=j*Math.PI/16,r=Math.cos(a);
      return new THREE.Vector3(Math.cos(angle)*r*w*.65,h-.68+Math.sin(a)*h*.51,Math.sin(angle)*r*d*.65);
    });
    frame.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),16,.17,6,false),rib,[0,0,0]);
  }
  for(const side of [-1,1]) for(const z of [-d/2+7,-d*.125,d*.135]){
    const x=side*(w/2-3.1);
    frame.box(trim,[x,.957,z],[4.4,.08,1.83]);
    frame.box(rib,[x+side*2.08,.994,z],[.26,.17,1.87]);
    frame.box(display,[x+side*1.95,1.082,z],[.22,.025,.79]);
  }
  const center=-d*.185;
  frame.ring(display,[0,2.38,center],2.42,.022,36);
  frame.ring(display,[0,2.59,center],1.22,.021,24);
  frame.finish(kit.group);
  const holo=kit.groupAt("orbital-traffic-vectors",kit.group,[0,2.76,center]);
  const vectors=new StationBatch();
  for(const [x,z,r] of [[-.43,1.2,1.7],[.6,-.84,1.3],[1.7,.58,1.36]]){
    vectors.beam(display,[x,0,z],[x,0,z+r],.028);
    vectors.beam(display,[x,0,z+r],[x-.2,0,z+r-.27],.028);
    vectors.beam(display,[x,0,z+r],[x+.2,0,z+r-.27],.028);
  }
  vectors.finish(holo);
  kit.animations.push(now=>{holo.rotation.y=now*.19;});

  const planet=new THREE.SphereGeometry(154,88,44);
  const vertices=planet.attributes.position,colors=[];
  const sea=new THREE.Color(0x101c38),haze=new THREE.Color(0x5ca8db),light=new THREE.Color(0xdb9171);
  const tint=new THREE.Color();
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const cloud=Math.sin(x*.77+Math.sin(z*.57)*2)*Math.cos(z*.32+x*.12);
    const limb=Math.max(0,(y-132)/22);
    tint.copy(sea).lerp(haze,limb**5).lerp(light,Math.max(0,cloud-.57)*.62);
    colors.push(tint.r,tint.g,tint.b);
  }
  planet.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  const planetMaterial=new THREE.MeshBasicNodeMaterial({vertexColors:true});
  kit.materials.set("observation-planet",planetMaterial);
  kit.mesh(kit.group,"planetary-horizon",planet,planetMaterial,[0,-155,-d/2-94]);
}

function customs(kit: StationKit,w: number,d: number,h: number,isExit: boolean){
  const parts=new StationBatch(),panel=kit.paint(white),door=kit.paint(navy),frame=kit.paint(ribs);
  const rail=kit.light(blue,1.3),clear=kit.light(green,1.5),hold=kit.light(red,1.52);
  for(const sign of [-1,1]){
    for(const z of [-d*.26,-d*.08,d*.10,d*.28]){
      parts.box(panel,[sign*(w/2-.23),h-1.6,z],[.11,1.45,d*.18-.25]);
      parts.box(door,[sign*(w/2-.30),h-1.96,z],[.09,.49,d*.18-.31]);
      parts.box(rail,[sign*(w/2-.36),h-1.67,z],[.08,.08,d*.12]);
    }
    if(isExit){
      parts.box(frame,[sign*1.73,1.63,d/2-.34],[.24,3.26,.3]);
      parts.box(sign<0?clear:hold,[sign*1.66,1.7,d/2-.51],[.085,2.68,.046]);
      parts.model("bulkheadDoor",kit.paint(0xb7c9d6,true),[sign*.81,1.55,d/2-.36],[1.58,2.96,.21]);
    }
  }
  if(isExit){
    parts.box(frame,[0,3.26,d/2-.36],[3.77,.25,.32]);
    parts.box(rail,[0,3.13,d/2-.54],[3.26,.08,.08]);
  }
  parts.finish(kit.group);
}

function engineering(kit: StationKit,w: number,d: number,h: number){
  const parts=new StationBatch(),frame=kit.paint(ribs),shield=kit.paint(navy),light=kit.light(blue,1.9);
  const z=-d*.19,y=Math.min(6.88,h-2.1);
  const core=kit.mesh(kit.group,"reactor-core",new THREE.IcosahedronGeometry(1.09,2),kit.light(0x39aaff,4),[0,y,z]);
  for(const offset of [-.9,0,.9]){
    parts.ring(shield,[0,y+offset,z],2.6,.24,24);
    parts.ring(light,[0,y+offset+.16,z],2.49,.07,24);
  }
  for(const side of [-1,1]){
    parts.beam(frame,[side*2.6,y-.9,z],[side*2.85,y+1,z],.41);
    for(const lane of [-1,1]){
      const x=side*Math.min(w/2-1.5,6.6);
      parts.box(shield,[x,h-.9,z+lane*1.5],[1.5,.4,.11]);
      parts.box(frame,[x,h-1.01,z],[1.5,.17,3.3]);
      for(let j=0;j<9;j++) parts.box(frame,[x,h-.89,z-1.35+j*.34],[1.5,.11,.08]);
    }
  }
  parts.finish(kit.group);
  const arcs=kit.groupAt("confinement-arcs",kit.group,[0,y,z]);
  const discharge=new StationBatch();
  for(const side of [-1,1]){
    discharge.beam(light,[side*.87,.52,.52],[side*1.34,.73,.11],.06);
    discharge.beam(light,[side*1.34,.73,.11],[side*1.59,.41,.42],.06);
    discharge.beam(light,[side*1.59,.41,.42],[side*2.45,.87,.15],.06);
  }
  discharge.finish(arcs);
  kit.animations.push(now=>{
    core.scale.setScalar(1+Math.sin(now*7)*.14);
    arcs.visible=now%.31<.17;
    arcs.rotation.y=now*.95;
  });
}

function buildStationRoomVisual(use: string | undefined,w: number,d: number,h: number,isExit: boolean){
  if(use!=="view" && use!=="cargo" && use!=="market" && use!=="work") return null;
  const kit=new StationKit(`station-room-${use}`);
  if(use==="view") observation(kit,w,d,h);
  else if(use==="work") engineering(kit,w,d,h);
  else customs(kit,w,d,h,isExit);
  return {group:kit.group,update:(now: number)=>kit.update(now),dispose:()=>kit.dispose()};
}

export { buildAtmosphericStationVisual, buildOrbitalStationVisual, buildStationRoomVisual };
