import { expect, test } from "bun:test";
import { Box3, Mesh, Raycaster, Vector3 } from "three/webgpu";
import { buildShaftVisuals } from "./shaft-visuals.ts";

test("octagonal shaft armor keeps the 76 m opening and both boarding lanes", () => {
  const {group,dispose}=buildShaftVisuals(76,-1300,0,[0]);
  group.updateMatrixWorld(true);
  const ring=group.getObjectByName("Blast ring")!;
  const ray=new Raycaster(new Vector3(0,-.8,0),new Vector3(1,0,0));
  expect(ray.intersectObject(ring)).toHaveLength(0);
  ray.ray.direction.set(-1,0,0);
  expect(ray.intersectObject(ring)).toHaveLength(0);
  ray.ray.direction.set(0,0,1);
  expect(ray.intersectObject(ring)[0]!.distance).toBeCloseTo(76);
  ray.ray.direction.set(Math.SQRT1_2,0,Math.SQRT1_2);
  expect(ray.intersectObject(ring)[0]!.distance).toBeCloseTo(76);
  dispose();
});

test("shaft guide rails span the journey and keep outside the playable opening", () => {
  const {group,dispose}=buildShaftVisuals(76,-1300,0,[0]);
  const rails=group.getObjectByName("Guide rails")!;
  expect(rails.children).toHaveLength(4);
  for(const rail of rails.children){
    expect(Math.hypot(rail.position.x,rail.position.z)).toBeGreaterThan(76);
    const bounds=new Box3().setFromObject(rail);
    expect(bounds.min.y).toBeCloseTo(-1300);
    expect(bounds.max.y).toBeCloseTo(0);
  }
  expect(group.getObjectByName("-500M")).toBeDefined();
  expect(group.getObjectByName("-1000M")).toBeDefined();
  dispose();
});

test("departure displays show the current lift state", () => {
  const {group,update,dispose}=buildShaftVisuals(76,-1300,0,[0,-120]);
  const ready=group.getObjectByName("Lift ready")!;
  const moving=group.getObjectByName("Lift in transit")!;
  update(1200,true,-40);
  expect(ready.visible).toBe(false);
  expect(moving.visible).toBe(true);
  update(2500,false,-300);
  expect(ready.visible).toBe(true);
  expect(moving.visible).toBe(false);
  expect((ready as Mesh).geometry.getAttribute("position").count).toBeGreaterThan(0);
  dispose();
});
