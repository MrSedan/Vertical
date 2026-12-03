import * as THREE from "three/webgpu";
import { SHAFT_GATE } from "../world/world-constants.ts";
import { smokeTexture } from "../game/interior-visuals.ts";
import { MATERIAL_DURASTEEL } from "./materials.ts";

type Placement = [x: number,y: number,z: number,w?: number,h?: number,d?: number,yaw?: number];

function buildShaftVisuals(radius: number,bottom: number,top: number,decks: readonly number[]){
  const group=new THREE.Group(),geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
  const box=new THREE.BoxGeometry(1,1,1),dummy=new THREE.Object3D();
  const metal=new THREE.MeshStandardMaterial({...MATERIAL_DURASTEEL,side:THREE.DoubleSide});
  const supports=new THREE.MeshStandardMaterial({color:0x48525c,metalness:.63,roughness:.48});
  const amber=new THREE.MeshStandardMaterial({color:0x000000,emissive:0xff9b36,emissiveIntensity:2.5,side:THREE.DoubleSide});
  const aqua=new THREE.MeshStandardMaterial({color:0x000000,emissive:0x71e9ff,emissiveIntensity:2.2,side:THREE.DoubleSide});
  const screen=new THREE.MeshBasicMaterial({color:0x0d1a23,side:THREE.DoubleSide});

  function batch(name: string,geometry: THREE.BufferGeometry,material: THREE.Material,placements: Placement[]){
    const mesh=new THREE.InstancedMesh(geometry,material,placements.length);
    mesh.name=name;
    for(const [index,[x,y,z,w=1,h=1,d=1,yaw=0]] of placements.entries()){
      dummy.position.set(x,y,z);
      dummy.scale.set(w,h,d);
      dummy.rotation.y=yaw;
      dummy.updateMatrix();
      mesh.setMatrixAt(index,dummy.matrix);
    }
    mesh.computeBoundingSphere();
    geometries.add(geometry);
    materials.add(material);
    group.add(mesh);
    return mesh;
  }

  batch("Blast ring",blastRingGeometry(radius),metal,decks.map(y=>[0,y,0]));
  const teeth: Placement[]=[],hydraulics: Placement[]=[],gallery: Placement[]=[],lamps: Placement[]=[];
  const transformers: Placement[]=[],warning: Placement[]=[],screens: Placement[]=[],departures: Placement[]=[];
  for(const y of decks){
    for(let i=0;i<32;i++){
      const angle=(i+.5)*Math.PI/16;
      if(Math.abs(Math.sin(angle))<Math.sin(SHAFT_GATE+.045)) continue;
      const x=Math.cos(angle),z=Math.sin(angle);
      const r=radius+.91;
      teeth.push([x*r,y+.79,z*r,1.76,1.28,2.7,-angle]);
      hydraulics.push([x*(r+.62),y+1.45,z*(r+.62),.56,.24,1.92,-angle]);
    }
    for(const side of [-1,1]){
      const x=side*(radius+26),screenX=side*(radius+39);
      gallery.push([x,y+11.7,0,14,1.1,34]);
      screens.push([screenX,y+9.3,0,.52,3.8,22]);
      departures.push([screenX-side*.275,y+9.3,0,1.28,1.28,1,-side*Math.PI/2]);
      for(const wing of [-1,1]){
        gallery.push([x,y+6.0,wing*17,.73,12.0,.62]);
        gallery.push([x+side*2,y+1.12,wing*16.5,.84,2.15,1.18]);
        gallery.push([x-side*2,y+1.12,wing*16.5,.84,2.15,1.18]);
        lamps.push([x,y+1.25,wing*16.5,3.15,.095,.105]);
        lamps.push([x,y+11.06,wing*13,13.2,.15,.13]);
        const tx=side*(radius+49),tz=wing*18.6;
        transformers.push([tx,y+1.69,tz,4.7,3.36,3.05]);
        for(const z of [-1.4,-.92,-.44,.04,.52,.99,1.47]){
          transformers.push([tx-side*2.39,y+1.70,tz+z,.19,2.85,.13]);
        }
        for(let i=0;i<5;i++) warning.push([tx-side*2.54,y+1.32+i*.24,tz+wing*.54,.12,.12,.92]);
      }
    }
  }
  batch("Locking teeth",box,metal,teeth);
  batch("Locking hydraulics",box,amber,hydraulics);
  batch("Sheltered galleries and magnetic turnstiles",box,supports,gallery);
  batch("Turnstile fields and shelter lights",box,aqua,lamps);
  batch("High-voltage transformers",box,metal,transformers);
  batch("Transformer warning stripes",box,amber,warning);
  batch("Departure display housings",box,screen,screens);
  const ready=batch("Lift ready",labelGeometry("LIFT READY"),aqua,departures);
  const moving=batch("Lift in transit",labelGeometry("LIFT IN TRANSIT"),amber,departures);
  moving.visible=false;

  const rails=new THREE.Group();
  rails.name="Guide rails";
  group.add(rails);
  const railGeometry=new THREE.BoxGeometry(.78,top-bottom,1.35);
  const railMaterial=new THREE.MeshStandardMaterial({color:0x597781,metalness:.77,roughness:.30});
  geometries.add(railGeometry);
  materials.add(railMaterial);
  for(let i=0;i<4;i++){
    const angle=(i+.5)*Math.PI/2;
    const rail=new THREE.Mesh(railGeometry,railMaterial);
    rail.position.set(Math.cos(angle)*(radius+1.1),(top+bottom)/2,Math.sin(angle)*(radius+1.1));
    rail.rotation.y=-angle;
    rails.add(rail);
  }
  for(const distance of [500,1000]){
    const y=top-distance;
    if(y<bottom) continue;
    const markers: Placement[]=[],labels: Placement[]=[];
    for(const {position:{x,z}} of rails.children){
      const angle=Math.atan2(-x,-z),scale=(radius+.48)/(radius+1.1);
      markers.push([x*scale,y,z*scale,11.1,4.2,.88,angle]);
      labels.push([x*scale+Math.sin(angle)*.455,y,z*scale+Math.cos(angle)*.455,1.62,1.62,1,angle]);
    }
    const title=`-${distance}M`;
    batch(`${title} housings`,box,screen,markers);
    batch(title,labelGeometry(title),aqua,labels);
  }

  const condensation=new THREE.Group(),vapor=smokeTexture();
  condensation.name="Rising condensation";
  group.add(condensation);
  for(let i=0;i<13;i++){
    const material=new THREE.SpriteMaterial({map:vapor,color:0xafd9e4,opacity:.085,transparent:true,depthWrite:false});
    materials.add(material);
    condensation.add(new THREE.Sprite(material));
  }

  function update(now: number,inTransit: boolean,viewY=top){
    ready.visible=!inTransit;
    moving.visible=inTransit;
    const time=now*.001;
    const span=Math.min(top-bottom,240),start=Math.max(bottom,Math.min(top-span,viewY-span*.60));
    for(const [i,sprite] of (condensation.children as THREE.Sprite[]).entries()){
      const t=(i/condensation.children.length+time*.044)%1;
      const phase=i*2.4+time*.25,r=radius*(.07+.13*t);
      sprite.position.set(Math.cos(phase)*r,start+t*span,Math.sin(phase)*r);
      sprite.scale.set(radius*(.39+.20*t),radius*(.52+.22*t),1);
      sprite.material.opacity=.09*Math.sin(Math.PI*t);
    }
  }
  update(0,false);
  return {group,update,dispose(){
    for(const geometry of geometries) geometry.dispose();
    for(const material of materials) material.dispose();
    for(const object of group.children) if(object instanceof THREE.InstancedMesh) object.dispose();
    vapor.dispose();
  }};
}

