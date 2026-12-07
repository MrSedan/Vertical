import { expect,test } from "bun:test";
import { BoxGeometry,FrontSide,InstancedMesh,Matrix4,Mesh,NotEqualStencilFunc,Vector3,ZeroStencilOp } from "three/webgpu";
import { createMatrixComposer } from "./instance-matrices.ts";
import { createSkylaneRoutes,createSkylanes,sampleSkylane } from "./skylanes.ts";
import { buildSpeeder } from "./speeder.ts";

const anchor={x:-2200,y:50000,z:-1320};

test("four independent routes move at a constant distance through bends and closed joins",()=>{
  const routes=createSkylaneRoutes("fixture",anchor);
  expect(routes).toHaveLength(4);
  expect(new Set(routes.map(route=>Math.round(sampleSkylane(route,0,new Vector3()).y))).size).toBe(4);
  for(const route of routes){
    const sample=(distance: number)=>sampleSkylane(route,distance,new Vector3());
    expect(sample(0).distanceTo(sample(route.length))).toBeLessThan(1e-6);
    expect(sample(-.5).sub(sample(-1)).normalize().dot(sample(1).sub(sample(.5)).normalize())).toBeGreaterThan(.97);
    for(let distance=0;distance<route.length;distance+=59){
      expect(sample(distance-.5).distanceTo(sample(distance+.5))).toBeCloseTo(1,1);
    }
  }
});

