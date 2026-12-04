import * as THREE from "three/webgpu";
import { interiorWorkerPhase,type RoomWorker } from "./interior-layout.ts";
import { residentGeometry,residentParts } from "./residents.ts";

const paint=new THREE.MeshLambertMaterial({vertexColors:true});
const posesByKind=new Map<number,THREE.BufferGeometry[]>();

export function createInteriorWorker(worker: RoomWorker){
  let geometry=posesByKind.get(worker.kind);
  if(!geometry){
    geometry=Array.from({length:8},(_,phase)=>residentGeometry(residentParts(worker.kind,phase,"work")));
    posesByKind.set(worker.kind,geometry);
  }
  const group=new THREE.Group();
  group.position.set(worker.x,worker.y,worker.z);
  group.rotation.y=worker.yaw;
  // Three.js caches geometry on the render object, so each pose keeps its own mesh.
  const meshes=geometry.map((pose,index)=>{
    const mesh=new THREE.Mesh(pose,paint);
    mesh.visible=index===0;
    group.add(mesh);
    return mesh;
  });
  let phase=0;
  return {group,update(now: number){
    const next=interiorWorkerPhase(worker,now);
    if(next===phase) return;
    meshes[phase].visible=false;
    meshes[next].visible=true;
    phase=next;
  }};
}
