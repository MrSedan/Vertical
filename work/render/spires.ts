import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from "three/webgpu";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { attribute, cameraPosition, float, modelWorldMatrix, positionGeometry, vec3, vec4 } from "three/tsl";

type Spire=[x:number,y:number,z:number,width:number,height:number,tint:number];

const material=new MeshBasicNodeMaterial({side:DoubleSide,alphaTest:.5});
const center=attribute("aCenter","vec3");
const size=attribute("aSize","vec2");
const relative=cameraPosition.sub(modelWorldMatrix.mul(vec4(center,1)).xyz);
const right=vec3(relative.z,0,relative.x.negate()).normalize();
const offset=positionGeometry.mul(vec3(size,1));
material.positionNode=center.add(right.mul(offset.x)).add(vec3(0,offset.y,0));
const height=positionGeometry.y.add(.5);
const width=height.lessThan(.49).select(.5,height.lessThan(.75).select(.31,
  height.lessThan(.88).select(.15,float(1).sub(height).mul(.76))));
material.opacityNode=positionGeometry.x.abs().lessThan(width).select(1,0);
const tint=attribute("aTint","float");
material.colorNode=vec4(vec3(.175,.202,.24).mul(tint),1);

function horizonSpires(spires: Spire[]){
  const plane=new PlaneGeometry(1,1);
  const geometry=new InstancedBufferGeometry();
  geometry.index=plane.index;
  for(const [name,attribute] of Object.entries(plane.attributes)) geometry.setAttribute(name,attribute);
  geometry.instanceCount=spires.length;
  const centers=new Float32Array(spires.length*3);
  const sizes=new Float32Array(spires.length*2);
  const tints=new Float32Array(spires.length);
  spires.forEach(([x,y,z,w,h,tint],index)=>{
    centers.set([x,y,z],index*3);
    sizes.set([w,h],index*2);
    tints[index]=tint;
  });
  geometry.setAttribute("aCenter",new InstancedBufferAttribute(centers,3));
  geometry.setAttribute("aSize",new InstancedBufferAttribute(sizes,2));
  geometry.setAttribute("aTint",new InstancedBufferAttribute(tints,1));
  const mesh=new Mesh(geometry,material);
  mesh.frustumCulled=false;
  return mesh;
}

export { horizonSpires };
export type { Spire };
