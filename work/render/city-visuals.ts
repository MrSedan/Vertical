import atlasUrl from "../assets/CITY_DURASTEEL_4K.webp" with {type:"file"};
import detailUrl from "../assets/CITY_DURASTEEL_2K.webp" with {type:"file"};
import packedUrl from "../assets/CITY_DURASTEEL_PACKED.webp" with {type:"file"};
import emissiveUrl from "../assets/CITY_DURASTEEL_EMISSIVE.webp" with {type:"file"};
import * as THREE from "three/webgpu";
import { positionViewDirection, texture, uv } from "three/tsl";
import { TOP } from "../world/world-constants.ts";
import { BOX_POINTS, shapes as boxShapes } from "../world/geometry.ts";
import { MAT, levelAt, type Sector } from "../world/world.ts";
import type { Position, WorldBox } from "../world/world-types.ts";
import { lodForBounds, type AssetLod } from "./lod.ts";
import { makeGeometry } from "./shape-geometry.ts";
import { MATERIAL_DURACRETE, MATERIAL_DURASTEEL, MATERIAL_TRANSPARISTEEL } from "./materials.ts";

function stratumAt(y: number){
  const band=levelAt(y);
  return band===TOP?"surface":band>=2?"industrial":"underworld";
}

function towerTierHeights(height: number){
  return Array.from({length:Math.ceil(height/200)},(_,tier)=>Math.min(200,height-tier*200));
}

function towerRoof(body: WorldBox,boxes: readonly WorldBox[]){
  const top=(part: WorldBox)=>part.y+part.h/2;
  let roof=body;
  if(body.owner){
    const tiers=boxes.filter(part=>part.owner===body.owner && top(part)>top(body) &&
      Math.abs(Math.sin(part.roll))<1e-6 && (part.material===MAT.tower || part.material===MAT.glasswall ||
        part.material===MAT.steel && (part.shape==="spireCrown" || part.shape==="vault")))
      .sort((a,b)=>top(a)-top(b));
    const c=Math.cos(body.angle),s=Math.sin(body.angle);
    for(const tier of tiers){
      const dx=tier.x-body.x,dz=tier.z-body.z,overlap=top(roof)-(tier.y-tier.h/2);
      if(Math.abs(dx*c-dz*s)>body.w/2 || Math.abs(dx*s+dz*c)>body.d/2 ||
        overlap<-.75 || overlap>Math.max(2,tier.h*.32) ||
        Math.abs(tier.x-roof.x)>=(tier.w+roof.w)/2 || Math.abs(tier.z-roof.z)>=(tier.d+roof.d)/2) continue;
      roof=tier;
    }
  }
  const up=Math.cos(roof.roll)<0?-1:1;
  const points=(boxShapes[roof.shape]?.points??BOX_POINTS).filter(([,y])=>Math.abs(y-up*.5)<1e-6);
  const x=points.map(point=>point[0]*roof.w*up),z=points.map(point=>point[2]*roof.d);
  let left=Math.min(...x),right=Math.max(...x);
  const back=Math.min(...z),front=Math.max(...z),c=Math.cos(roof.angle),s=Math.sin(roof.angle);
  const y=top(roof);
  const door=roof.owner?boxes.find(part=>part.owner===roof.owner && part.shape==="bulkheadDoor" &&
    Math.abs(part.y-part.h/2-y)<.25):undefined;
  if(door){
    const across=(door.x-roof.x)*c-(door.z-roof.z)*s,inward=-Math.sin(door.angle-roof.angle);
    if(inward>.5) left=Math.min(right,Math.max(left,across+1.6));
    if(inward<-.5) right=Math.max(left,Math.min(right,across-1.6));
  }
  const u=(left+right)/2,v=(back+front)/2;
  return {x:roof.x+u*c+v*s,y,z:roof.z-u*s+v*c,w:right-left,d:front-back,angle:roof.angle};
}

