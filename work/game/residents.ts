import * as THREE from "three/webgpu";
import { shapes } from "../world/geometry.ts";
import type { Position } from "../world/world-types.ts";

type ResidentPose = "walk" | "rest" | "work";
type ResidentPart = Position & { w: number; h: number; d: number; color: number; shape: string; pitch: number };

const residentProfiles=[
  {skin:0xd9c7bc,coat:0x695658,legs:0x534c48,height:1.02,width:.89,head:"hood"},
  {skin:0xe2d6c6,coat:0x766857,legs:0x474a49,height:1.03,width:.98,head:"visor"},
  {skin:0xac7761,coat:0xa27855,legs:0x4d636a,height:1.04,width:1.16,head:"helmet"},
  {skin:0xc7957a,coat:0x556b82,legs:0x43505b,height:1.08,width:.99,head:"cap"},
  {skin:0x9a6857,coat:0x887482,legs:0x5b474e,height:1.05,width:.93,head:"coat"},
  {skin:0xdfb393,coat:0x587679,legs:0x6a6d64,height:1.06,width:1.03,head:"pack"}
];

function residentWalkSurface(x: number,z: number,routeHeight: number,kind: number,
    surface: (x: number,z: number,maxY: number)=>number,
    collision: (x: number,z: number,bottom: number,top: number,radius: number)=>boolean){
  const y=surface(x,z,routeHeight+.35);
  if(y<routeHeight-.34 || collision(x,z,y+.38,y+.045+1.8*residentProfiles[kind].height,.21)) return null;
  return y;
}

const residentSprite = {
  width: 68, height: 96, pixelsPerUnit: 46, ground: 92, directions: 8, phases: 8, columns: 3, rows: 2,
};

function residentSpriteCell(kind: number, phase: number, direction: number){
  const { columns, phases, directions }=residentSprite;
  return { column:(kind%columns)*directions+direction, row:Math.floor(kind/columns)*phases+phase };
}

