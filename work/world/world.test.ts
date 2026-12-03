import { expect, test } from "bun:test";
import { Ray, Vector3 } from "three";
import { TERRACE_CROWN, deckProfileContains, shapes, streetDeckHeight, streetDeckHole, streetDepth } from "./geometry.ts";
import { intermediateDecks, streetHeight } from "./structure.ts";
import { footprintHit, galleryOffsets } from "./shafts.ts";
import { LEVELS, TOP } from "./world-constants.ts";
import * as world from "./world.ts";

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