function isEnclosedBridge(box: WorldBox){
  return box.bridgeFloor==="support" && box.shape==="bridgeKeel" && Math.max(box.w,box.d)>43 && Math.min(box.w,box.d)>7;
}

function hasTowerCladding(box: Pick<WorldBox,"shape"|"owner">){
  return box.shape==="" && Boolean(box.owner);
}

const tones={
  surface:{frame:0x9ca7b4,brace:0x767e8a,light:0x00f0ff},
  industrial:{frame:0x555962,brace:0x4a4f59,light:0xffb000},
  underworld:{frame:0x685044,brace:0x40342e,light:0xff9520},
};
type Finish=typeof tones.surface;
type VisualAsset={position:Position;bounds:THREE.Box3;group:THREE.Group;exhaust?:THREE.Object3D;tick:(now:number)=>void;dispose:()=>void};

const cube=new THREE.BoxGeometry(),octagon=new THREE.CylinderGeometry(.5,.5,1,8,1,false,Math.PI/8);
const dishGeometry=new THREE.SphereGeometry(1,12,6,0,Math.PI*2,0,Math.PI*.34);
const pipeGeometry=new THREE.CylinderGeometry(.5,.5,1,7);
const spireGeometry=new THREE.ConeGeometry(.5,1,8);
const rotorGeometry=new THREE.BoxGeometry(.8,.09,.16);
const labelGeometry=new THREE.PlaneGeometry(1,1);
const vaporGeometry=new THREE.SphereGeometry(1,6,4);
const dummy=new THREE.Object3D();
const vector=new THREE.Vector3(),axis=new THREE.Vector3(0,1,0);
const loader=new THREE.TextureLoader();
let finishes: ReturnType<typeof textureFinishes>|undefined;
function load(url: string,srgb=true){
  const image=loader.load(url);
  image.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;
  image.wrapS=image.wrapT=THREE.RepeatWrapping;
  image.repeat.set(3,3);
  return image;
}
function textureFinishes(){
  const atlas=load(atlasUrl),normal=load(detailUrl,false),packed=load(packedUrl),emission=load(emissiveUrl);
  const close=new THREE.MeshStandardNodeMaterial({...MATERIAL_DURASTEEL,normalMap:normal});
  const baseUV=uv().mul(3);
  const height=texture(normal,baseUV).b.oneMinus();
  close.colorNode=texture(atlas,baseUV.add(positionViewDirection.xy.mul(height).mul(.055))).rgb.mul(.43);
  const medium=new THREE.MeshStandardNodeMaterial(MATERIAL_DURASTEEL);
  medium.colorNode=texture(packed,baseUV).rgb.mul(.49);
  medium.roughnessNode=texture(packed,baseUV).a;
  const far=new THREE.MeshStandardMaterial({...MATERIAL_DURASTEEL,emissive:0x7185a6,emissiveMap:emission,emissiveIntensity:.42});
  return [close,medium,far] as const;
}