function residentParts(kind: number,phase: number,pose: ResidentPose){
  const {skin,coat,legs,height,width,head}=residentProfiles[kind];
  const working=pose==="work";
  const limbShape=working?"workLimb":"residentLimb";
  const parts: ResidentPart[]=[];
  const block=(x: number,y: number,z: number,w: number,h: number,d: number,color: number,shape="oct",pitch=0)=>
    parts.push({x,y,z,w,h,d,color,shape,pitch});
  const limb=(x: number,y: number,z: number,endY: number,endZ: number,w: number,d: number,color: number)=>{
    const dy=y-endY,dz=z-endZ;
    block(x,(y+endY)/2,(z+endZ)/2,w,Math.hypot(dy,dz)+.065,d,color,limbShape,Math.atan2(dz,dy));
  };

  const angle=phase*Math.PI/4;
  const hip=.927-(pose==="walk"?.018*Math.cos(angle*2):0);
  const shoulders=hip+.466;
  const faceY=hip+.696;
  const hair=head==="coat"?0x41302e:head==="pack"?0x523d32:0x493733;
  block(0,hip-.022,-.005,.308,.21,.23,legs,limbShape);
  block(0,hip+.238,-.008,.384,.523,.228,coat,working?"workTorso":"residentTorso");
  block(0,hip+.526,-.003,.094,.125,.103,skin,limbShape);
  if(working){
    block(0,hip+.303,.102,.286,.176,.052,0x354548,"workLimb");
    const accent=kind%2===0?0xd4a365:0x79b7b6;
    for(const s of [-1,1]) block(s*.081,hip+.371,.118,.059,.039,.028,accent,"workLimb");
  }
  block(0,faceY,0,.172,.229,.191,skin,"residentHead");
  block(0,faceY-.009,.095,.037,.048,.045,skin,"residentHead");
  const eyes=head==="visor"?0x4d4647:hair;
  for(const s of [-1,1]){
    block(s*.081,faceY-.015,-.005,.029,.056,.045,skin,"residentHead");
    block(s*.036,faceY+.024,.081,.038,.007,.013,eyes);
  }
  block(0,faceY-.054,.087,.039,.008,.010,0x86594f);
  block(0,faceY+.080,-.021,.174,.098,.181,hair,"residentHead");
  if(head==="hood"){
    block(0,faceY+.026,-.058,.214,.253,.151,coat,"residentHead");
  }else if(head==="helmet" && working){
    block(0,faceY+.091,.012,.215,.133,.252,0xb4a273,"workHelmet");
  }else if(head==="helmet" || head==="cap"){
    const hat=head==="helmet"?0xb4a273:0x384e67;
    block(0,faceY+.097,-.011,.185,.092,.203,hat,"residentHead");
    block(0,faceY+.07,.093,.162,.024,.138,hat);
  }else if(head==="visor"){
    block(0,faceY+.027,.087,.139,.032,.030,0x514b48);
  }else if(head==="pack" && pose==="walk"){
    block(0,hip+.246,-.15,.282,.346,.143,0x476166,"residentTorso");
  }

  for(const s of [-1,1]){
    const step=(phase+(s===1?4:0))%8;
    const cycle=step*Math.PI/4;
    const stride=pose==="walk"? .30*(step<4?1-step/2:Math.cos(cycle)):0;
    const lift=pose==="walk"? .118*Math.max(0,-Math.sin(cycle)):0;
    const ankle=.097+lift;
    const legX=s*.083;
    const thigh=.438,calf=.429;
    const distance=Math.hypot(hip-ankle,stride);
    const along=(thigh*thigh-calf*calf+distance*distance)/(2*distance);
    const bend=Math.sqrt(Math.max(0,thigh*thigh-along*along));
    const kneeY=hip+((ankle-hip)*along+stride*bend)/distance;
    const kneeZ=(stride*along+(hip-ankle)*bend)/distance;
    limb(legX,hip,0,kneeY,kneeZ,.164,.175,legs);
    limb(legX,kneeY,kneeZ,ankle,stride,.131,.143,legs);
    block(legX,.052+lift,stride+.058,.13,.104,.254,0x383b3e,working?"workBoot":"residentBoot");

    const armX=s*.202;
    const arm=working?.64+.25*Math.sin(angle+s*.8):-stride*1.52;
    const elbowY=shoulders-.273*Math.cos(arm),elbowZ=.273*Math.sin(arm);
    const wrist=working?1.45+.40*Math.sin(angle*2+s):arm+.23;
    const wristY=elbowY-.245*Math.cos(wrist),wristZ=elbowZ+.245*Math.sin(wrist);
    limb(armX,shoulders,0,elbowY,elbowZ,.131,.147,coat);
    limb(armX,elbowY,elbowZ,wristY,wristZ,.098,.108,coat);
    block(armX,wristY-.033,wristZ+.01,.075,.126,.082,working?0x3c4748:skin,working?"workLimb":"residentHead",-wrist);
  }

  for(const part of parts){
    part.x*=width;
    part.w*=width;
    part.y*=height;
    part.z*=height;
    part.h*=height;
    part.d*=height;
    if(pose==="rest"){
      const y=part.y;
      part.y=.132*height+part.z;
      part.z=.80-y;
      part.pitch-=Math.PI/2;
    }
  }
  if(pose==="rest") block(0,.021,-.11,.65,.042,1.98,0x746e62);
  return parts;
}

function residentGeometry(parts: ResidentPart[]){
  const positions=[],colors=[];
  const color=new THREE.Color();
  for(const part of parts){
    const { points, faces }=shapes[part.shape];
    const cos=Math.cos(part.pitch),sin=Math.sin(part.pitch);
    color.setHex(part.color);
    for(const face of faces){
      for(let j=1;j<face.length-1;j++){
        for(const i of [face[0],face[j],face[j+1]]){
          const [x,y,z]=points[i],up=y*part.h,forward=z*part.d;
          positions.push(part.x+x*part.w,part.y+up*cos-forward*sin,part.z+up*sin+forward*cos);
          colors.push(color.r,color.g,color.b);
        }
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

export { residentProfiles, residentParts, residentGeometry, residentSprite, residentSpriteCell, residentWalkSurface };
export type { ResidentPose };
