import { expect,test } from "bun:test";
import { Box3, Material, Mesh, Vector3 } from "three/webgpu";
import { buildAtmosphericStationVisual, buildOrbitalStationVisual, buildStationRoomVisual } from "./station-visuals.ts";

const site={id:"orbit-group:3:7:1",type:0 as const,title:"Кольцевая станция №147",x:200,z:350,y:550000,
  pad:{x:208,y:550000.08,z:729,w:87,d:108},shuttlePier:{x:309,y:550000.08,z:766,yaw:Math.PI,w:64,d:94}};

function triangles(root: ReturnType<typeof buildOrbitalStationVisual>["group"]){
  let count=0;
  root.traverseVisible(object=>{
    if(object instanceof Mesh) count+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;
  });
  return count;
}

test("keeps the Class-A torus 1200 m wide and reduces geometry with each LOD",()=>{
  const visual=buildOrbitalStationVisual(site,464);
  const ring=visual.group.getObjectByName("class-a-ring")!;
  const size=new Box3().setFromObject(ring).getSize(new Vector3());
  expect(size.x).toBeCloseTo(1200);
  expect(size.z).toBeCloseTo(1200);
  const counts=([0,1,2] as const).map(lod=>{
    visual.update(lod,0);
    return triangles(visual.group);
  });
  expect(counts[0]).toBeGreaterThan(counts[1]);
  expect(counts[1]).toBeGreaterThan(counts[2]);
  visual.dispose();
});

test("holds docking collars on saved landing axes when the origin changes",()=>{
  const visual=buildOrbitalStationVisual(site,464);
  for(const origin of [new Vector3(150,549950,281),new Vector3(210,550020,400)]){
    visual.group.position.set(site.x-origin.x,site.y-origin.y,site.z-origin.z);
    for(const [name,pad] of [["flight-collar",site.pad],["shuttle-collar",site.shuttlePier]] as const){
      const center=visual.group.getObjectByName(name)!.getWorldPosition(new Vector3()).add(origin);
      expect(center.x).toBe(pad.x);
      expect(center.z).toBe(814);
    }
  }
  visual.dispose();
});

test("flashes white perimeter lights twice each second",()=>{
  const visual=buildAtmosphericStationVisual("MOOR-51");
  const lights=visual.group.getObjectByName("perimeter-strobes")!;
  const visible=[0,.25,.5,.75,1].map(now=>{
    visual.update(0,now);
    return lights.visible;
  });
  expect(visible).toEqual([true,false,true,false,true]);
  expect(visual.bounds.max.y).toBeGreaterThan(visual.bounds.max.x);
  visual.dispose();
});

test("returns a glass dome for observation rooms and a pulsing core for engineering rooms",()=>{
  const observation=buildStationRoomVisual("view",43,45,10.3,true)!;
  const dome=observation.group.getObjectByName("observation-dome") as Mesh<never,Material>;
  expect(dome.material.transparent).toBe(true);
  const engineering=buildStationRoomVisual("work",64,62,10.3,true)!;
  const core=engineering.group.getObjectByName("reactor-core")!;
  engineering.update(0);
  const firstScale=core.scale.x;
  engineering.update(.25);
  expect(core.scale.x).not.toBe(firstScale);
  observation.dispose();
  engineering.dispose();
});