function asset(position: Position,width: number,height: number,depth: number,yaw=0){
  const group=new THREE.Group(),visible=new THREE.Group();
  visible.rotation.y=yaw;
  group.add(visible);
  const bounds=new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(position.x,position.y,position.z),
    new THREE.Vector3(Math.abs(Math.cos(yaw))*width+Math.abs(Math.sin(yaw))*depth,height,
      Math.abs(Math.sin(yaw))*width+Math.abs(Math.cos(yaw))*depth));
  const materials: THREE.Material[]=[];
  const shapes: [THREE.Group,THREE.Group,THREE.Group]=[new THREE.Group(),new THREE.Group(),new THREE.Group()];
  visible.add(...shapes);
  const batch=new Map<THREE.Group,Map<THREE.Material,THREE.Matrix4[]>>();
  function paint(color: number,metalness=.6,roughness=.39){
    const material=new THREE.MeshStandardMaterial({color,metalness,roughness});
    materials.push(material);
    return material;
  }
  function lamp(color: number,intensity=3.1){
    const light=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:intensity,roughness:.65});
    materials.push(light);
    return light;
  }
  function put(parent: THREE.Group,geometry: THREE.BufferGeometry,material: THREE.Material,
      x: number,y: number,z: number,w: number,h: number,d: number,rotation=0){
    const part=new THREE.Mesh(geometry,material);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.z=rotation;
    parent.add(part);
    return part;
  }
  function block(parent: THREE.Group,material: THREE.Material,x: number,y: number,z: number,w: number,h: number,d: number,
      yaw=0,roll=0){
    let meshes=batch.get(parent);
    if(!meshes) batch.set(parent,meshes=new Map());
    let matrices=meshes.get(material);
    if(!matrices) meshes.set(material,matrices=[]);
    dummy.position.set(x,y,z);
    dummy.scale.set(w,h,d);
    dummy.rotation.set(0,yaw,roll,"YXZ");
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }
  function beam(parent: THREE.Group,material: THREE.Material,x: number,y: number,z: number,u: number,v: number,w: number,r: number){
    vector.set(u-x,v-y,w-z);
    const length=vector.length();
    const piece=put(parent,pipeGeometry,material,(x+u)/2,(y+v)/2,(z+w)/2,r,length,r);
    piece.quaternion.setFromUnitVectors(axis,vector.multiplyScalar(1/length));
  }
  function finish(tick: (now: number)=>void){
    const batches: THREE.InstancedMesh[]=[];
    for(const [parent,meshes] of batch) for(const [material,matrices] of meshes){
      const mesh=new THREE.InstancedMesh(cube,material,matrices.length);
      matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));
      mesh.computeBoundingSphere();
      parent.add(mesh);
      batches.push(mesh);
    }
    const result: VisualAsset={position,bounds,group,tick,dispose(){
      group.removeFromParent();
      batches.forEach(mesh=>mesh.dispose());
      materials.forEach(material=>material.dispose());
    }};
    group.userData.lods=shapes;
    return result;
  }
  return {shapes,paint,lamp,put,block,beam,finish};
}

const marks=new Map<string,THREE.CanvasTexture>();
function marking(text: string){
  const cached=marks.get(text);
  if(cached) return cached;
  const canvas=document.createElement("canvas");
  canvas.width=256;canvas.height=64;
  const context=canvas.getContext("2d")!;
  context.fillStyle="#151e29";
  context.fillRect(0,0,256,64);
  context.strokeStyle="#715d38";
  context.strokeRect(2,2,252,60);
  context.font="bold 32px monospace";
  context.fillStyle="#efcb7e";
  context.textAlign="center";
  context.textBaseline="middle";
  context.fillText(text,128,34);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  marks.set(text,map);
  return map;
}

