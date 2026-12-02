import * as THREE from "three";
import { makeGeometry } from "../render/render.ts";
import type { Position } from "../world/world-types.ts";

type ResidentPose = "walk" | "rest";
type ResidentPart = Position & { w: number; h: number; d: number; color: number; shape: string };

const residentProfiles=[
  {skin:0xd9c7bc,coat:0x695658,legs:0x534c48,height:.97,width:.89,head:"hood"},
  {skin:0xe2d6c6,coat:0x766857,legs:0x474a49,height:.91,width:.98,head:"visor"},
  {skin:0xac7761,coat:0xa27855,legs:0x4d636a,height:1.04,width:1.16,head:"helmet"},
  {skin:0xc7957a,coat:0x556b82,legs:0x43505b,height:1.08,width:.99,head:"cap"},
  {skin:0x9a6857,coat:0x887482,legs:0x5b474e,height:.96,width:.93,head:"coat"},
  {skin:0xdfb393,coat:0x587679,legs:0x6a6d64,height:1.02,width:1.03,head:"pack"}
];

function residentParts(kind: number,phase: number,pose: ResidentPose){
  const look=residentProfiles[kind],{skin,coat,legs,height,width,head}=look;
  const parts: ResidentPart[]=[];
  const block=(x: number,y: number,z: number,w: number,h: number,d: number,color: number,shape="")=>
    parts.push({x:x*width,y:y*height,z,w:w*width,h:h*height,d,color,shape});
  if(pose==="rest"){
    block(0,.27,.15,.47,.35,.60,coat,"flare");
    block(-.02,.27,-.29,.43,.28,.32,coat,"oct");
    block(-.02,.33,-.43,.30,.27,.27,skin,"oct");
    for(const s of [-1,1]){
      block(s*.131,.22,.59,.22,.28,.63,legs,"oct");
      block(s*.103,.15,.99,.24,.21,.23,0x413b3b);
      block(s*.32,.23,.09,.19,.23,.69,coat,"oct");
    }
    block(0,.19,-.45,.67,.15,.45,0x746e62);
    return parts;
  }
  const gait=Math.sin(phase*Math.PI/4)*.26;
  const rise=Math.abs(gait)*.12;
  const cloak=head==="coat"||head==="hood";
  block(0,1.22+rise,0,.49,cloak?.65:.51,.33,coat,cloak?"flare":"oct");
  block(0,.92+rise,0,.40,cloak?.30:.23,.31,cloak?coat:legs,"oct");
  block(0,1.69+rise,.019,.286,.36,.32,skin,"oct");
  for(const s of [-1,1]){
    const stride=s*gait,step=Math.max(0,stride)*.21;
    block(s*.123,.48+step,stride*.76,.203,.79,.208,legs,"oct");
    block(s*.122,.11+step,stride+.058,.219,.189,.34,0x3e4348);
    block(s*.322,1.16+rise,-stride*.72,.16,.60,.19,coat,"oct");
    block(s*.322,.84+rise,-stride*.86,.139,.17,.16,skin,"oct");
  }
  if(head==="hood" || head==="visor"){
    block(.104,1.06+rise,.170,.158,.15,.014,head==="hood"?0x8c7770:0x5c4c48);
    block(-.12,.51,.106,.129,.15,.014,head==="hood"?0x80766b:0x625e54);
  }
  if(head==="hood"){
    block(0,1.76+rise,-.064,.375,.378,.348,coat,"oct");
    block(0,1.67+rise,.127,.234,.212,.12,skin,"oct");
  }else if(head==="helmet"){
    block(0,1.87+rise,0,.38,.20,.36,0xb4a273,"flare");
    block(0,1.80+rise,.08,.42,.071,.38,0xc0ad7b);
  }else if(head==="visor"){
    block(0,1.714+rise,.203,.283,.09,.087,0x423e46);
    block(.37,.45,.17,.043,.9,.047,0xc5c1a8);
    block(.37,.10,.17,.053,.085,.057,0x874c46);
  }else if(head==="cap"){
    block(0,1.87+rise,.012,.33,.13,.34,0x384e67,"oct");
    block(0,1.80+rise,.182,.34,.044,.208,0x384e67);
  }else if(head==="pack"){
    block(0,1.23+rise,-.23,.42,.50,.23,0x476166,"oct");
    block(0,1.19+rise,-.352,.3,.22,.045,0x91a491);
  }
  return parts;
}

function residentGeometry(parts: ResidentPart[]){
  const positions=[],colors=[];
  const color=new THREE.Color();
  for(const part of parts){
    const geometry=makeGeometry(part.shape),attribute=geometry.attributes.position;
    const index=geometry.index,count=index?.count??attribute.count;
    color.setHex(part.color);
    for(let i=0;i<count;i++){
      const n=index?index.getX(i):i;
      positions.push(part.x+attribute.getX(n)*part.w,part.y+attribute.getY(n)*part.h,part.z+attribute.getZ(n)*part.d);
      colors.push(color.r,color.g,color.b);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

export { residentProfiles, residentParts, residentGeometry };
export type { ResidentPose };
