import { expect, test } from "bun:test";
import { collisionEnvelope, gameplayFingerprint } from "../tools/gameplay-fixture.ts";
import { Ray, Vector3 } from "three";
import { TERRACE_CROWN, deckProfileContains, shapes, streetDeckHeight, streetDeckHole, streetDepth } from "./geometry.ts";
import { intermediateDecks, streetHeight } from "./structure.ts";
import { footprintHit, galleryOffsets } from "./shafts.ts";
import type { WorldBox } from "./world-types.ts";
import { LEVELS, TOP } from "./world-constants.ts";
import * as world from "./world.ts";

test("Forma models fit their render boxes and triangle budgets",()=>{
  const budgets={speeder:270,shuttle:330,orbitalCourier:260,orbitalFreighter:390,speederChassis:220,speederNacelle:240,
    courier:184,liner:340,freighter:272,scrapHeap:160,scrapPlating:84,scrapEngine:144,scrapTank:96,scrapCrate:88,
    bulkheadDoor:224,dockActuator:208,ringArmor:180,cargoPod:212,towerIntake:352,
    marketPortal:240,marketBench:88,marketCargo:132,marketCabinet:168,
    repairPortal:260,repairStand:176,civicPortal:230,civicTerminal:190};
  for(const [name,budget] of Object.entries(budgets)){
    const shape=shapes[name];
    expect(shape?.preserveWinding).toBe(true);
    for(let axis=0;axis<3;axis++){
      const positions=shape.points.map(point=>point[axis]);
      expect(Math.min(...positions)).toBeCloseTo(-.5,5);
      expect(Math.max(...positions)).toBeCloseTo(.5,5);
    }
    expect(shape.faces.reduce((total,face)=>total+face.length-2,0)).toBeLessThanOrEqual(budget);
    expect(shape.paint).toHaveLength(shape.faces.length);
    for(const [index,[a,b,c,...rest]] of shape.faces.entries()){
      const start=new Vector3().fromArray(shape.points[a]);
      const edge=new Vector3().fromArray(shape.points[b]).sub(start);
      const cross=edge.cross(new Vector3().fromArray(shape.points[c]).sub(start));
      expect(cross.length()).toBeGreaterThan(1e-10);
      const normal=new Vector3().fromArray(shape.normals[index]);
      for(const point of rest){
        const distance=new Vector3().fromArray(shape.points[point]).sub(start).dot(normal);
        expect(Math.abs(distance)).toBeLessThan(1e-4);
      }
    }
  }
});

test("scrapyard detail adds Forma meshes without adding solid obstacles",()=>{
  const {bands,solids}=world.buildSector("vertical-regression",0,0,true);
  const scrap=bands[0].filter(box=>box.shape.startsWith("scrap"));
  expect(new Set(scrap.map(box=>box.shape)).size).toBe(5);
  expect(scrap).toHaveLength(126);
  expect(solids[0].some(box=>box.shape.startsWith("scrap"))).toBe(false);
  expect(world.buildSector("vertical-regression",0,0,false).bands[0]
    .some(box=>box.shape.startsWith("scrap"))).toBe(false);
});

test.each(["vertical-regression","vertical-review"])("the market canopy and bench fit the approach in %s",seed=>{
  const id="0:0:market:hall";
  const detailed=world.buildSector(seed,0,0,true),coarse=world.buildSector(seed,0,0,false);
  const door=detailed.deckEntrances.flat().find(entry=>entry.id===id)!;
  const boxes=detailed.bands.flat().filter(box=>box.owner===door.owner);
  const portal=boxes.find(box=>box.shape==="marketPortal")!;
  const bench=boxes.find(box=>box.shape==="marketBench")!;
  expect(portal).toBeDefined();
  expect(portal.z).toBe(door.z);
  expect(portal.y+portal.h/2).toBeGreaterThan(door.y+5);
  expect(bench).toBeDefined();
  expect(bench.h).toBeCloseTo(.98);
  expect(Math.abs(bench.z-door.z)-bench.d/2).toBeGreaterThan(2.8);
  expect(Math.hypot(bench.x-door.x,bench.z-door.z)).toBeLessThan(6);
  const approach=detailed.surfaces[door.band].filter(box=>Math.abs(box.y+box.h/2-door.y)<.2);
  for(const prop of [portal,bench]){
    const c=Math.cos(prop.angle),s=Math.sin(prop.angle);
    for(const [x,y,z] of shapes[prop.shape].points){
      if(y>-.499) continue;
      const px=prop.x+x*prop.w*c+z*prop.d*s,pz=prop.z-x*prop.w*s+z*prop.d*c;
      expect(approach.some(box=>{
        const dx=px-box.x,dz=pz-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
        return Math.abs(dx*c-dz*s)<box.w/2 && Math.abs(dx*s+dz*c)<box.d/2 && footprintHit(box,px,pz,0);
      })).toBe(true);
    }
  }
  expect(coarse.bands.flat().some(box=>box.shape==="marketPortal")).toBe(false);
});