function tower(position: Position,box: WorldBox,roof: ReturnType<typeof towerRoof>,tone: Finish){
  const {w,h,d}=box;
  const {shapes,put,block,beam,lamp,paint,finish}=asset(position,w,h,d,box.angle);
  const [detail,medium]=shapes;
  const rim=paint(tone.frame),red=lamp(0xff0a20,5.4);
  const field=hasTowerCladding(box)
    ?new THREE.MeshPhysicalMaterial({...MATERIAL_TRANSPARISTEEL,transparent:true,opacity:.76,depthWrite:false,thickness:.1})
    :null;
  if(field){
    field.userData.cityFinish=true;
    const cladding=finishes??=textureFinishes(),brace=paint(tone.brace,.05,.86);
    const tiers=towerTierHeights(h);
    let bottom=-h*.5;
    for(const [index,height] of tiers.entries()){
      const step=1-.11*index,bandW=w*.72*step,bandD=d*.80*step,top=bottom+height;
      for(const [lod,parent] of shapes.entries()){
        block(parent,cladding[lod],0,top-.9,0,bandW,1.8,bandD);
        if(lod===2) continue;
        for(const side of [-1,1]){
          const face=side*d*.44;
          block(parent,rim,side*bandW*.44,(bottom+top)/2,face,Math.max(1.9,w*.058),height,2.1);
          block(parent,cladding[lod],0,(bottom+top)/2,face-side*2,bandW*.67,height*.96,.48);
          if(lod===0) put(parent,cube,field,0,(bottom+top)/2,face-side*1.95,bandW*.55,height*.93,.24);
        }
      }
      bottom=top;
    }
    for(const side of [-1,1]){
      beam(detail,brace,side*w*.40,-h*.5,d*.41,side*w*.26,-h*.26,d*.34,Math.max(2.5,w*.055));
      beam(medium,brace,side*w*.40,-h*.5,d*.41,side*w*.26,-h*.26,d*.34,Math.max(2.5,w*.055));
    }
  }
  const dx=roof.x-box.x,dz=roof.z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
  const scale=Math.min(1,roof.w/34,roof.d/14);
  const roofGroups=shapes.map(parent=>{
    const group=new THREE.Group();
    group.position.set(dx*c-dz*s,roof.y-box.y,dx*s+dz*c);
    group.rotation.y=roof.angle-box.angle;
    group.scale.setScalar(scale);
    parent.add(group);
    put(group,spireGeometry,rim,0,14,0,7,28,7);
    put(group,pipeGeometry,rim,-5,10,-5,.6,20,.6);
    put(group,cube,red,0,22,0,1.9,1.4,1.9);
    return group;
  });
  const roofDetail=roofGroups[0];
  const intake=paint(tone.frame);
  intake.vertexColors=true;
  put(roofDetail,makeGeometry("towerIntake"),intake,10,4,0,7.2,8,7.2);
  put(roofDetail,octagon,rim,-10,3,0,7.2,6,7.2);
  const radar=put(roofDetail,dishGeometry,rim,-10,9,0,4.7,3.8,4.7);
  const turbine=put(roofDetail,rotorGeometry,rim,10,8.1,0,6.3,1,6.3);
  const blades=put(roofDetail,rotorGeometry,rim,10,8.1,0,6.3,1,6.3);
  if(field){
    const sign=paint(0xfff0cc,.34,.62);
    sign.map=marking(stratumAt(position.y)==="surface"?"LVL-5127":"SEC-943");
    sign.emissive.setHex(0x9e7854);
    sign.emissiveMap=sign.map;
    put(detail,labelGeometry,sign,0,-h*.29,d*.46,Math.min(w*.42,13),3.7,1);
  }
  const vaporMaterial=stratumAt(position.y)==="industrial"
    ?new THREE.MeshBasicMaterial({color:0xb8c9d5,transparent:true,opacity:.04,depthWrite:false}):null;
  const vapor=vaporMaterial?new THREE.InstancedMesh(vaporGeometry,vaporMaterial,8):null;
  if(vapor){
    vapor.name="Industrial exhaust";
    vapor.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    vapor.boundingSphere=new THREE.Sphere(new THREE.Vector3(10,14,0),12);
    roofDetail.add(vapor);
  }
  const kit=finish(now=>{
    red.emissiveIntensity=now%1<.14?5.4:.38;
    radar.rotation.set(.65,now*.51,0);
    turbine.rotation.y=now*12;
    blades.rotation.y=now*12+Math.PI/2;
    if(vapor && detail.visible){
      dummy.rotation.set(0,0,0);
      for(let index=0;index<vapor.count;index++){
        const age=(now*.32+index/vapor.count)%1,angle=2.4*index+now*.36;
        dummy.position.set(10+Math.cos(angle)*age*2.7,8+age*12,Math.sin(angle)*age*2.7);
        dummy.scale.set(.4+age*2,.7+age*2.5,.4+age*2);
        dummy.updateMatrix();
        vapor.setMatrixAt(index,dummy.matrix);
      }
      vapor.instanceMatrix.needsUpdate=true;
    }
  });
  kit.bounds.union(new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(position.x+dx,roof.y+14*scale,position.z+dz),new THREE.Vector3(34,28,34).multiplyScalar(scale)));
  if(vapor){
    const emitter=new THREE.Object3D();
    emitter.name="Industrial heat source";
    emitter.position.set(10,13,0);
    roofDetail.add(emitter);
    kit.exhaust=emitter;
  }
  const dispose=kit.dispose;
  kit.dispose=()=>{dispose();field?.dispose();vapor?.dispose();vaporMaterial?.dispose();};
  return kit;
}

