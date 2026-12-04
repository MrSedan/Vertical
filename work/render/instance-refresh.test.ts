import { expect,test } from "bun:test";
import { BoxGeometry,Color,InstancedMesh,MeshLambertMaterial } from "three/webgpu";
import NodeMaterialObserver from "three/src/materials/nodes/manager/NodeMaterialObserver.js";
import type NodeBuilder from "three/src/nodes/core/NodeBuilder.js";
import type NodeFrame from "three/src/nodes/core/NodeFrame.js";
import type RenderObject from "three/src/renderers/common/RenderObject.js";

test.each(["matrix","color"])("refreshes each pose batch when its instance %s changes",attribute=>{
  const geometry=new BoxGeometry(),material=new MeshLambertMaterial();
  const first=new InstancedMesh(geometry,material,1),walker=new InstancedMesh(geometry,material,1);
  first.setColorAt(0,new Color(0xffffff));
  walker.setColorAt(0,new Color(0xffffff));
  const renderer={nodes:{modelViewMatrix:null,modelNormalViewMatrix:null}};
  const observer=new NodeMaterialObserver({object:first,material,renderer} as unknown as NodeBuilder);
  const renderObject=(object: InstancedMesh)=>({object,material,geometry,bundle:null} as unknown as RenderObject);
  const firstPose=renderObject(first),walkingPose=renderObject(walker);
  const frame={renderId:1} as NodeFrame;
  expect(observer.needsRefresh(firstPose,frame)).toBe(true);
  expect(observer.needsRefresh(walkingPose,frame)).toBe(true);
  frame.renderId++;
  expect(observer.needsRefresh(firstPose,frame)).toBe(true);
  expect(observer.needsRefresh(walkingPose,frame)).toBe(false);
  const buffer=attribute==="matrix"?walker.instanceMatrix:walker.instanceColor!;
  buffer.needsUpdate=true;
  expect(observer.needsRefresh(walkingPose,frame)).toBe(true);
  expect(observer.needsRefresh(walkingPose,frame)).toBe(false);
});