test.each(["vertical-regression","vertical-review"])("repair and civic entrances have distinct facades in %s",seed=>{
  const sector=world.buildSector(seed,0,0,true);
  const repair=sector.deckEntrances.flat().filter(entry=>entry.program==="repair");
  expect(repair).toHaveLength(2);
  for(const entry of repair){
    const boxes=sector.bands[entry.band].filter(box=>box.owner===entry.owner);
    const portal=boxes.find(box=>box.shape==="repairPortal");
    expect(portal).toBeDefined();
    expect(portal!.w).toBeGreaterThan(20);
    expect(portal!.angle).toBe(entry.heading);
    expect(Math.abs(portal!.z-entry.z)).toBeLessThan(.01);
    expect(sector.solids[entry.band]).not.toContain(portal!);
  }
  const civic=sector.entrances[TOP].find(entry=>entry.program==="civic")!;
  const boxes=sector.bands[TOP].filter(box=>box.owner===civic.owner);
  const portal=boxes.find(box=>box.shape==="civicPortal");
  expect(portal).toBeDefined();
  const panes=boxes.filter(box=>box.material===world.MAT.glazing && Math.abs(box.z-civic.z)<12);
  expect(panes).toHaveLength(2);
  expect(panes.every(pane=>Math.abs(pane.z-civic.z)>5 && !sector.solids[TOP].includes(pane))).toBe(true);
});

test("builds the same starting sector from a saved seed", () => {
  expect(typeof world.buildSector).toBe("function");
  const sector = world.buildSector("vertical-regression", 0, 0, true);

  expect(sector.shaft).toEqual({ x: 0, z: -122, r: 76 });
  expect(sector.shuttleDock?.id).toBe("port:0:0");
  expect(sector.bands.map(band => band.length)).toEqual([2105, 3257, 4653, 4587, 4403, 4743, 1423]);
  expect(world.buildSector("vertical-regression", 0, 0, true)).toEqual(sector);
});

test("tapered deck supports leave clearance beside their lower edges", () => {
  for (const shape of ["deckHaunch", "bridgeKeel"]) {
    expect(deckProfileContains(shape, 4, 0, 10, 20, -.45, .2)).toBe(false);
    expect(deckProfileContains(shape, 4, 0, 10, 20, .43, .2)).toBe(true);
    expect(deckProfileContains(shape, 1, 0, 10, 20, -.45, .2)).toBe(true);
  }
});

test("the cargo facade closes its side bays and leaves the loading entrance open",()=>{
  for(const detailed of [true,false]){
    const sector=world.buildSector("vertical-regression",1,0,detailed);
    const coversFront=(box: WorldBox,z: number,y=16)=>
      Math.abs(box.x+122.5)<box.w/2 && Math.abs(box.z-z)<box.d/2 && Math.abs(box.y-y)<box.h/2;
    for(const z of [-86,86]){
      expect(sector.bands[0].some(box=>coversFront(box,z))).toBe(true);
      expect(sector.bands[0].some(box=>coversFront(box,z,27.75))).toBe(true);
      expect(sector.solids[0].some(box=>coversFront(box,z))).toBe(false);
    }
    expect(sector.bands[0].some(box=>coversFront(box,0))).toBe(false);
  }
});

test("concourses reach entrances and avoid terraces on shaft routes", () => {
  for(const [seed,cx,cz] of [["vertical-review",0,0],["vertical-review",-1,-1],["vertical-review",-2,0],
    ["vertical-regression",0,0],["bridge-coverage",-1,-2]] as const){
    const sector=world.buildSector(seed,cx,cz,true);
    for(const [band] of LEVELS.entries()){
      for(const {a,b,length,dx,dz} of sector.plans[band].segments){
        const samples=Math.ceil(length);
        for(let i=0;i<=samples;i++){
          const t=i/samples,x=a.x+dx*length*t,z=a.z+dz*length*t;
          const y=LEVELS[band].y+world.lerp(a.y,b.y,t)+.14;
          const obstruction=sector.solids[band].some(box=>{
            if(!(box.shape==="industrialShell" || box.shape==="terrace") ||
              box.y+box.h/2<=y+.38 || box.y-box.h/2>=y+1.69) return false;
            const padding=.34;
            if(!footprintHit(box,x,z,padding)) return false;
            const progress=world.clamp((y+.38-(box.y-box.h/2))/box.h,0,1);
            const scale=box.footprint?.kind==="terrace"?world.lerp(1,TERRACE_CROWN,progress):1;
            return Math.abs(x-box.x)<box.w/2*scale+padding && Math.abs(z-box.z)<box.d/2*scale+padding;
          });
          expect(obstruction).toBe(false);
        }
      }
    }
  }
});