function dock(position: Position,w: number,d: number,yaw: number,tone: Finish){
  const {shapes,paint,lamp,put,block,beam,finish}=asset(position,w,4,d,yaw);
  const [detail,medium,far]=shapes;
  const floor=paint(0x303743,.05,.86),steel=paint(tone.frame),amber=lamp(0xffb000),dark=paint(0x0d0e12);
  for(const parent of shapes) put(parent,octagon,floor,0,.025,0,w,.05,d);
  for(const parent of [detail,medium]){
    for(const side of [-1,1]){
      block(parent,steel,side*(w*.43),.10,0,.22,.20,d*.55);
      block(parent,steel,0,.10,side*d*.43,w*.55,.20,.22);
      for(let z=-d*.24;z<d*.26;z+=2.75){
        block(parent,dark,side*w*.385,.063,z,.86,.021,1.16,-side*.54);
        block(parent,amber,side*w*.385,.071,z+1,.78,.024,.52,-side*.54);
      }
    }
  }
  const landing=[0,1,2].map(()=>lamp(tone.light));
  for(const [index,light] of landing.entries()) for(const side of [-1,1]){
    block(detail,light,side*w*(.31-index*.065),.06,0,.33,.06,d*.45);
  }
  for(const side of [-1,1]){
    block(detail,steel,side*w*.455,.77,-d*.22,1.05,1.5,2.1,0,side*.31);
    block(detail,steel,side*w*.456,.75,-d*.25,1.4,.48,1);
    beam(detail,steel,side*w*.47,.35,d*.19,side*w*.45,3.8,d*.22,.40);
    beam(detail,dark,side*w*.45,3.8,d*.22,side*w*.42,2.5,d*.25,.22);
  }
  far.visible=false;
  return finish(now=>landing.forEach((light,index)=>{light.emissiveIntensity=1.6+2*Math.max(0,Math.cos(now*4-index*1.15));}));
}

function bridge(position: Position,box: WorldBox,tone: Finish){
  const alongX=box.w>box.d;
  const length=Math.max(box.w,box.d),width=Math.min(box.w,box.d);
  const yaw=box.angle+(alongX?0:Math.PI/2);
  const {shapes,paint,lamp,block,beam,finish}=asset(position,length,box.h+9,width,yaw);
  const [detail,medium]=shapes;
  const steel=paint(tone.frame),conduit=paint(tone.brace),rail=lamp(0xb7e6ff);
  const glass=new THREE.MeshStandardMaterial({color:0x00f0ff,transparent:true,opacity:.17,depthWrite:false,roughness:.12});
  for(const parent of [detail,medium]){
    for(const end of [-1,1]) for(let joint=0;joint<3;joint++){
      block(parent,steel,end*(length*.49-joint*.59),-.08,0,.31,.30,width*.96);
    }
    block(parent,glass,0,6.23,0,length*.90,.12,width*.87);
    for(let x=-length*.4;x<=length*.4;x+=Math.max(5,length/10)){
      beam(parent,steel,x,6.2,-width*.50,x,6.2,width*.50,.32);
    }
    for(const side of [-1,1]){
      const edge=side*width*.483;
      block(parent,rail,0,6.2,edge,length*.91,.15,.22);
      block(parent,conduit,0,-box.h*.65,edge,length,.46,.53);
      block(parent,glass,0,3.82,edge,length*.91,5.1,.10);
      for(let x=-length*.4;x<=length*.4;x+=Math.max(5,length/10)){
        block(parent,steel,x,3.12,edge,.24,6.24,.32,0,-side*.11);
      }
      if(parent===detail) for(let part=0;part<7;part++){
        const left=-length*.44+part*length*.125;
        beam(parent,steel,left,-.60,edge,left+length*.0625,-box.h-2.7,edge,.27);
        beam(parent,steel,left+length*.0625,-box.h-2.7,edge,left+length*.125,-.60,edge,.27);
      }
    }
  }
  const kit=finish(()=>{});
  const dispose=kit.dispose;
  kit.dispose=()=>{dispose();glass.dispose();};
  return kit;
}

