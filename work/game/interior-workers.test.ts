import { expect,test } from "bun:test";
import { createInteriorWorker } from "./interior-workers.ts";

test("workers show a different mesh for each pose and reuse it on the next cycle",()=>{
  const worker=createInteriorWorker({x:2,y:.02,z:3,yaw:Math.PI,kind:2,offset:0});
  const visible=()=>worker.group.children.filter(mesh=>mesh.visible);
  const [first]=visible();
  expect(visible()).toHaveLength(1);
  worker.update(400);
  const [second]=visible();
  expect(visible()).toHaveLength(1);
  expect(second).not.toBe(first);
  worker.update(2000);
  expect(visible()).toEqual([second]);
  worker.update(4000);
  expect(visible()).toEqual([first]);
});