test("imported prop triangles have area and keep their paint",()=>{
  const normalA=new Vector3(),normalB=new Vector3();
  for(const name of ["module","concourse","propDisplay","propBench","propConduit","propRibs"]){
    const shape=shapes[name];
    expect(shape.paint).toHaveLength(shape.faces.length);
    for(const [a,b,c] of shape.faces){
      const base=new Vector3().fromArray(shape.points[a]);
      normalA.fromArray(shape.points[b]).sub(base);
      normalB.fromArray(shape.points[c]).sub(base);
      expect(normalA.cross(normalB).length()).toBeGreaterThan(1e-10);
    }
  }
});

test("main and intermediate tiers use walkable recessed deck tiles", () => {
  const sector=world.buildSector("vertical-regression",0,0,true);
  for(const band of sector.bands.slice(1)){
    const decks=band.filter(box=>box.shape==="streetDeck");
    expect(decks.length).toBeGreaterThan(0);
    for(const deck of decks){
      expect(sector.solids.some(list=>list.includes(deck))).toBe(true);
      expect(sector.surfaces.some(list=>list.includes(deck))).toBe(true);
      if(sector.shaft && Math.abs(deck.z-sector.shaft.z)<deck.d/2){
        expect(Math.abs(deck.x)-deck.w/2).toBeGreaterThan(sector.shaft.r);
      }
    }
  }
  const ridge=sector.bands[TOP].find(b=>b.shape==="streetDeckOpening")!;
  expect(ridge.y+ridge.h/2).toBe(LEVELS[TOP].y+world.SURFACE_DECK);
  expect(streetDeckHeight(0,0)).toBeCloseTo(-.22);
  expect(streetDeckHeight(-.5,0)).toBe(.5);
  expect(streetDeckHeight(-.25,0)).toBeGreaterThan(streetDeckHeight(0,0));
  expect(streetDeckHole(.12,.12)).toBe(true);
  expect(streetDeckHole(.01,.12,.02,0)).toBe(false);
  expect(streetDeckHole(-.12,.12)).toBe(false);
});

test("Buried City panel columns meet the recessed street deck", () => {
  const seed="vertical-regression";
  const sector=world.buildSector(seed,0,0,true);
  const {y,depth}=intermediateDecks(seed,0,0,0)[0];
  const columns=sector.solids[0].filter(b=>b.material===world.MAT.panel && b.w===59 && b.z===96 && b.d===87);
  expect(columns).toHaveLength(2);
  for(const column of columns){
    const bottom=column.y-column.h/2;
    for(let i=0;i<=8;i++) for(let j=0;j<=8;j++){
      const x=column.x+column.w*(i/8-.5),z=column.z+column.d*(j/8-.5);
      expect(bottom).toBeLessThan(streetHeight(x,z,y,depth,sector.shaft));
    }
    expect(column.y+column.h/2).toBeCloseTo(y+209.5);
  }
});

function hitsDeck(shape: string, origin: Vector3, direction: Vector3, reach=Infinity){
  const {points,faces}=shapes[shape];
  const vertices=points.map(point=>new Vector3().fromArray(point));
  const ray=new Ray(origin,direction),hit=new Vector3();
  return faces.some(([first,...rest])=>rest.slice(1).some((last,i)=>
    ray.intersectTriangle(vertices[first],vertices[rest[i]],vertices[last],true,hit)!==null &&
    origin.distanceTo(hit)<=reach));
}

for(const shape of ["streetDeck","streetDeckOpening","streetDeckLow","shaftFoundation","atriumPanel"]){
  test(`${shape} covers exposed slab edges from all four sides`, () => {
    const height=shape.startsWith("streetDeck")?.36:0;
    for(const side of [-1,1]){
      expect(hitsDeck(shape,new Vector3(side,height,.48),new Vector3(-side,0,0),.51)).toBe(true);
      expect(hitsDeck(shape,new Vector3(.48,height,side),new Vector3(0,0,-side),.51)).toBe(true);
    }
  });
}

