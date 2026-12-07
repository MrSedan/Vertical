import { addExhaust } from "./ventilation.ts";
import { LEVELS, TOP } from "./world-constants.ts";
import { MAT, lerp } from "./world.ts";
import type { AddBox } from "./world-types.ts";

const tunnel = { width: 144, height: 192, center: 157, length: 76, openingWidth: 116, openingHeight: 172 };

function skylaneBuildingBounds(band: number,span: number){
  return {halfWidth:lerp(89,114,1-band/TOP),roof:span*.60};
}

function buildSkylaneBuilding(add: AddBox, band: number, y: number, z: number, span: number, detailed: boolean){
  const level=LEVELS[band],center=y+tunnel.center;
  const {halfWidth,roof}=skylaneBuildingBounds(band,span);
  const halfOpening=tunnel.openingWidth/2;
  const slab=(tunnel.height-tunnel.openingHeight)/2;
  const plinth=center-tunnel.height/2;
  const lintel=center+tunnel.height/2;
  const shoulder=y+roof*.81;
  const wall=(x: number,bottom: number,top: number,atZ: number,w: number,d: number,shape: string,color: number)=>{
    add(x,(top+bottom)/2,atZ,w,top-bottom,d,color,MAT.tower,true,false,0,shape,0,false,null,8.4);
  };

  // Two continuous service cores support the occupied floors above the air corridor.
  for(const side of [-1,1]){
    const core=side*(halfOpening+halfWidth)/2;
    const w=halfWidth-halfOpening;
    wall(core,y-.6,lintel+1,z,w,tunnel.length,"",level.wall);
    wall(side*(halfWidth-9),y-.6,plinth+1,z,32,tunnel.length+5,"ridgeCascadeBase",level.metal);
    const rise=side===Math.sign(z)?1:.78;
    const upper=lintel+(shoulder-lintel)*rise;
    wall(core,lintel,upper,z,w,tunnel.length-5,"ridgeCascadeShoulder",level.metal);
  }

  add(0,plinth+slab/2,z,tunnel.width,slab,tunnel.length,level.metal,MAT.steel,true);
  add(0,lintel-slab/2,z,tunnel.width,slab,tunnel.length,level.metal,MAT.steel,true);
  wall(0,lintel,shoulder,z,halfOpening*2+10,tunnel.length-9,"",level.wall);
  wall(Math.sign(z)*11,shoulder,y+roof-15,z,halfWidth*1.35,tunnel.length*.78,"ridgeCascadeUpper",level.metal);
  wall(Math.sign(z)*19,y+roof-15,y+roof,z,halfWidth*.89,tunnel.length*.52,"ridgePavilionUpper",level.wall);

  for(const end of [-1,1]){
    const mouth=z+end*tunnel.length/2;
    add(0,lintel+6,mouth,halfWidth*1.94,3.8,5.6,level.metal,MAT.steel);
    add(0,lintel+5.7,mouth+end*2.88,halfWidth*1.82,.33,.23,level.light,MAT.light);
    const lobby=z+end*(tunnel.length-9)/2;
    add(0,lintel+31,lobby+end*.36,halfOpening*1.65,14,.80,0x7f9ca0,MAT.glasswall);
    if(!detailed) continue;
    add(0,lintel+24,lobby+end*.82,halfOpening*1.61,.39,.45,0xffcb96,MAT.light);
    for(const side of [-1,1]){
      const x=side*(halfWidth-13);
      const diameter=Math.min(25,(halfWidth-halfOpening)*.70);
      addExhaust(add,x,center+22,mouth+end*1.4,diameter,6,end<0?Math.PI:0);
      add(x,center-21,mouth+end*.54,diameter*.64,42,3.4,0xa0aaa6,MAT.steel,false,false,
        end<0?Math.PI:0,"condensateManifold");
    }
    const crown=shoulder+3.4;
    add(Math.sign(z)*11,crown,z+end*tunnel.length*.389,halfWidth*1.24,.55,.72,level.light,MAT.light);
  }

  // The mezzanine carries service ducts between two independent traffic decks.
  add(0,y+128,z,tunnel.openingWidth,12,tunnel.length-1,0x555f60,MAT.panel,true);
  for(const side of [-1,1]){
    const mouth=z+side*tunnel.length/2;
    add(0,y+128,mouth,116,10,7,0x796c59,MAT.steel);
    add(0,y+132,mouth+side*3.55,111,.55,.23,0xffbb79,MAT.light);
    add(0,y+124,mouth+side*3.55,111,.45,.23,0xffa471,MAT.light);
    if(band<=2 && detailed){
      add(0,y+128,mouth+side*4,24,7,.08,0xffffff,MAT.holo+((band+Math.round(Math.abs(z)))%8));
    }
  }
  for(const offset of [-.5,0,.5]){
    if(!detailed && offset===0) continue;
    const rib=z+tunnel.length*offset;
    add(0,center,rib,tunnel.width,tunnel.height,6,0xc0c7c1,MAT.steel,false,false,0,"skylaneCollar");
    if(detailed) for(const side of [-1,1]){
      add(side*55,y+96,rib,.72,22,.58,0xffad6a,MAT.light);
      add(side*55,y+197,rib,.72,50,.58,0x79d5e0,MAT.light);
      for(const x of [19,40]){
        add(side*x,y+74,rib,9,.22,1.6,0xffba77,MAT.light);
        add(side*x,y+240,rib,9,.22,1.6,0x79d5e0,MAT.light);
      }
    }
  }
}

function dressCanyonFacade(add: AddBox, band: number, side: number, face: number, y: number, span: number,
    z: number, length: number, random: () => number){
  const depth=1-band/TOP,angle=-side*Math.PI/2;
  const point=side*face;
  const exhaust=lerp(11,28,depth);
  const equipmentZ=z-length*.27;
  if(random()<.45+depth*.45){
    addExhaust(add,point-side*2.7,y+span*.43,equipmentZ,exhaust,7,angle);
    if(depth>.65){
      addExhaust(add,point-side*2.45,y+span*.43,equipmentZ+exhaust*.92,exhaust*.69,6.4,angle);
    }
  }
  if(random()<.67){
    const pipeZ=z+length*.32;
    add(point-side*.75,y+span*.515,pipeZ,15,span*.22,5.2,0xb4bab2,MAT.steel,false,false,angle,"condensateManifold");
    add(point-side*2,y+span*.515,pipeZ-10,15,17,5.7,0xb9a997,MAT.steel,false,false,angle,"maintenanceGondola");
  }

  const adCount=Math.floor(.15+depth*2.4+random());
  for(let i=0;i<adCount;i++){
    const width=Math.min(length*.46,lerp(19,38,random()));
    const at=z+length*(i===0?.12:-.24)+lerp(-4,4,random());
    const height=width/2;
    const base=y+span*(.61+i*.035)+lerp(-6,6,random());
    const offset=side*(4+i*2);
    add(point-offset,base,at,width*.72,2.1,7,0xd1dde0,MAT.steel,false,false,angle,"holoProjector");
    add(point-offset,base+1.9,at,width*.55,.18,.21,0x82eafc,MAT.light,false,false,angle);
    add(point-offset,base+height*.56+2,at,width,height,.08,0xffffff,MAT.holo+Math.floor(random()*8),
      false,false,angle);
  }
}

export { buildSkylaneBuilding, dressCanyonFacade, skylaneBuildingBounds, tunnel };
