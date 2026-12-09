import { guideToDock, segmentClear } from "../game/dock-approach.ts";
import { expect, test } from "bun:test";
import { collisionEnvelope, gameplayFingerprint } from "../tools/gameplay-fixture.ts";
import { Ray, Vector3 } from "three";
import { TERRACE_CROWN, deckProfileContains, shapes, streetDeckHeight, streetDeckHole, streetDepth } from "./geometry.ts";
import { canyonSection, intermediateDecks, streetHeight, streetTileHeight } from "./structure.ts";
import { footprintHit, galleryOffsets } from "./shafts.ts";
import { createSkylaneRoutes } from "../render/skylanes.ts";
import { createNetworkRoutes } from "../render/skylane-network.ts";
import { tunnel } from "./canyon-exteriors.ts";
import { complexAt, groundStreetInset, sectorRoad, streetExits } from "./layout.ts";
import type { WorldBox } from "./world-types.ts";
import { LEVELS, RAIL_Y, RAIL_Z, SIZE, STREET_SKYLANES, TOP } from "./world-constants.ts";
import * as world from "./world.ts";

test("Forma models fit their render boxes and triangle budgets",()=>{
  const budgets={speeder:270,shuttle:330,orbitalCourier:260,orbitalFreighter:390,speederChassis:220,speederNacelle:240,
    courier:184,liner:340,freighter:272,scrapHeap:160,scrapPlating:84,scrapEngine:144,scrapTank:96,scrapCrate:88,
    bulkheadDoor:224,liftDoor:248,liftThreshold:144,campfireFlame:192,dockActuator:208,ringArmor:180,cargoPod:212,towerIntake:352,
    ridgeBankTower:100,ridgePavilionBase:64,ridgePavilionUpper:80,ridgeTowerWing:64,
    ridgeCascadeBase:64,ridgeCascadeShoulder:64,ridgeCascadeUpper:100,
    marketPortal:240,marketBench:88,marketCargo:132,marketCabinet:168,
    repairPortal:260,repairStand:176,civicPortal:230,civicTerminal:190,canyonHallUnderpass:460,canyonBridgeEntrance:520,
    skylaneCollar:128,skylaneLiner:80,exhaustHousing:636,exhaustRotor:180,condensateManifold:356,maintenanceGondola:204,holoProjector:308,canyonButtress:76,canyonUndercroft:76};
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

test("large factory exhausts and small tower vents have separate rotors",()=>{
  const sector=world.buildSector("vertical-regression",0,0,true);
  const fans=(band: number)=>sector.bands[band].filter(b=>b.owner && b.shape==="exhaustHousing");
  const industrial=fans(1).find(box=>box.w>=20)!;
  const residential=fans(4).find(box=>box.w<=8)!;
  const shack=fans(0).find(box=>box.w<3)!;
  for(const [band,housing] of [[1,industrial],[4,residential],[0,shack]] as const){
    expect(housing).toBeDefined();
    const rotor=sector.bands[band].find(box=>box.shape==="exhaustRotor" && box.owner===housing.owner &&
      box.y===housing.y && Math.hypot(box.x-housing.x,box.z-housing.z)<housing.d/2)!;
    expect(rotor.w).toBeLessThan(housing.w);
    expect(rotor.w).toBe(rotor.h);
    expect(rotor.angle).toBe(housing.angle);
    expect(sector.solids[band]).not.toContain(rotor);
  }
});

test("canyon foundations taper below the occupied facade",()=>{
  const sector=world.buildSector("vertical-regression",0,0,false);
  for(const name of ["canyonButtress","canyonUndercroft"]){
    expect(sector.solids[0].some(box=>box.shape===name)).toBe(true);
    expect(deckProfileContains(name,42,0,100,100,-.48,1)).toBe(false);
    expect(deckProfileContains(name,42,0,100,100,.32,1)).toBe(true);
  }
});

test("Water Collection Deck tunnels follow both road axes inside the canyon banks",()=>{
  const seed="vertical-regression",facings=new Set<number>();
  for(let cx=8;cx<=13;cx++) for(let cz=-15;cz<=-12;cz++){
    const sector=world.buildSector(seed,cx,cz,false);
    for(const liner of sector.solids[0].filter(box=>box.shape==="skylaneLiner" && Math.abs(box.y-2699.5)<1)){
      facings.add(liner.angle);
      const vertical=!liner.angle;
      const roof=sector.solids[0].find(box=>box.material===world.MAT.tower &&
        box.y-box.h/2>=liner.y+liner.h/2-2 && box.y+box.h/2>liner.y+220 &&
        Math.abs(box.x-liner.x)<box.w/2 && Math.abs(box.z-liner.z)<box.d/2 &&
        (vertical?box.w:box.d)>SIZE*.62);
      expect(roof).toBeDefined();
      for(const side of [-1,1]){
        expect(sector.solids[0].some(bank=>bank.shape && (bank.material===world.MAT.tower || bank.material===world.MAT.panel) &&
          (vertical?bank.x-liner.x:bank.z-liner.z)*side>65 &&
          Math.abs(bank.x-roof!.x)<(bank.w+roof!.w)/2-12 && Math.abs(bank.z-roof!.z)<(bank.d+roof!.d)/2-12 &&
          Math.abs(bank.y-roof!.y)<(bank.h+roof!.h)/2-20)).toBe(true);
      }
    }
  }
  expect(facings).toEqual(new Set([0,Math.PI/2]));
});

test("both Water Collection Deck wings have tunnel linings in sector 12, -10",()=>{
  for(const seed of ["vertical-regression","vertical-review","ridge-tower-fit"]){
    for(const detailed of [false,true]){
      const sector=world.buildSector(seed,12,-10,detailed);
      const liners=sector.solids[0].filter(box=>box.shape==="skylaneLiner" && box.y===2542+tunnel.center)
        .sort((a,b)=>a.x-b.x);
      expect(liners,seed).toHaveLength(2);
      const [west,east]=liners;
      expect(west.angle).toBe(Math.PI/2);
      expect(east.angle).toBe(Math.PI/2);
      expect(west.x+west.d/2).toBeLessThan(0);
      expect(east.x-east.d/2).toBeGreaterThan(0);
      expect(sector.bands[0].filter(box=>box.shape==="skylaneCollar" && box.y===west.y)).toHaveLength(4);
    }
  }
});

test("the Water Collection Deck T-junction lines both wings of the through road",()=>{
  for(const detailed of [false,true]){
    const sector=world.buildSector("vertical-review",12,-9,detailed);
    const liners=sector.solids[0].filter(box=>box.shape==="skylaneLiner" && box.y===2542+tunnel.center);
    const through=liners.filter(box=>box.angle===Math.PI/2).sort((a,b)=>a.x-b.x);
    expect(through).toHaveLength(2);
    expect(through[0].x+through[0].d/2).toBeLessThan(-80);
    expect(through[1].x-through[1].d/2).toBeGreaterThan(80);
    expect(liners.filter(box=>!box.angle)).toHaveLength(1);
    const mouths=sector.bands[0].filter(box=>box.shape==="skylaneCollar" && box.y===2542+tunnel.center);
    expect(mouths).toHaveLength(6);
    expect(mouths.every(box=>box.d<=4)).toBe(true);
  }
});

test("the through-road tunnel structure meets the deck above the Water Collection Deck",()=>{
  const section=canyonSection(0,2);
  for(const detailed of [false,true]){
    const sector=world.buildSector("vertical-review",12,-9,detailed);
    const liners=sector.solids[0].filter(box=>box.shape==="skylaneLiner" && box.y===section.y+tunnel.center &&
      box.angle===Math.PI/2);
    expect(liners).toHaveLength(2);
    for(const liner of liners){
      const cover=sector.solids[0].filter(box=>box.material===world.MAT.tower && !box.angle &&
        Math.abs(box.x-liner.x)<box.w/2 && Math.abs(box.z-liner.z)<box.d/2);
      const underside=streetHeight(liner.x,liner.z,section.top+section.ceilingDepth,section.ceilingDepth,null)-
        streetTileHeight(section.ceilingDepth)*streetDepth;
      let top=liner.y+liner.h/2;
      for(const box of cover.sort((a,b)=>(a.y-a.h/2)-(b.y-b.h/2))){
        if(box.y-box.h/2<=top+.01) top=Math.max(top,box.y+box.h/2);
      }
      expect(top).toBeGreaterThanOrEqual(underside);
    }
  }
});

test("the full-height tunnel leaves the skybridge landing approach open",()=>{
  const sector=world.buildSector("vertical-review",10,-9,true);
  const dock=sector.themeDocks.find(d=>d.band===0 && d.canyon===2)!;
  const walls=sector.solids[0].filter(box=>box.material===world.MAT.tower && !box.angle &&
    box.storey===8.4 && Math.abs(box.x)<box.w/2);
  const covers=(y: number,z: number)=>walls.some(box=>Math.abs(box.y-y)<box.h/2 && Math.abs(box.z-z)<box.d/2);
  const landing=dock.z-sector.oz;
  expect(covers(dock.y+200,landing)).toBe(true);
  for(let z=landing;z<SIZE/2-2;z+=4){
    expect(covers(dock.y+4,z)).toBe(false);
    expect(covers(dock.y+120,z)).toBe(false);
  }
});

test("themed docks have a clear walk from the dock to the lower entrance",()=>{
  for(const [seed,cx,cz,theme,band] of [
    ["vertical-regression",12,-9,"water",0],
    ["vertical-review",12,-9,"water",0],
    ["vertical-regression",-5,-3,"gardens",4],
  ] as const){
    const sector=world.buildSector(seed,cx,cz,true);
    const dock=sector.themeDocks.find(d=>d.theme===theme)!;
    const entrance=sector.deckEntrances[band].find(b=>b.id===cx+":"+cz+":"+theme && b.entryFloor===0)!;
    if(theme==="water"){
      const bridge=sector.bands[band].find(box=>box.shape==="bridgeKeel" && box.angle &&
        box.w===15 && Math.abs(box.y-dock.y)<3);
      expect(bridge).toBeUndefined();
      const door=sector.bands[band].find(box=>box.owner===entrance.owner && box.shape==="bulkheadDoor");
      expect(door).toBeDefined();
      expect(Math.abs(door!.x+sector.ox-entrance.x)).toBeLessThan(3);
      expect(door!.z+sector.oz).toBe(entrance.z);
      const side=Math.sign(entrance.x-dock.x);
      for(const [across,forward] of [[-25,48],[18,57],[40,62],[62,84]]){
        const x=dock.x-sector.ox+side*across,z=dock.z-sector.oz+forward;
        const height=dock.y+1.5;
        expect(sector.solids[band].find(box=>!box.angle && !box.owner && box.h>2 &&
          Math.abs(box.x-x)<box.w/2 && Math.abs(box.y-height)<box.h/2 && Math.abs(box.z-z)<box.d/2 &&
          footprintHit(box,x,z,0))).toBeUndefined();
        expect(sector.surfaces[band].some(box=>box.material===world.MAT.deck &&
          Math.abs(box.y+box.h/2-dock.y)<.2 && Math.abs(box.x-x)<box.w/2 && Math.abs(box.z-z)<box.d/2)).toBe(true);
      }
    }
    const pad=entrance.pad!,startZ=dock.z+(theme==="water"?dock.d/2-2:0);
    const dx=pad.x-dock.x,dz=pad.z-startZ,length=Math.hypot(dx,dz);
    const walls=sector.solids[band].filter(box=>box.owner!==entrance.owner &&
      box.y-box.h/2<dock.y+2 && box.y+box.h/2>dock.y+.38);
    for(let distance=0;distance<=length;distance++){
      const x=dock.x-sector.ox+dx*distance/length,z=startZ-sector.oz+dz*distance/length;
      const blocked=walls.find(box=>{
        const u=x-box.x,v=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
        return Math.abs(u*c-v*s)<box.w/2 && Math.abs(u*s+v*c)<box.d/2 && footprintHit(box,x,z,0);
      });
      expect(blocked,`${theme} ${seed} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeUndefined();
    }
  }
});

test.each(["vertical-review","warehouse-flight-16"])("Warehouse Deck traffic flies above the streets in sector 14, -6 (%s)",seed=>{
  const cx=14,cz=-6,band=1,y=LEVELS[band].y;
  const sector=world.buildSector(seed,cx,cz,true);
  const market=sector.entrances[band].find(entry=>entry.program==="market")!;
  const roof=sector.bands[band].find(box=>box.owner===market.owner && box.shape==="industrialShell")!;
  expect(roof).toBeDefined();
  const road=sectorRoad(seed,cx,cz,-21,groundStreetInset);
  const routes=createNetworkRoutes(seed,{x:sector.ox,y,z:sector.oz},true);
  const near=sector.solids[band].filter(box=>box.y-box.h/2<y+122 && box.y+box.h/2>y+70);
  let samplesInSector=0;
  for(const {samples} of routes) for(let i=0;i<samples.length;i+=9){
    const x=samples[i]-sector.ox,h=samples[i+1],z=samples[i+2]-sector.oz;
    if(Math.abs(x)>=SIZE/2 || Math.abs(z)>=SIZE/2) continue;
    samplesInSector++;
    const across=road.branch.length?Math.min(Math.abs(x-road.center.x),Math.abs(z-road.center.z)):
      Math.abs(x-road.center.x);
    expect(across).toBeLessThan(16);
    expect(h).toBeGreaterThan(roof.y+roof.h/2);
    expect(h).toBeLessThan(y+122);
    const hit=near.find(box=>{
      const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
      const u=dx*c-dz*s,v=dx*s+dz*c;
      return Math.abs(h-box.y)<box.h/2+.7 && Math.abs(u)<box.w/2+1.4 && Math.abs(v)<box.d/2+1.4 &&
        footprintHit(box,x,z,1.4) && deckProfileContains(box.shape,u,v,box.w,box.d,(h+.7-box.y)/box.h,1.4,(h-.7-box.y)/box.h);
    });
    expect(hit,seed+" at "+[x,h,z].join(", ")).toBeUndefined();
  }
  expect(samplesInSector).toBeGreaterThan(40);
});

test.each([[11,0],[12,0],[11,-1]])("Warehouse Deck junction at %i, %i has open air above its flight lanes",(cx,cz)=>{
  const seed="vertical-regression",band=1,y=LEVELS[band].y;
  const {center}=sectorRoad(seed,cx,cz,-21,groundStreetInset);
  const {bottom,turnRadius}=STREET_SKYLANES;
  const routes=createNetworkRoutes(seed,{x:cx*SIZE,y,z:cz*SIZE},true);
  for(const detailed of [false,true]){
    const {ox,oz,solids}=world.buildSector(seed,cx,cz,detailed);
    const overhead=solids[band].filter(box=>box.y-box.h/2<y+370 && box.y+box.h/2>y+bottom);
    let samplesAtJunction=0;
    for(const {samples} of routes){
      for(let i=0;i<samples.length;i+=3){
        const x=samples[i]-ox,z=samples[i+2]-oz;
        if(Math.abs(x-center.x)>turnRadius || Math.abs(z-center.z)>turnRadius) continue;
        samplesAtJunction++;
        const blocked=overhead.some(box=>{
          if(box.y+box.h/2<=samples[i+1] || !footprintHit(box,x,z,0)) return false;
          const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
          return Math.abs(dx*c-dz*s)<box.w/2 && Math.abs(dx*s+dz*c)<box.d/2;
        });
        expect(blocked,`obstruction above ${x.toFixed(1)}, ${z.toFixed(1)} in ${detailed?"detailed":"coarse"} geometry`).toBe(false);
      }
    }
    expect(samplesAtJunction).toBeGreaterThan(30);
  }
});

test("live skylanes clear both tunnel portals and the chamfered lining",()=>{
  const y=2542;
  for(const [seed,cx,cz] of [["vertical-regression",9,-13],["vertical-regression",11,-12],["vertical-review",12,-9]] as const){
    const detailed=world.buildSector(seed,cx,cz,true),coarse=world.buildSector(seed,cx,cz,false);
    const liner=detailed.solids[0].find(box=>box.shape==="skylaneLiner" && box.y===y+tunnel.center &&
      (seed!=="vertical-review" || box.angle===Math.PI/2 && box.x>0))!;
    expect(liner).toBeDefined();
    expect(coarse.solids[0]).toContainEqual(liner);
    const mouths=detailed.bands[0].filter(box=>box.shape==="skylaneCollar" && box.y===liner.y &&
      Math.hypot(box.x-liner.x,box.z-liner.z)<=liner.d/2+.001);
    expect(mouths).toHaveLength(2);
    for(const mouth of mouths){
      expect(coarse.bands[0]).toContainEqual(mouth);
      expect(Math.hypot(mouth.x-liner.x,mouth.z-liner.z)).toBeCloseTo(liner.d/2);
    }
    const contains=(box: WorldBox,x: number,h: number,z: number)=>{
      if(Math.abs(h-box.y)>=box.h/2+1.5 || !footprintHit(box,x,z,2)) return false;
      const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
      const across=dx*c-dz*s,forward=dx*s+dz*c;
      return Math.abs(across)<box.w/2+2 && Math.abs(forward)<box.d/2+2 &&
        deckProfileContains(box.shape,across,forward,box.w,box.d,(h+1.5-box.y)/box.h,2,(h-1.5-box.y)/box.h);
    };
    const near=detailed.solids[0].filter(box=>Math.abs(box.y-liner.y)<box.h/2+90);
    let passing=0;
    for(const {samples} of createSkylaneRoutes(seed,{x:detailed.ox,y,z:detailed.oz})){
      for(let i=0;i<samples.length;i+=9){
        const x=samples[i]-detailed.ox,h=samples[i+1],z=samples[i+2]-detailed.oz;
        const across=liner.angle?z-liner.z:x-liner.x,along=liner.angle?x-liner.x:z-liner.z;
        if(Math.abs(across)>45 || Math.abs(along)>liner.d/2+4) continue;
        expect(near.some(box=>contains(box,x,h,z))).toBe(false);
        passing++;
      }
    }
    expect(passing).toBeGreaterThan(30);
    expect(deckProfileContains(liner.shape,tunnel.openingWidth/2-1,0,liner.w,liner.d,.43,0)).toBe(true);
    expect(deckProfileContains(liner.shape,0,0,liner.w,liner.d,0,0)).toBe(false);
  }
});

test.each([[0,0],[1,0],[2,0]])("every named deck has a walkable street at %i,%i",(cx,cz)=>{
  const seed="vertical-regression";
  const sector=world.buildSector(seed,cx,cz,true),coarse=world.buildSector(seed,cx,cz,false);
  const decks=LEVELS.map((_,band)=>intermediateDecks(seed,cx,cz,band));
  for(const theme of world.THEMED_LEVELS){
    if(decks[theme.band][theme.index].atrium) continue;
    const dock=sector.themeDocks.find(d=>d.theme===theme.id);
    expect(dock,theme.title).toBeDefined();
    expect(coarse.themeDocks.find(d=>d.theme===theme.id),theme.title).toEqual(dock);
    const streets=sector.districtStreets.filter(s=>s.program===theme.id);
    const entrance=streets.find(s=>Math.abs(s.a.y+LEVELS[theme.band].y-dock!.y)<.12 && [s.a,s.b].some(p=>
      Math.abs(p.x)<4 && Math.abs(Math.abs(p.z-dock!.z+sector.oz)-dock!.d/2)<2));
    expect(entrance,theme.title).toBeDefined();
    for(const {a,b} of streets.filter(s=>s.a.y===entrance?.a.y)){
      const samples=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/2);
      for(let i=0;i<samples;i++){
        const f=i/samples,x=world.lerp(a.x,b.x,f),z=world.lerp(a.z,b.z,f),y=LEVELS[theme.band].y+a.y;
        const covers=(box: WorldBox)=>{
          const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
          return Math.abs(dx*c-dz*s)<box.w/2 && Math.abs(dx*s+dz*c)<box.d/2 && footprintHit(box,x,z,0);
        };
        expect(sector.surfaces[theme.band].some(box=>Math.abs(box.y+box.h/2-y)<.15 && covers(box)),theme.title).toBe(true);
        expect(sector.solids[theme.band].some(box=>box.y-box.h/2<y+1.6 && box.y+box.h/2>y+.4 && covers(box)),theme.title).toBe(false);
      }
    }
  }
});

test("Old Street turns into the next sector and continues in its new direction",()=>{
  const seed="vertical-regression";
  const home=world.buildSector(seed,0,0,true),west=world.buildSector(seed,-1,0,true);
  const dock=home.themeDocks.find(d=>d.theme==="buried")!;
  const street=(sector: typeof home)=>sector.districtStreets.filter(s=>s.program==="buried" && Math.abs(s.a.y-dock.y)<.12);
  const out=street(home).find(({a,b})=>a.x<0 && b.x===-SIZE/2 && a.z===b.z)!;
  expect(out).toBeDefined();
  const incoming=street(home).find(({a,b})=>a.x===out.a.x && b.x===out.a.x && a.z===-SIZE/2 && b.z===out.a.z);
  expect(incoming).toBeDefined();
  const north=world.buildSector(seed,0,-1,true);
  expect(street(north).some(({a,b})=>a.x===out.a.x && b.x===out.a.x && b.z===SIZE/2)).toBe(true);
  const next=street(west).filter(({a,b})=>a.z===out.b.z && b.z===out.b.z);
  expect(next.some(({a,b})=>a.x===-SIZE/2 && b.x===0)).toBe(true);
  expect(next.some(({a,b})=>a.x===0 && b.x===SIZE/2)).toBe(true);
});

test("Old Street has a T-junction with a through branch into the next sector",()=>{
  const seed="vertical-regression",cx=-3,cz=0,x=108,z=88;
  const streets=(sector: ReturnType<typeof world.buildSector>)=>sector.districtStreets
    .filter(street=>street.program==="buried" && Math.abs(street.a.y-438.185)<.015);
  const local=streets(world.buildSector(seed,cx,cz,true));
  const next=streets(world.buildSector(seed,cx,cz-1,true));
  expect(local.some(({a,b})=>a.z===z && b.z===z && Math.min(a.x,b.x)<x && Math.max(a.x,b.x)>x)).toBe(true);
  expect(local.some(({a,b})=>a.x===x && b.x===x && a.z===-SIZE/2 && b.z===z)).toBe(true);
  expect(local.some(({a,b})=>a.x===x && b.x===x && Math.max(a.z,b.z)>z)).toBe(false);
  expect(next.some(({a,b})=>a.x===x && b.x===x && Math.max(a.z,b.z)===SIZE/2)).toBe(true);
});

test("some flight road corners meet a building facade and others open into a plaza",()=>{
  const seed="vertical-regression",y=430+186,z=88-65;
  const blocked=(cx: number,cz: number)=>world.buildSector(seed,cx,cz,true).solids[0].some(box=>
    Math.abs(box.x)<box.w/2 && Math.abs(box.y-y)<box.h/2 && Math.abs(box.z-z)<box.d/2 && footprintHit(box,0,z,0));
  expect(blocked(-4,-4)).toBe(true);
  expect(blocked(0,-4)).toBe(false);
});

test("air traffic uses both the through road and the T-junction branch",()=>{
  const y=430,throughX=-4*SIZE,branchX=-3*SIZE,z=-2*SIZE;
  const routes=createSkylaneRoutes("vertical-regression",{x:branchX,y,z:0});
  const passes=(link: number)=>routes.filter(({samples})=>{
    for(let i=0;i<samples.length;i+=3){
      if(Math.abs(samples[i]-link)<32 && Math.abs(samples[i+2]-z)<2) return true;
    }
    return false;
  });
  expect(passes(throughX).length).toBeGreaterThan(0);
  expect(passes(branchX).length).toBeGreaterThan(0);
  const sector=world.buildSector("vertical-regression",-3,0,true);
  const blocked=(x: number,z: number)=>sector.solids[0].some(box=>
    Math.abs(box.x-x)<box.w/2 && Math.abs(box.y-(y+186))<box.h/2 && Math.abs(box.z-z)<box.d/2 && footprintHit(box,x,z,0));
  expect(blocked(0,153)).toBe(true);
  for(const [x,z] of [[-90,88],[90,88],[0,20]]) expect(blocked(x,z)).toBe(false);
});

test("cross-sector streets leave the main shaft open",()=>{
  const sector=world.buildSector("vertical-regression",0,0,true);
  for(const band of [1,2,3]){
    const x=20,z=-122,y=LEVELS[band].y+.8;
    expect(sector.solids[band].some(box=>box.y-box.h/2<y && box.y+box.h/2>y &&
      Math.abs(box.x-x)<box.w/2 && Math.abs(box.z-z)<box.d/2 && footprintHit(box,x,z,0))).toBe(false);
  }
});

test("cross-sector streets pass under a continuous monorail bed",()=>{
  const sector=world.buildSector("vertical-regression",0,-1,true);
  for(const band of [0,1,2]){
    expect(sector.solids[band].some(box=>box.w===SIZE && box.x===0 && box.z===RAIL_Z &&
      Math.abs(box.y-(LEVELS[band].y+RAIL_Y-2))<.001)).toBe(true);
  }
});

test("a canyon skylane leaves a corner sector through the adjacent edge",()=>{
  const seed="vertical-regression",y=LEVELS[0].y+intermediateDecks(seed,0,0,0)[0].y;
  const routes=createSkylaneRoutes(seed,{x:0,z:0,y});
  expect(routes.some(({samples})=>{
    let northEdge=false,westEdge=false;
    for(let i=0;i<samples.length;i+=3){
      const x=samples[i],z=samples[i+2];
      if(Math.abs(x)<44 && Math.abs(z+SIZE/2)<2) northEdge=true;
      if(Math.abs(x+SIZE/2)<2 && Math.abs(z-88)<44) westEdge=true;
    }
    return northEdge && westEdge;
  })).toBe(true);
});

test("the archive wing ends the old sightline across the Old Street corner",()=>{
  const sector=world.buildSector("vertical-regression",0,0,true);
  const dock=sector.themeDocks.find(item=>item.theme==="buried")!;
  expect(sector.solids[0].some(box=>box.h>30 && Math.abs(box.x)<box.w/2 &&
    box.z-box.d/2>88 && box.z-box.d/2<113 && box.y-box.h/2<dock.y+2 &&
    box.y+box.h/2>dock.y+20)).toBe(true);
});

test("canyon traffic stays smooth through the network turns",()=>{
  const routes=createSkylaneRoutes("vertical-regression",{x:0,z:0,y:430});
  let sharpest=1;
  for(const {samples} of routes){
    for(let i=6;i<samples.length;i+=3){
      const dx=samples[i]-samples[i-3],dz=samples[i+2]-samples[i-1];
      const px=samples[i-3]-samples[i-6],pz=samples[i-1]-samples[i-4];
      sharpest=Math.min(sharpest,(dx*px+dz*pz)/(Math.hypot(dx,dz)*Math.hypot(px,pz)));
    }
  }
  expect(sharpest).toBeGreaterThan(.95);
  expect(sharpest).toBeLessThan(.9999);
});

test("the Water Collection Deck has a four-way junction at sector 10, -13",()=>{
  for(const seed of ["vertical-regression","vertical-review","ridge-tower-fit"]){
    const sector=world.buildSector(seed,10,-13,true);
    const street=sector.districtStreets.filter(s=>s.program==="water");
    const edges=new Set(street.flatMap(({a,b})=>[a,b]).flatMap(({x,z})=>
      [x===-SIZE/2?"west":"",x===SIZE/2?"east":"",z===-SIZE/2?"north":"",z===SIZE/2?"south":""].filter(Boolean)));
    expect([...edges].sort()).toEqual(["east","north","south","west"]);
    const z=-21,y=2542+186;
    for(const [x,pz] of [[-170,z],[170,z],[0,-185],[0,185]]){
      const blocked=sector.solids[0].some(box=>{
        if(Math.abs(box.y-y)>=box.h/2 || !footprintHit(box,x,pz,0)) return false;
        const dx=x-box.x,dz=pz-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
        const across=dx*c-dz*s,forward=dx*s+dz*c;
        return Math.abs(across)<box.w/2 && Math.abs(forward)<box.d/2 &&
          deckProfileContains(box.shape,across,forward,box.w,box.d,(y-box.y)/box.h,0);
      });
      expect(blocked).toBe(false);
    }
  }
});

test("Water Collection Deck traffic can cross from one district into the next",()=>{
  const routes=createSkylaneRoutes("vertical-regression",{x:10*SIZE,y:2542,z:-13*SIZE});
  expect(routes.some(({samples,open})=>{
    if(!open) return false;
    const row=-13*SIZE-21;
    let west=false,east=false;
    for(let i=0;i<samples.length;i+=3){
      if(Math.abs(samples[i+2]-row)>40) continue;
      if(samples[i]<10*SIZE-220) west=true;
      if(samples[i]>11*SIZE) east=true;
    }
    return west && east;
  })).toBe(true);
});

test("a T-junction and a wall turn sit next to the Water Collection Deck crossing",()=>{
  for(const seed of ["vertical-regression","vertical-review","ridge-tower-fit"]){
    expect(streetExits(seed,10,-14).filter(Boolean)).toHaveLength(3);
    const road=sectorRoad(seed,11,-14,-21);
    expect(road.primary).toHaveLength(3);
    const z=road.center.z+Math.sign(road.center.z-road.primary[0].z)*65,y=2542+186;
    const corner=world.buildSector(seed,11,-14,true);
    expect(corner.solids[0].some(box=>Math.abs(box.x)<box.w/2 && Math.abs(box.y-y)<box.h/2 &&
      Math.abs(box.z-z)<box.d/2 && footprintHit(box,0,z,0))).toBe(true);
  }
});

test("Water Collection Deck road walls reach the deck below the flight lanes",()=>{
  for(const [seed,cz] of [["vertical-review",-13],["vertical-regression",-14]] as const){
    const deck=2542;
    for(const detailed of [false,true]){
      const sector=world.buildSector(seed,11,cz,detailed);
      const {depth}=intermediateDecks(seed,11,cz,0)[2];
      for(const z of [-80,-100,-160]) for(const x of [-122,-60,0,60,122]){
        const floor=streetHeight(x,z,deck,depth,sector.shaft);
        for(const y of [floor+.6,(floor+deck)/2,deck+1,deck+76,deck+100]){
          const wall=sector.solids[0].some(box=>box.material===world.MAT.tower &&
            Math.abs(box.x-x)<box.w/2 && Math.abs(box.y-y)<box.h/2 && Math.abs(box.z-z)<box.d/2 &&
            footprintHit(box,x,z,0));
          expect(wall,seed+" at "+[x,y,z].join(", ")).toBe(true);
        }
      }
    }
  }
});

test("the Water Collection Deck street wall also reaches the sloped floor",()=>{
  const seed="vertical-regression",cx=11,cz=-14,deck=2542;
  const sector=world.buildSector(seed,cx,cz,true);
  const {depth}=intermediateDecks(seed,cx,cz,0)[2];
  const z=-36,x=50,y=streetHeight(x,z,deck,depth,sector.shaft)+2;
  expect(sector.solids[0].some(box=>box.material===world.MAT.tower &&
    Math.abs(box.x-x)<box.w/2 && Math.abs(box.y-y)<box.h/2 && Math.abs(box.z-z)<box.d/2 &&
    footprintHit(box,x,z,0))).toBe(true);
});

test("the Water Collection Deck clips facade lights at the flight road",()=>{
  const sector=world.buildSector("vertical-regression",9,-5,true);
  const lights=sector.bands[0].filter(box=>box.material===world.MAT.light && box.color===0x84e7d5 &&
    box.y>2690 && box.y<2740 && box.d>10);
  expect(lights.length).toBeGreaterThan(0);
  expect(lights.every(box=>box.z+box.d/2<=-77+.001 || box.z-box.d/2>=35-.001)).toBe(true);
});

test("walls cut by the Water Collection Deck flight road have separate faces",()=>{
  for(const detailed of [false,true]){
    const sector=world.buildSector("vertical-regression",9,-5,detailed);
    for(const [edge,side] of [[-77,1],[35,-1]]){
      const walls=sector.solids[0].filter(box=>!box.angle && !box.shape && box.y+box.h/2>2620 && box.y-box.h/2<2779);
      const face=(box: WorldBox)=>box.z+side*box.d/2;
      const cut=walls.filter(box=>Math.abs(face(box)-edge)<1);
      expect(cut.length).toBeGreaterThan(1);
      for(const [i,a] of cut.entries()){
        const overlapping=cut.slice(i+1).some(b=>Math.abs(face(a)-face(b))<.005 &&
          Math.abs(a.x-b.x)<(a.w+b.w)/2-1 &&
          Math.min(a.y+a.h/2,b.y+b.h/2,2779)-Math.max(a.y-a.h/2,b.y-b.h/2,2620)>1);
        expect(overlapping).toBe(false);
      }
    }
  }
});

test("the Buried City landing opens onto a bent street between large occupied buildings",()=>{
  const sector=world.buildSector("vertical-regression",0,0,true);
  const dock=sector.themeDocks.find(d=>d.theme==="buried")!;
  const workshop=sector.deckEntrances[0].find(building=>building.id.endsWith(":buried:workshop"))!;
  expect(workshop.w*workshop.d).toBeGreaterThan(10000);
  expect(workshop.floors).toBeGreaterThan(8);
  const streets=sector.districtStreets.filter(s=>s.program==="buried" && s.a.z>dock.z && s.b.z>dock.z);
  expect(streets.some(({a,b})=>Math.abs(a.x-b.x)>55 && a.z===b.z)).toBe(true);
  for(const {a,b} of streets.filter(({a,b})=>b.z>a.z && a.y-dock.y<.12)){
    for(let i=0;i<20;i++){
      const x=world.lerp(a.x,b.x,i/20),z=world.lerp(a.z,b.z,i/20),y=a.y;
      expect(sector.solids[0].some(box=>{
        if(box.shape!=="grade" || Math.abs(box.y-y)>box.h/2+2) return false;
        const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
        return Math.abs(dx*c-dz*s)<box.w/2 && Math.abs(dx*s+dz*c)<box.d/2;
      })).toBe(false);
    }
  }
  for(const side of [-1,1]){
    expect(sector.solids[0].some(box=>Math.sign(box.x)===side && box.h>65 && box.d>80 &&
      box.z-box.d/2<dock.z && box.z+box.d/2>dock.z && box.y-box.h/2<dock.y+10)).toBe(true);
  }
});

test("the observatory dock can be reached from behind a building",()=>{
  const sector=world.buildSector("review-18",4,-2,true);
  const dock=sector.themeDocks.find(d=>d.theme==="observatory")!;
  const land={x:dock.x,y:dock.y+world.landHeight,z:dock.z};
  const ship={x:1550,y:44066.94,z:-1015};
  const hit=(x: number,z: number,y: number)=>sector.solids[5].some(box=>{
    if(Math.abs(y-box.y)>=box.h/2+.72) return false;
    const dx=x-sector.ox-box.x,dz=z-sector.oz-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
    const across=dx*c-dz*s,forward=dx*s+dz*c;
    return Math.abs(across)<box.w/2+1.2 && Math.abs(forward)<box.d/2+1.2 &&
      footprintHit(box,x-sector.ox,z-sector.oz,1.2) &&
      deckProfileContains(box.shape,across,forward,box.w,box.d,(y+.72-box.y)/box.h,1.2);
  });
  expect(segmentClear(ship,land,hit)).toBe(false);
  const approach=guideToDock(ship,land,hit)!;
  expect(approach.approach).toBe(true);
  expect(segmentClear(ship,approach,hit)).toBe(true);
  expect(segmentClear(approach,land,hit)).toBe(true);
  expect(guideToDock(approach,land,hit)).toEqual(land);
});

test("lower levels have more holograms per canyon and broad two-sector complexes",()=>{
  const seed="vertical-regression";
  const {bands,solids}=world.buildSector(seed,2,0,true);
  const adDensity=(band: number)=>bands[band].filter(box=>box.material>=world.MAT.holo).length/
    intermediateDecks(seed,2,0,band).length;
  expect(adDensity(0)).toBeGreaterThan(adDensity(2));
  expect(adDensity(2)).toBeGreaterThan(adDensity(5));
  expect(solids.flat().some(box=>box.material>=world.MAT.holo)).toBe(false);
  const west=complexAt(seed,1,0,0)!,east=complexAt(seed,2,0,0)!;
  expect(west.join).toBe(1);
  expect(east.join).toBe(-1);
  expect(west.axis).toBe(east.axis);
  expect(west.width).toBe(east.width);
  expect(west.width).toBeGreaterThan(SIZE*.8);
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

test("the Ridge roof entrance is at the marked door and has a continuous approach",()=>{
  const sector=world.buildSector("vertical-review",-5,4,true);
  const entry=sector.deckEntrances[TOP].find(box=>box.id==="-5:4:6:1:-1")!;
  expect(entry).toBeDefined();
  const parts=sector.bands[TOP].filter(box=>box.owner===entry.owner);
  const door=parts.find(box=>box.shape==="bulkheadDoor")!;
  expect(door).toBeDefined();
  expect(Math.abs(door.x+sector.ox-entry.x)).toBeLessThan(1.2);
  expect(entry.entryFloor).toBe(entry.floors-1);
  const pad=entry.pad!,side=-Math.sign(Math.sin(entry.heading));
  const surfaces=sector.surfaces[TOP].filter(box=>box.owner===entry.owner && Math.abs(box.y+box.h/2-entry.y)<.2);
  for(let distance=0;distance<=Math.abs(entry.x-pad.x);distance+=.25){
    const x=pad.x-sector.ox+side*distance;
    expect(surfaces.some(box=>Math.abs(box.x-x)<box.w/2 && Math.abs(box.z-(entry.z-sector.oz))<box.d/2)).toBe(true);
  }
});

test("Ridge banks leave space for the towers on occupied lots",()=>{
  const sector=world.buildSector("vertical-review",-7,4,true);
  const boxes=sector.solids[TOP];
  const banks=boxes.filter(box=>!box.owner && box.storey===-5.8 && box.y>LEVELS[TOP].y);
  const lots=boxes.filter(box=>box.owner && box.h>=8 && box.y+box.h/2>LEVELS[TOP].y+4);
  expect(lots.length).toBeGreaterThan(0);
  expect(banks.length).toBeGreaterThan(0);
  for(const bank of banks) expect(lots.some(lot=>
    Math.abs(lot.x-bank.x)<(lot.w+bank.w)/2-.2 && Math.abs(lot.y-bank.y)<(lot.h+bank.h)/2-.2 &&
    Math.abs(lot.z-bank.z)<(lot.d+bank.d)/2-.2)).toBe(false);
});

test("Ridge bank towers have full footprints after reserving nearby routes",()=>{
  const sector=world.buildSector("vertical-review",-4,8,true);
  const towers=sector.solids[TOP].filter(box=>!box.owner && box.material===world.MAT.tower &&
    box.y>LEVELS[TOP].y && box.h>90);
  expect(towers.length).toBeGreaterThan(0);
  for(const tower of towers){
    expect(Math.max(tower.w,tower.d)/Math.min(tower.w,tower.d)).toBeLessThanOrEqual(2.2);
    expect(tower.h/Math.min(tower.w,tower.d)).toBeLessThanOrEqual(7);
  }
});

test("the upper Ridge pavilion meets its lower facade along the same ring",()=>{
  const sector=world.buildSector("vertical-review",-4,8,true);
  const entry=sector.entrances[TOP].find(building=>building.kind===3)!;
  expect(entry).toBeDefined();
  const parts=sector.bands[TOP].filter(box=>box.owner===entry.owner && box.storey===-5.8)
    .sort((a,b)=>a.y-b.y);
  expect(parts).toHaveLength(2);
  const [base,upper]=parts;
  expect(base.y+base.h/2).toBeCloseTo(upper.y-upper.h/2);
  const ring=(part: WorldBox,side: number)=>shapes[part.shape].points
    .filter(([,y])=>Math.abs(y-side*.5)<1e-6).map(([x,,z])=>[x*part.w,z*part.d]);
  const bottom=ring(upper,-1);
  for(const [x,z] of ring(base,1)){
    expect(bottom.some(([u,v])=>Math.hypot(u-x,v-z)<.003)).toBe(true);
  }
});

test("the Ridge tower core connects both wings without a thin facade slab",()=>{
  const sector=world.buildSector("ridge-tower-fit",-5,8,true);
  const entry=sector.entrances[TOP].find(building=>building.kind===2)!;
  expect(entry).toBeDefined();
  const parts=sector.solids[TOP].filter(box=>box.owner===entry.owner && box.storey===-5.8);
  const wings=parts.filter(box=>box.material===world.MAT.tower);
  const core=parts.find(box=>box.material===world.MAT.glasswall)!;
  expect(wings).toHaveLength(2);
  expect(core.d).toBeGreaterThan(core.w*.35);
  for(const wing of wings) expect(Math.abs(wing.z-core.z)).toBeLessThan((wing.d+core.d)/2);
});

test("Ridge Terraced Cascade tiers have matching joints",()=>{
  const sector=world.buildSector("vertical-review",-8,7,true);
  const entry=sector.entrances[TOP].find(building=>building.kind===0 && building.type===-1)!;
  expect(entry).toBeDefined();
  const parts=sector.bands[TOP].filter(box=>box.owner===entry.owner && box.storey===-5.8).sort((a,b)=>a.y-b.y);
  expect(parts).toHaveLength(3);
  const ring=(part: WorldBox,side: number)=>shapes[part.shape].points
    .filter(([,y])=>Math.abs(y-side*.5)<1e-6).map(([x,,z])=>[part.x+x*part.w,part.z+z*part.d]);
  for(let i=1;i<parts.length;i++){
    const lower=parts[i-1],upper=parts[i];
    expect(lower.y+lower.h/2).toBeCloseTo(upper.y-upper.h/2);
    const top=ring(lower,1),bottom=ring(upper,-1);
    expect(top.length).toBe(bottom.length);
    for(const [x,z] of top) expect(bottom.some(([u,v])=>Math.hypot(u-x,v-z)<.003)).toBe(true);
  }
});

test("pointed Ridge towers seat their beacons directly on the roof",()=>{
  for(const [cx,cz,kind] of [[-7,4,1],[-8,4,4]]){
    const sector=world.buildSector("vertical-review",cx,cz,true);
    const entry=sector.entrances[TOP].find(building=>building.kind===kind)!;
    expect(entry).toBeDefined();
    const parts=sector.bands[TOP].filter(box=>box.owner===entry.owner);
    const spire=parts.find(box=>box.shape==="spireCrown" && box.material===world.MAT.tower)!;
    const light=parts.filter(box=>box.material===world.MAT.light).sort((a,b)=>b.y-a.y)[0];
    expect(light.y-light.h/2).toBeCloseTo(spire.y+spire.h/2);
  }
});

test("builds the same starting sector from a saved seed", () => {
  expect(typeof world.buildSector).toBe("function");
  const sector = world.buildSector("vertical-regression", 0, 0, true);

  expect(sector.shaft).toEqual({ x: 0, z: -122, r: 76 });
  expect(sector.shuttleDock?.id).toBe("port:0:0");
  expect(sector.bands.map(band => band.length)).toEqual([2838, 4232, 5393, 5228, 5973, 4557, 1222]);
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

test("cargo terminal entry lights sit flush within the raised apron",()=>{
  const sector=world.buildSector("vertical-regression",-2,1,true);
  const terminal=sector.entrances[0].find(building=>building.type===1)!;
  const parts=sector.bands[0].filter(box=>box.owner===terminal.owner);
  const lights=parts.filter(box=>box.material===world.MAT.light && box.y<terminal.y+1);
  expect(lights).toHaveLength(2);
  for(const light of lights){
    const apron=parts.find(box=>box.material===world.MAT.grating &&
      Math.abs(box.x-light.x)+light.w/2<=box.w/2 && Math.abs(box.z-light.z)+light.d/2<=box.d/2);
    expect(apron).toBeDefined();
    const top=apron!.y+apron!.h/2;
    expect(light.y-light.h/2).toBeLessThanOrEqual(top);
    expect(light.y+light.h/2).toBeGreaterThan(top);
    expect(light.y+light.h/2-top).toBeLessThan(.03);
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
  const columns=sector.solids[0].filter(b=>b.material===world.MAT.panel && !b.owner && b.z===96 && b.d===87 &&
    Math.abs(b.x)-b.w/2>=93.49 && Math.abs(b.x)+b.w/2<=152.51 && b.y-b.h/2<y && b.y+b.h/2>y);
  for(const side of [-1,1]){
    expect(columns.filter(b=>Math.sign(b.x)===side).reduce((width,box)=>width+box.w,0)).toBeCloseTo(59);
  }
  for(const column of columns){
    const bottom=column.y-column.h/2;
    for(let i=0;i<=8;i++) for(let j=0;j<=8;j++){
      const x=column.x+column.w*(i/8-.5),z=column.z+column.d*(j/8-.5);
      expect(bottom).toBeLessThan(streetHeight(x,z,y,depth,sector.shaft));
    }
    expect(column.y+column.h/2).toBeGreaterThan(y);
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

test("the lift door teeth fit inside seven separate floor recesses",()=>{
  const door=shapes.liftDoor;
  const toothVertices=new Set(door.faces.flatMap((face,i)=>door.paint?.[i][0]===.75?face:[]));
  const down=new Vector3(0,-1,0);
  expect(toothVertices.size).toBe(56);
  for(const index of toothVertices){
    const [x,,z]=door.points[index];
    const above=new Vector3(x,.51,z*.244/.52);
    expect(hitsDeck("liftThreshold",above,down,.90)).toBe(false);
    expect(hitsDeck("liftThreshold",above,down,1.01)).toBe(true);
  }
  for(let i=-3;i<3;i++){
    const above=new Vector3((i+.5)*.39/2.96,.51,0);
    expect(hitsDeck("liftThreshold",above,down,.02)).toBe(true);
  }
  const up=new Vector3(0,1,0);
  for(let i=-3;i<=3;i++) for(const dx of [-.175,.175]) for(const z of [-.101,.101]){
    const below=new Vector3((i*.39+dx)/2.96,-.49,z/.244);
    expect(hitsDeck("liftDoor",below,up,.06)).toBe(true);
  }
});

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

test("shaft rings are round and the air between decks stays open",()=>{
  for(const [seed,cx,cz] of [["vertical-regression",0,0],["vertical-regression",-3,-1],["review-18",0,0]] as const){
    const sector=world.buildSector(seed,cx,cz,true);
    const shaft=sector.shaft!;
    const walls=sector.bands.flat().filter(box=>box.shape==="shaftWall");
    expect(walls.length).toBeGreaterThan(20);
    for(const box of walls){
      expect(box.x).toBe(shaft.x);
      expect(box.z).toBe(shaft.z);
      expect(box.w).toBe(box.d);
      expect(box.h).toBeLessThan(100);
      if(box.footprint) expect(footprintHit(box,shaft.x,shaft.z,1)).toBe(false);
    }
    const intrusions=sector.bands.flat().filter(box=>!box.shape.startsWith("shaft") &&
      Math.hypot(Math.max(0,Math.abs(box.x-shaft.x)-box.w/2),Math.max(0,Math.abs(box.z-shaft.z)-box.d/2))<shaft.r-2);
    for(const [band,level] of LEVELS.entries()){
      for(const {y,depth} of intermediateDecks(seed,cx,cz,band)){
        const bottom=level.y+y-depth-110,top=level.y+y-depth-10;
        expect(intrusions.some(box=>box.y-box.h/2<top && box.y+box.h/2>bottom)).toBe(false);
      }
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
  ["starting sector","vertical-regression",0,0,"22445cc51c96d1e029e62052e53adb09efe7422751d5482d5451b62ac829201e","92fff024d0df96538afbcdda9552f73e718d125a31a50c50d7e124e4446770a2"],
  ["ridge canyon","vertical-regression",-5,-3,"ae38639b7d6ddce273df682ca027c75f733e560795181a8e7d2d65f3cad258ba","c4f81393bd699b8d7bf77cf2e35d99af6f37784f70eb69d452565a042dd9f76b"],
  ["shaft sector","vertical-regression",-3,-1,"43167c8de1960ba073d2682ba4c8dc1a05d38ee5136fc0f8a756bb180fb2e220","119f2ae189d97746c06d1519544912e6f044059bdb1456975934a245b949ff04"],
  ["lower decks","bridge-coverage",-1,-2,"b273843971b17b87991d34f9d5aaddabafca758d71fa679198f9b954c4af527b","17c76867c7847e4f19a993586f7261a46f4f6e6bae0d3167c890d646a27ba981"],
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

test("district buildings expose occupied upper floors and follow their exterior setbacks",()=>{
  const {deckEntrances}=world.buildSector("vertical-regression",0,0,true);
  const archives=deckEntrances.flat().find(building=>building.id.endsWith(":buried:archives"))!;
  expect(archives.floors).toBe(10);
  expect(archives.section?.[0].w).toBe(132);
  expect(archives.section?.at(-1)?.w).toBeCloseTo(132*.94);
});

test("industrial and podium links have paired doors on served floors",()=>{
  const {entrances}=world.buildSector("bridge-coverage",-1,-2,true);
  const links=entrances.flat().filter(building=>building.connector);
  expect(links.some(link=>link.band<=2)).toBe(true);
  expect(links.some(link=>link.band>=3)).toBe(true);
  for(const link of links){
    expect(link.doors).toHaveLength(2);
    const targets=link.doors!.map(door=>door.link);
    expect(new Set(targets).size).toBe(2);
    for(const target of targets){
      const building=entrances[link.band].find(entry=>entry.id===target)!;
      const door=building.doors!.find(door=>door.link===link.id)!;
      expect(door.floor).toBeGreaterThanOrEqual(0);
      expect(door.floor).toBeLessThan(building.floors);
      expect(Math.abs(door.y-link.y)).toBeLessThanOrEqual(5.8);
      expect(building.section?.find(part=>door.floor<=part.until)).toBeDefined();
    }
  }
});

test("canyon transfer hall windows follow the exterior footprint",()=>{
  const {bands,deckEntrances}=world.buildSector("vertical-regression",-5,-3,true);
  const halls=deckEntrances.flat().filter(building=>building.title==="Пересадочный зал");
  expect(halls.length).toBeGreaterThan(0);
  for(const hall of halls){
    const shell=bands.flat().find(box=>box.owner===hall.owner && box.h===18.8)!;
    expect(hall.section?.at(-1)).toEqual({until:hall.floors-1,w:shell.d,d:shell.w});
  }
});

test("overlapping tower tiers leave a walkable approach to a hanging tower door",()=>{
  const sector=world.buildSector("123-456",0,2,true);
  const entry=sector.deckEntrances.flat().find(building=>building.id==="0:2:5:deck:7:-1:1:1")!;
  const pad=entry.pad!,z=entry.z-sector.oz,padding=.34;
  for(let f=0;f<=1;f+=.025){
    const x=pad.x+(entry.x-pad.x)*f-sector.ox;
    const blockers=sector.solids[entry.band].filter(box=>{
      if(entry.y+.38>=box.y+box.h/2 || entry.y+1.69<=box.y-box.h/2) return false;
      const dx=x-box.x,dz=z-box.z,c=Math.cos(box.angle),s=Math.sin(box.angle);
      return Math.abs(dx*c-dz*s)<box.w/2+padding && Math.abs(dx*s+dz*c)<box.d/2+padding && footprintHit(box,x,z,padding);
    });
    expect(blockers).toHaveLength(0);
    expect(sector.surfaces[entry.band].some(box=>box.owner===entry.owner && Math.abs(box.y+box.h/2-entry.y)<.2 &&
      Math.abs(x-box.x)<box.w/2 && Math.abs(z-box.z)<box.d/2)).toBe(true);
  }
});

test("docked canyon bridges connect both skyscrapers and the transfer hall",()=>{
  const sector=world.buildSector("vertical-regression",-5,-3,true);
  const halls=sector.deckEntrances.flat().filter(building=>building.title==="Пересадочный зал");
  expect(halls.length).toBeGreaterThan(0);
  for(const hall of halls){
    const gallery=sector.deckEntrances[hall.band].find(building=>building.id===hall.id.replace(/:hall$/,":bridge"));
    if(!gallery) continue;
    expect(hall.floors).toBe(3);
    const hallExit=hall.doors!.find(door=>door.link===gallery.id)!;
    const hallLink=gallery.doors!.find(door=>door.link===hall.id)!;
    expect([hallExit.x,hallExit.y,hallExit.z,hallExit.floor]).toEqual([hallLink.x,hallLink.y,hallLink.z,0]);
    expect(hall.y+hall.floorHeights![0]).toBeCloseTo(gallery.baseY!);
    const casing=sector.solids[hall.band].find(box=>box.owner===hall.owner && box.shape==="canyonHallUnderpass")!;
    expect(casing).toBeDefined();
    expect(casing.y-casing.h/2).toBeCloseTo(hallExit.y);
    expect([casing.w,casing.d]).toEqual([hall.d,hall.w]);
    expect(gallery.baseY).toBeCloseTo(gallery.y-6);
    const facade=sector.bands.flat().find(box=>box.owner===gallery.owner && box.shape==="canyonBridgeEntrance")!;
    expect(facade).toBeDefined();
    const route=sector.districtStreets.find(street=>street.band===hall.band && street.program==="canyon" &&
      Math.abs(street.a.y+LEVELS[hall.band].y-gallery.y)<.04)!;
    expect(route).toBeDefined();
    const pavilion=sector.solids[hall.band].filter(box=>box.owner===gallery.owner && box.y-box.h/2>=gallery.y-.03);
    expect(pavilion.length).toBeGreaterThan(0);
    for(const box of [facade,...pavilion]){
      expect(Math.max(route.a.z,route.b.z)).toBeLessThan(box.z-box.d/2-.4);
    }
    expect(gallery.section?.[0].w).toBeGreaterThan(100);
    const links=gallery.doors!.filter(door=>door.link && door.link!==hall.id);
    expect(links).toHaveLength(2);
    for(const door of links){
      const tower=sector.deckEntrances[hall.band].find(building=>building.id===door.link)!;
      const arrival=tower.doors!.find(candidate=>candidate.link===gallery.id)!;
      expect([arrival.x,arrival.y,arrival.z]).toEqual([door.x,door.y,door.z]);
      expect(Math.cos(arrival.heading!-door.heading!)).toBeCloseTo(-1);
      expect(arrival.floor).toBeGreaterThan(0);
      expect(arrival.floor).toBeLessThan(tower.floors-1);
      expect(tower.floors).toBeGreaterThan(20);
      expect(sector.solids[hall.band].some(box=>box.owner===tower.owner && box.h>100)).toBe(true);
    }
    expect(sector.surfaces[hall.band].some(box=>box.owner===gallery.owner && box.shape==="bridgeKeel" &&
      Math.abs(box.y+box.h/2-gallery.y)<.04)).toBe(true);
  }
  expect(halls.some(hall=>sector.deckEntrances[hall.band].some(building=>building.id===hall.id.replace(/:hall$/,":bridge")))).toBe(true);
});

test("every enterable canyon bridge connects both banks and keeps its trim below the windows",()=>{
  const sector=world.buildSector("vertical-regression",0,-1,true);
  const entries=sector.deckEntrances.flat();
  const galleries=entries.filter(building=>building.use==="skybridge");
  expect(galleries.some(gallery=>!entries.some(entry=>entry.id===gallery.id.replace(/:bridge$/,":hall") &&
    entry.title==="Пересадочный зал"))).toBe(true);
  for(const gallery of galleries){
    const links=gallery.doors!.filter(door=>door.link && !door.link.endsWith(":hall"));
    expect(links).toHaveLength(2);
    for(const door of links){
      const building=entries.find(entry=>entry.id===door.link)!;
      expect(building.doors?.some(other=>other.link===gallery.id && other.y===door.y)).toBe(true);
      expect(building.floors).toBeGreaterThan(20);
      expect(building.program).toBeUndefined();
    }
    const strips=sector.bands.flat().filter(box=>box.owner===gallery.owner && box.material===world.MAT.light && box.w>15 && box.d<=.28+.0001);
    expect(strips.length).toBeGreaterThan(0);
    for(const strip of strips) expect(strip.y+strip.h/2).toBeLessThan(gallery.baseY!);
  }
});