const active=new Map<string,{sector:Sector;assets:VisualAsset[]}>();
const exhaustPosition=new THREE.Vector3();
function updateCityVisuals(scene: THREE.Scene,sectors: Iterable<[string,Sector]>,view: Position,
    origin: Position,elapsed: number,visible: boolean){
  const keep=new Set<string>();
  const exhausts: {source:THREE.Object3D;distance:number}[]=[];
  const band=levelAt(view.y);
  if(visible) for(const [key,sector] of sectors){
    if(Math.hypot(view.x-sector.ox,view.z-sector.oz)>960) continue;
    const bucket=Math.floor(view.y/320),floor=bucket*320,ceiling=floor+320;
    const id=key+"/"+band+"/"+bucket;
    const nearHeight=(y: number,range: number)=>y>=floor-range && y<=ceiling+range;
    let entry=active.get(id);
    if(entry?.sector!==sector){
      entry?.assets.forEach(asset=>asset.dispose());
      const assets:VisualAsset[]=[];
      const tone=tones[stratumAt(view.y)];
      const local=(box: WorldBox,y=box.y)=>({x:sector.ox+box.x,y,z:sector.oz+box.z});
      const boxes=sector.bands[band];
      for(const side of [-1,1]){
        const body=boxes.reduce<WorldBox|undefined>((best,box)=>{
          if(box.material!==MAT.tower || box.h<120 || box.w<15 || Math.sign(box.x)!==side
            || !nearHeight(box.y,480)) return best;
          return !best || box.h>best.h?box:best;
        },undefined);
        if(body) assets.push(tower(local(body),body,towerRoof(body,boxes),tone));
      }
      for(const landing of sector.themeDocks){
        if(landing.canyon!==undefined && nearHeight(landing.y,155)) assets.push(dock(landing,landing.w,landing.d,landing.yaw??0,tone));
      }
      for(const span of boxes) if(isEnclosedBridge(span) && nearHeight(span.y,110)){
        assets.push(bridge(local(span,span.y+span.h/2),span,tone));
      }
      for(const asset of assets) scene.add(asset.group);
      active.set(id,entry={sector,assets});
    }
    keep.add(id);
    for(const asset of entry.assets){
      const lod: AssetLod=lodForBounds(view,asset.bounds);
      const group=asset.group;
      group.position.set(asset.position.x-origin.x,asset.position.y-origin.y,asset.position.z-origin.z);
      group.userData.lods.forEach((nodes: THREE.Group,index: number)=>{nodes.visible=lod===index;});
      if(lod<2) asset.tick(elapsed);
      if(lod===0 && asset.exhaust){
        const point=asset.exhaust.getWorldPosition(exhaustPosition);
        const distance=Math.hypot(point.x+origin.x-view.x,point.y+origin.y-view.y,point.z+origin.z-view.z);
        if(distance<250) exhausts.push({source:asset.exhaust,distance});
      }
    }
  }
  for(const [id,entry] of active) if(!keep.has(id)){
    entry.assets.forEach(asset=>asset.dispose());
    active.delete(id);
  }
  return exhausts.sort((a,b)=>a.distance-b.distance).slice(0,2).map(exhaust=>exhaust.source);
}

export { hasTowerCladding, isEnclosedBridge, stratumAt, towerRoof, towerTierHeights, updateCityVisuals };
