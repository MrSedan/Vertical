import { expect, test } from "bun:test";
import { Box3, Mesh, MeshBasicMaterial } from "three/webgpu";
import { buildCityInteriorVisuals, cityInteriorRole } from "./interior-visuals.ts";

test("city visual kits follow room use and required ceiling clearance", () => {
  expect(cityInteriorRole({program:"repair",entryFloor:1},1,8.1)).toBe("hangar");
  expect(cityInteriorRole({program:"canyon"},0,11)).toBe("concourse");
  expect(cityInteriorRole({program:"canyon"},1,7.3)).toBeNull();
  expect(cityInteriorRole({program:"buried"},0,4.5)).toBe("vault");
  expect(cityInteriorRole({program:"repair",orbit:true},0,15.6)).toBeNull();
});

test("hangar field has the specified opacity and stays inside the rear hull", () => {
  const {group,dispose}=buildCityInteriorVisuals("hangar",{width:26,depth:36,height:15.6});
  const field=group.getObjectByName("Containment field") as Mesh;
  const material=field.material as MeshBasicMaterial;
  const bounds=new Box3().setFromObject(field);
  expect(material.transparent).toBe(true);
  expect(material.opacity).toBe(.15);
  expect(material.color.getHex()).toBe(0x00f0ff);
  expect(bounds.min.z).toBeGreaterThan(-18);
  expect(bounds.max.z).toBeLessThan(-17);
  dispose();
});

test("concourse glazing covers the rear curtain wall from floor to ceiling", () => {
  const {group,dispose}=buildCityInteriorVisuals("concourse",{width:26,depth:36,height:11});
  const bounds=new Box3().setFromObject(group.getObjectByName("Transparisteel curtain wall")!);
  expect(bounds.min.y).toBeCloseTo(0);
  expect(bounds.max.y).toBeCloseTo(10.7);
  expect(bounds.max.x-bounds.min.x).toBeGreaterThan(25);
  expect(group.getObjectByName("Steam")).toBeUndefined();
  dispose();
});

test("vault ceiling clears the existing lift and exit vestibule", () => {
  const {group,dispose}=buildCityInteriorVisuals("vault",{width:26,depth:36,height:4.5});
  const bounds=new Box3().setFromObject(group.getObjectByName("Vault ceiling")!);
  expect(bounds.min.y).toBeCloseTo(2.6);
  expect(bounds.min.z).toBeCloseTo(-18);
  expect(bounds.max.z).toBeCloseTo(10);
  dispose();
});