function blastRingGeometry(inner: number){
  const outer=inner+6,vertices: number[]=[],indices: number[]=[];
  const point=(angle: number,r: number,y: number)=>{
    const face=Math.round(angle/(Math.PI/4))*Math.PI/4;
    const length=r/Math.cos(angle-face);
    return [length*Math.cos(angle),y,length*Math.sin(angle)];
  };
  function quad(a: number[],b: number[],c: number[],d: number[]){
    const index=vertices.length/3;
    vertices.push(...a,...b,...c,...d);
    indices.push(index,index+1,index+2,index,index+2,index+3);
  }
  for(const start of [0,Math.PI]){
    const angles=[start+SHAFT_GATE,start+Math.PI/8,start+3*Math.PI/8,start+5*Math.PI/8,start+7*Math.PI/8,start+Math.PI-SHAFT_GATE];
    for(let i=0;i<angles.length-1;i++){
      const a=angles[i]!,b=angles[i+1]!;
      const ai=point(a,inner,-3.15),bi=point(b,inner,-3.15),at=point(a,inner,.065),bt=point(b,inner,.065);
      const ao=point(a,outer,-3.15),bo=point(b,outer,-3.15),au=point(a,outer,.065),bu=point(b,outer,.065);
      quad(ai,at,bt,bi);
      quad(at,au,bu,bt);
      quad(bu,au,ao,bo);
      quad(ao,ai,bi,bo);
      if(i===0) quad(ao,au,at,ai);
      if(i===angles.length-2) quad(bi,bt,bu,bo);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const glyphs: Record<string,number[]>={
  " ":[0,0,0,0,0,0,0],"-":[0,0,0,31,0,0,0],
  "0":[14,17,19,21,25,17,14],"1":[4,12,4,4,4,4,14],"5":[31,16,16,30,1,1,30],
  A:[14,17,17,31,17,17,17],D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],
  F:[31,16,16,30,16,16,16],I:[31,4,4,4,4,4,31],L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17],N:[17,25,25,21,19,19,17],R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],Y:[17,17,10,4,4,4,4],
};

function labelGeometry(text: string){
  const position: number[]=[],indices: number[]=[];
  const pitch=.16,x0=(1-text.length*6)/2;
  for(const [index,char] of [...text].entries()) for(const [row,bits] of glyphs[char]!.entries()){
    for(let column=0;column<5;column++){
      if(!(bits&(16>>column))) continue;
      const x=(x0+index*6+column)*pitch,y=(3-row)*pitch,s=pitch*.88,i=position.length/3;
      position.push(x,y,0,x+s,y,0,x+s,y+s,0,x,y+s,0);
      indices.push(i,i+1,i+2,i,i+2,i+3);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export { buildShaftVisuals };