test("deck tops and undersides are visible around intentional openings", () => {
  for(const [shape,x,z] of [["streetDeckOpening",.125,.125],["shaftFoundation",0,0],["atriumPanel",-.4,-.4]] as const){
    for(const side of [-1,1]){
      const direction=new Vector3(0,-side,0);
      expect(hitsDeck(shape,new Vector3(.41,side,.41),direction)).toBe(true);
      expect(hitsDeck(shape,new Vector3(x,side,z),direction)).toBe(false);
    }
  }
});

test("shaft hall meets the dock without overlapping its panels", () => {
  const sector=world.buildSector("vertical-regression",0,0,true);
  const deck=sector.bands[TOP];
  const dock=deck.find(b=>b.x===78 && b.z===-122 && b.y===LEVELS[TOP].y-.6 && b.w===45)!;
  const hall=deck.find(b=>b.z===-122 && b.x===117.5 && b.w===34 && b.d===43)!;
  expect(dock.x+dock.w/2).toBe(hall.x-hall.w/2);
  const terminal=deck.find(b=>b.z===-122 && b.x===144 && b.w===19 && b.d===29)!;
  expect(hall.x+hall.w/2).toBe(terminal.x-terminal.w/2);
});

test("the upper shaft galleries keep clearance from the dock edge to the terminal",()=>{
  const sector=world.buildSector("vertical-review",0,0,true),z=-122;
  for(let band=1;band<=TOP;band++){
    const level=LEVELS[band],y=level.y+galleryOffsets(band)[2]+.18;
    for(const side of [-1,1]) for(let steps=56;steps<=142;steps++){
      const x=side*steps,r=.34;
      const blocked=sector.solids[world.levelAt(y)].some(box=>{
        if(box.y+box.h/2<=y+.38 || box.y-box.h/2>=y+1.69 || !footprintHit(box,x,z,r)) return false;
        const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
        const across=dx*c-dz*s,forward=dx*s+dz*c;
        if(Math.abs(across)>=box.w/2+r || Math.abs(forward)>=box.d/2+r) return false;
        if(box.shape.startsWith("streetDeck")){
          const ground=box.y+box.h*streetDeckHeight(across/box.w,forward/box.d);
          return y+1.69>ground-box.h*streetDepth && y+.38<ground;
        }
        return deckProfileContains(box.shape,across,forward,box.w,box.d,(y+1.69-box.y)/box.h,r);
      });
      expect(blocked).toBe(false);
    }
  }
});

const sectorBaseline = [
  ["starting sector","vertical-regression",0,0,"b4a233dd8f7a516e634b6214874958b5d4af9207b571bb9e8b30875c341be7ad","e11805285a182f61c92c4f777b140bed69f74728d4fe0b77df3a904a7af45751"],
  ["ridge canyon","vertical-regression",-5,-3,"dffed0ed7b79426ce79264e8e9e192abaa5ad619123c46cfc3438f3520e79418","97e603449fbf3ac5879dab1aa0fe62b220f3c51c12c6218dc60710b1ee61f5cb"],
  ["shaft sector","vertical-regression",-3,-1,"17bd3048da2f9ce4a6d00596f105c5f4e9eb1478e246f6f5bed775d814fd32c7","4c1b9ee364d5e6ebdfe1390a2cac60ba916ff3629ab61d83cc0fdb704d161e85"],
  ["lower decks","bridge-coverage",-1,-2,"2f855cfa47682aa66d45d27c73772616b6b1a66bde39a17c3699805face72a25","cab5ce81f1be7221cd39bf7df9aab2cc7417cb6aea636e147e192506fc687b30"],
] as const;

for (const [label,seed,cx,cz,coarse,detail] of sectorBaseline) {
  for (const [detailed,expected] of [[false,coarse],[true,detail]] as const) {
    test(`keeps ${label} gameplay geometry at ${detailed?"detailed":"coarse"} resolution`,()=>{
      const {solids,surfaces,shaft,entrances,deckEntrances,themeDocks,shuttleDock,powerTerminals}=world.buildSector(seed,cx,cz,detailed);
      expect(gameplayFingerprint({
        solids:solids.map(band=>band.map(collisionEnvelope)),
        surfaces:surfaces.map(band=>band.map(collisionEnvelope)),
        shaft,entrances,deckEntrances,themeDocks,shuttleDock,powerTerminals,
      })).toBe(expected);
    });
  }
}

test("keeps the original level and transport thresholds",()=>{
  const boundaries=[3593.99,9593.99,17793.99,27793.99,38893.99,49993.99];
  for(const [index,boundary] of boundaries.entries()){
    expect(world.levelAt(boundary-.001)).toBe(index);
    expect(world.levelAt(boundary)).toBe(index+1);
  }
  expect(LEVELS.map(level=>level.y)).toEqual([0,3600,9600,17800,27800,38900,50000]);
});
