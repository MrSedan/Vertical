import * as THREE from "three/webgpu";
import { shapes } from "../world/geometry.ts";

const hullMesh = new THREE.BoxGeometry(1,1,1);
const shapeCache=new Map<string, THREE.BufferGeometry>();
function makeGeometry(name: string){
  if(!name) return hullMesh;
  const cached=shapeCache.get(name);
  if(cached) return cached;
  const model=shapes[name], points: number[]=[],normals: number[]=[],tints: number[]=[];
  model.faces.forEach((face,i)=>{
    const normal=model.normals[i];
    const paint=model.paint?.[i]??[1,1,1];
    const shade=model.paint?.[i] ? .64+Math.max(0,normal[1])*.34+Math.max(0,normal[2])*.14:1;
    for(let j=1;j<face.length-1;j++){
      for(const index of [face[0],face[j],face[j+1]]){
        points.push(...model.points[index]);
        normals.push(...normal);
        tints.push(...paint.map(v=>Math.max(.14,v)*shade));
      }
    }
  });
  const result=new THREE.BufferGeometry();
  result.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  result.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  result.setAttribute("aTint",new THREE.Float32BufferAttribute(tints,3));
  result.setAttribute("color",result.attributes.aTint);
  shapeCache.set(name,result);
  return result;
}
const solidTint=new Float32Array(hullMesh.attributes.position.count*3).fill(1);
hullMesh.setAttribute("aTint",new THREE.Float32BufferAttribute(solidTint,3));

export { hullMesh, makeGeometry };