test("seeded speeders advance 40 to 140 km/h and use one indexed mesh",()=>{
  const batch=createSkylanes(new BoxGeometry());
  const origin=new Vector3(anchor.x,anchor.y,anchor.z);
  batch.update("fixture",anchor,0,origin);
  const traffic=batch.traffic;
  const position=(index: number)=>{
    const matrix=new Matrix4();
    traffic.getMatrixAt(index,matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  };
  expect(traffic.count).toBe(300);
  expect(traffic.geometry.index?.count).toBeGreaterThan(36);
  expect(traffic.geometry.groups).toHaveLength(0);
  const first=Array.from({length:300},(_,index)=>position(index));
  batch.update("fixture",anchor,.06,origin);
  const speeds=first.map((start,index)=>start.distanceTo(position(index))/.06*3.6);
  expect(Math.min(...speeds)).toBeGreaterThan(39.8);
  expect(Math.max(...speeds)).toBeLessThan(140.2);
  expect(Math.max(...speeds)-Math.min(...speeds)).toBeGreaterThan(90);
  batch.update("fixture",anchor,0,origin);
  expect(position(0)).toEqual(first[0]);
  batch.update("other",anchor,0,origin);
  expect(position(0).distanceTo(first[0])).toBeGreaterThan(1);
});

test("speeders keep clearance as they travel around the skylanes",()=>{
  const batch=createSkylanes(new BoxGeometry()),matrix=new Matrix4();
  const origin=new Vector3(anchor.x,anchor.y,anchor.z);
  const positions=Array.from({length:batch.traffic.count},()=>new Vector3());
  for(const time of [0,56.25,145,229,360,600]){
    batch.update("fixture",anchor,time,origin);
    for(const [index,position] of positions.entries()){
      batch.traffic.getMatrixAt(index,matrix);
      position.setFromMatrixPosition(matrix);
    }
    let closest=Infinity;
    for(const [index,position] of positions.entries()){
      for(let other=index+1;other<positions.length;other++){
        closest=Math.min(closest,position.distanceToSquared(positions[other]));
      }
    }
    expect(Math.sqrt(closest)).toBeGreaterThan(8);
  }
});

test("headlight beams follow the hull batch without writing depth",()=>{
  const batch=createSkylanes(new BoxGeometry());
  batch.update("fixture",anchor,4,new Vector3(anchor.x,anchor.y,anchor.z));
  const beams=batch.group.getObjectByName("Skylane headlights");
  expect(beams).toBeInstanceOf(InstancedMesh);
  if(!(beams instanceof InstancedMesh)) return;
  expect(beams.count).toBe(batch.traffic.count);
  expect(beams.instanceMatrix).toBe(batch.traffic.instanceMatrix);
  expect(beams.material.transparent).toBe(true);
  expect(beams.material.depthTest).toBe(true);
  expect(beams.material.depthWrite).toBe(false);
});

test("gates occur every 250 meters along each spline",()=>{
  const batch=createSkylanes(new BoxGeometry());
  batch.update("fixture",anchor,0,new Vector3(anchor.x,anchor.y,anchor.z));
  const routes=createSkylaneRoutes("fixture",anchor);
  const matrix=new Matrix4(),actual=new Vector3();
  let index=0;
  for(const route of routes) for(let distance=0;distance<route.length;distance+=250){
    batch.gates.getMatrixAt(index++,matrix);
    actual.setFromMatrixPosition(matrix).add(new Vector3(anchor.x,anchor.y,anchor.z));
    expect(actual.distanceTo(sampleSkylane(route,distance,new Vector3()))).toBeLessThan(.001);
  }
  expect(batch.gates.count).toBe(index);
  expect(batch.gates.geometry.getAttribute("position").count).toBe(64);
  expect(batch.gates.material.opacityNode).not.toBeNull();
});

test("skylane gates respect building depth and the aerocar stencil",()=>{
  const batch=createSkylanes(new BoxGeometry());
  batch.update("fixture",anchor,0,new Vector3(anchor.x,anchor.y,anchor.z));
  expect(batch.gates.material.depthTest).toBe(true);
  expect(batch.gates.material.depthWrite).toBe(false);
  expect(batch.gates.material.side).toBe(FrontSide);
  expect(batch.gates.material.stencilWrite).toBe(true);
  expect(batch.gates.material.stencilFunc).toBe(NotEqualStencilFunc);
  expect(batch.gates.material.stencilWriteMask).toBe(0);
  const hull=buildSpeeder().group.children[0];
  if(!(hull instanceof Mesh) || Array.isArray(hull.material)) throw new Error("Missing aerocar hull");
  expect(hull.material.stencilWrite).toBe(true);
  expect(hull.material.stencilZPass).toBe(ZeroStencilOp);
  expect(batch.gates.renderOrder).toBeGreaterThan(hull.renderOrder);
});

test("the WASM and JavaScript buffers remain equivalent after shifting the origin",async()=>{
  const bytes=await Bun.file(new URL("./instance-matrices.wasm",import.meta.url)).arrayBuffer();
  const {instance}=await WebAssembly.instantiate(bytes);
  const batch=createSkylanes(new BoxGeometry());
  const before=new Vector3(-2200,50160,-1320),after=new Vector3(-1760,51040,-880);
  batch.update("fixture",anchor,145,before);
  const previous=batch.traffic.instanceMatrix.array.slice();
  batch.update("fixture",anchor,145,after,createMatrixComposer(instance));
  const current=batch.traffic.instanceMatrix.array;
  for(let offset=0;offset<current.length;offset+=16){
    for(let axis=0;axis<12;axis++) expect(current[offset+axis]).toBeCloseTo(previous[offset+axis],5);
    expect(current[offset+12]+after.x).toBeCloseTo(previous[offset+12]+before.x,3);
    expect(current[offset+13]+after.y).toBeCloseTo(previous[offset+13]+before.y,3);
    expect(current[offset+14]+after.z).toBeCloseTo(previous[offset+14]+before.z,3);
  }
});

test("the red ribbon starts behind each speeder and rebases with its hull",()=>{
  const batch=createSkylanes(new BoxGeometry()),matrix=new Matrix4();
  const before=new Vector3(anchor.x,anchor.y,anchor.z),after=before.clone().add(new Vector3(440,880,440));
  const check=(origin: Vector3)=>{
    batch.update("fixture",anchor,4,origin);
    const path=batch.trail.image.data;
    const points=[];
    for(const index of [0,155,299]){
      batch.traffic.getMatrixAt(index,matrix);
      const hull=new Vector3().setFromMatrixPosition(matrix);
      const tail=new Vector3().fromArray(path,index*13*4).applyMatrix4(matrix);
      expect(hull.distanceTo(tail)).toBeCloseTo(2.34,1);
      expect(tail.clone().sub(hull).dot(new Vector3(0,0,1).transformDirection(matrix))).toBeLessThan(-2.2);
      const end=new Vector3().fromArray(path,(index*13+12)*4).applyMatrix4(matrix);
      expect(tail.distanceTo(end)).toBeGreaterThan(12);
      expect(tail.distanceTo(end)).toBeLessThanOrEqual(14.01);
      points.push(tail.add(origin));
    }
    return points;
  };
  const initial=check(before);
  for(const [index,point] of check(after).entries()) expect(point.distanceTo(initial[index])).toBeLessThan(.001);
});
