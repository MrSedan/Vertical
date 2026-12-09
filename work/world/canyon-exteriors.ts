import { addExhaust } from "./ventilation.ts";
import { LEVELS, SKYLANE_TUNNEL as tunnel, TOP } from "./world-constants.ts";
import { MAT, lerp } from "./world.ts";
import type { AddBox } from "./world-types.ts";

type TunnelSite={vertical: boolean;center: number;from: number;to: number;left: number;right: number};

function buildSkylaneTunnel(add: AddBox,fit: AddBox,band: number,y: number,base: number,bridgeBase: number,roof: number,site: TunnelSite,
    accent: number,detailed: boolean){
  const level=LEVELS[band],{vertical,center,from,to,left,right}=site;
  const mid=(from+to)/2,depth=to-from,wallCenter=(left+right)/2;
  const yMid=y+tunnel.center,angle=vertical?0:Math.PI/2;
  const place=(across: number,h: number,along: number,w: number,ht: number,d: number,color: number,material: number,
      solid=false,shape="",turn=0)=>{
    fit(vertical?across:along,h,vertical?along:across,w,ht,d,color,material,solid,false,angle+turn,shape);
  };

  // Keep the upper floors continuous across both banks.
  const wing=(bottom: number,top: number)=>add(vertical?wallCenter:mid,(bottom+top)/2,vertical?mid:wallCenter,
    vertical?right-left:depth,top-bottom,vertical?depth:right-left,level.wall,MAT.tower,true,false,0,"",0,false,null,8.4);
  const ceiling=yMid+tunnel.height/2-1.5;
  wing(base,ceiling);
  // Split where the skybridge clearance begins to keep the facade below it continuous.
  wing(ceiling,bridgeBase);
  wing(bridgeBase,roof);
  place(center,yMid,mid,tunnel.width,tunnel.height,depth,0xa0b0b4,MAT.steel,true,"skylaneLiner");
  for(const [mouth,turn] of [[from,Math.PI],[to,0]]){
    place(center,yMid,mouth,140,184,4,level.metal,MAT.steel,false,"skylaneCollar",turn);
    if(!detailed) continue;
    for(const side of [-1,1]){
      place(center+side*57,y+190,mouth+(turn?-2.25:2.25),1.2,32,.5,accent,MAT.light);
      place(center+side*57,y+119,mouth+(turn?-2.25:2.25),1.2,9,.5,0xffc284,MAT.light);
    }
  }
  if(!detailed) return;
  for(const side of [-1,1]) for(const height of [117,206]){
    const x=center+side*(tunnel.openingWidth/2-.65);
    place(x,y+height,mid,1.4,5.4,depth-10,level.metal,MAT.steel);
    place(x-side*.77,y+height,mid,.35,.72,depth-12,accent,MAT.light);
  }
  for(let at=from+24;at<to-22;at+=40){
    place(center,yMid,at,tunnel.width-3,tunnel.height-3,1.8,0x9ca8ac,MAT.steel,false,"skylaneLiner");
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

export { buildSkylaneTunnel, dressCanyonFacade, tunnel };
export type { TunnelSite };
