import * as THREE from "three/webgpu";
import { materialColor, mrt } from "three/tsl";
import { makeGeometry } from "./shape-geometry.ts";

function buildSpeeder(){
  const group=new THREE.Group();
  const hull=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.71,roughness:.27});
  const nacelle=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.53,roughness:.38});
  const ceramic=new THREE.MeshStandardMaterial({color:0xd9cdb6,metalness:.38,roughness:.33});
  const steel=new THREE.MeshStandardMaterial({color:0x303d50,metalness:.86,roughness:.30});
  const glass=new THREE.MeshPhysicalMaterial({
    color:0x496b8c,transmission:.36,transparent:true,opacity:.75,roughness:.09,metalness:.20,thickness:.26,
  });
  const lamp=(color: number,strength: number)=>new THREE.MeshStandardMaterial({
    color,emissive:color,emissiveIntensity:strength,roughness:.39,
  });
  const chassis=new THREE.Mesh(makeGeometry("speederChassis"),hull);
  chassis.position.y=-.14;
  chassis.scale.set(3.24,.67,4.76);
  group.add(chassis);
  const box=new THREE.BoxGeometry(),sphere=new THREE.SphereGeometry(1,28,12,0,Math.PI*2,0,Math.PI/2);
  function put(shape: THREE.BufferGeometry,material: THREE.Material,x: number,y: number,z: number,w: number,h: number,d: number){
    const part=new THREE.Mesh(shape,material);
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    group.add(part);
    return part;
  }
  put(sphere,ceramic,0,.03,1.28,1.07,.20,1.15);
  put(sphere,steel,0,.09,-.26,1.06,.31,1.49);
  put(sphere,glass,0,.15,-.26,.98,.78,1.34);
  put(box,lamp(0x5ca7ed,1),0,.41,.42,1.21,.062,.28);
  const engine=new THREE.CylinderGeometry(.50,.58,.52,16);
  const band=new THREE.TorusGeometry(.44,.037,8,24);
  band.rotateX(Math.PI/2);
  const exhaustGeometry=new THREE.ConeGeometry(.38,1.55,14,1,true);
  exhaustGeometry.rotateZ(Math.PI);
  const ion=new THREE.MeshBasicNodeMaterial({color:0x3579f7,transparent:true,opacity:.31,depthWrite:false,side:THREE.DoubleSide});
  ion.mrtNode=mrt({emissive:materialColor.mul(5)});
  const beams: THREE.Mesh[]=[],emitters: THREE.Mesh[]=[];
  for(const side of [-1,1]){
    const x=side*1.04;
    const housing=put(makeGeometry("speederNacelle"),nacelle,side*1.35,.20,-.44,side*.95,.36,2.60);
    housing.rotation.y=side*.09;
    put(box,lamp(0xffedcd,3),side*.67,.03,2.21,.55,.09,.13);
    put(box,lamp(0xff2731,3),side*.94,.01,-2.13,.37,.11,.11);
    put(engine,steel,x,-.40,-.66,1,1,1);
    emitters.push(put(band,lamp(0x459cef,4),x,-.69,-.66,1,1,1));
    beams.push(put(exhaustGeometry,ion,x,-1.12,-.66,1,1,1));
  }
  for(const part of group.children){
    if(!(part instanceof THREE.Mesh) || part.material===ion) continue;
    part.renderOrder=1;
    part.material.stencilWrite=true;
    part.material.stencilZPass=THREE.ZeroStencilOp;
  }
  function update(seconds: number,acceleration: number){
    for(const [index,beam] of beams.entries()){
      beam.visible=acceleration>.02;
      beam.scale.setScalar(.23+.81*acceleration);
      beam.scale.y*=1+.15*Math.sin(seconds*40+index);
      beam.position.y=-.69-.58*beam.scale.y;
    }
  }
  return {group,emitters,update};
}

export { buildSpeeder };
