import type { LandmarkType } from "./districts.ts";
import { MAT, SITES } from "./world.ts";
import type { AddBox, HorizontalPoint } from "./world-types.ts";

function buildLandmark(add: AddBox,type: LandmarkType,spot: HorizontalPoint,side: number,concrete: number,trim: number,detailed: boolean){
  const light=SITES[type].color;
  const glazedEntry=detailed && (type===4 || type===5);
  const addLocal: AddBox=(x,y,z,...args)=>add(spot.x+side*x,y,spot.z+z,...args);
  const pier=(x: number,z: number,width: number,height: number,depth: number,shape="")=>addLocal(x,height/2,z,width,height,depth,trim,MAT.concrete,true,false,0,shape);
  const roof=(x: number,y: number,z: number,width: number,height: number,depth: number,shape="")=>addLocal(x,y,z,width,height,depth,trim,MAT.steel,true,true,0,shape);
  const strip=(x: number,y: number,z: number,width: number,depth: number)=>addLocal(x,y,z,width,.55,depth,light,MAT.light);
  const panel=(x: number,y: number,z: number,height: number,depth: number)=>addLocal(x,y,z,.42,height,depth,0xffffff,MAT.sign+4+type);
  const floor=(x: number,z: number,w: number,d: number)=>addLocal(x,.237,z,w,.08,d,concrete,MAT.concrete,true,true);
  addLocal(0,-3.81,0,151,8,154,trim,MAT.steel,true,true,0,"",0,true);
  addLocal(0,-18,0,126,22,129,concrete,MAT.concrete,true,false,0,"flare");
  addLocal(0,.21,0,147,.04,150,type===0?0x9b8676:0x9aa9a5,MAT.deck);
  if(!glazedEntry) addLocal(-66,.25,0,19,.045,40,0x758791,MAT.grating);
  for(const z of [-19.5,19.5]){
    addLocal(-65,glazedEntry?.234:.276,z,16,.032,.36,light,MAT.light);
    if(!glazedEntry) addLocal(-72,1.57,z,.7,2.6,.7,trim,MAT.steel);
  }

  if(type===0){
    for(const z of [-71,71]){
      addLocal(0,5,z,146,10,1.7,0x6a7774,MAT.concrete,true);
      addLocal(0,13,z,143,6,1.4,0x78a4a8,MAT.glass,true);
    }
    addLocal(68,6,0,1.8,12,140,0x63767b,MAT.concrete,true);
    addLocal(-58,7.5,0,1.7,2,37,light,MAT.light);
    for(const z of [-56,0,56]){
      for(const x of [-66,-18,30,66]){
        if(z===0 && (x===-66 || !detailed)) continue;
        pier(x,z,3.8,z===0?36:24,3.8,"oct");
      }
    }
    for(const z of [-40,40]){
      roof(0,32,z,146,17,69,"civicShell");
      strip(0,26.35,z+(z<0?16:-16),141,1.8);
      addLocal(0,36,z,112,7,23,0x72838a,MAT.glasswall);
    }
    roof(0,49,0,142,23,41,"industrialShell");
    strip(0,37.18,0,131,1.4);
    panel(-72,18,0,8,29);
    for(const z of [-48,-24,24,48]){
      for(let x=-54;x<=58;x+=16){
        if(!detailed && x%32!==10) continue;
        const tint=(x+z)%3===0?0x7f635f:0x547b81;
        addLocal(x,1.21,z,8.5,2.4,4.3,tint,MAT.steel,true);
        addLocal(x,4.7,z,11,1.05,7.2,tint,MAT.steel,false,false,0,"canopy");
        if(detailed){
          addLocal(x,2.75,z,6.1,.22,1.15,0x7a979b,MAT.deck);
          strip(x,4.03,z-3.1,7.8,.4);
        }
      }
    }
    return;
  }
  if(type===5 || type===4){
    const admin=type===5;
    const h=admin?143:70;
    const pale=admin?0xa9a09a:0x858f99;
    for(const z of [-53,53]){
      addLocal(12,h*.43,z,119,h*.86,33,pale,MAT.glasswall,true,true,0,"civicShell");
      addLocal(12,h*.87,z,122,8,36,trim,MAT.steel,true,true);
      addLocal(16,h*.96,z,93,h*.22,29,pale,MAT.concrete,true,true,0,"spireCrown");
      for(const x of [-60,-44,-28,-12,4,20,36,52]){
        pier(x,z*.67,3.4,admin?24:16,3.4,"oct");
        if(detailed) strip(x,4,z*.66,1.45,1.45);
      }
    }
    const beam=admin?37:30;
    for(const z of [-36,36]) pier(36,z,13,beam,13);
    addLocal(32,beam+13,0,76,26,128,pale,MAT.concrete,true,true,0,"flare");
    addLocal(40,beam+39,0,62,29,100,trim,MAT.glasswall,true,true,0,"oct");
    roof(41,beam+60,0,62,16,94,"civicShell");
    roof(-59,18,0,14,4,110);
    for(const z of [-49,-27,27,49]) pier(-60,z,3.4,18,3.4,"oct");
    for(const z of [-23,23]){
      addLocal(-29,.24,z,42,.045,10,trim,MAT.grating);
      addLocal(-29,.69,z,33,1.36,5,0x6d807d,MAT.glass,true,true);
    }
    panel(-67,15,0,6.4,34);
    if(glazedEntry){
      addLocal(-71.9,4.268,0,18.4,8.155,6.4,0xe1dfd5,MAT.steel,
        false,false,-side*Math.PI/2,"civicPortal");
      for(const z of [-6.38,6.38]) addLocal(-71.28,3.90,z,.14,6.60,4.30,0x9bcbcf,MAT.glazing);
    }
    return;
  }
  if(type===2 || type===7){
    const terminal=type===2;
    for(const z of [-48,48]){
      for(const x of [-54,1,55]) pier(x,z,5.1,23,5.1,"oct");
      roof(0,26,z,142,11,terminal?28:41,terminal?"civicShell":"industrialShell");
      strip(0,21.6,z,129,1.6);
      floor(8,z,116,terminal?24:37);
      if(detailed){
        for(const x of [-39,-10,21,51]){
          addLocal(x,1.11,z,4,2.2,2,trim,MAT.steel,true);
          strip(x,2.53,z,3.3,1.1);
        }
        addLocal(-5,3.6,z,23,6.7,9,0xffffff,MAT.steel,false,false,Math.PI/2,terminal?"shuttle":"speeder");
      }
    }
    if(terminal){
      roof(5,44,0,119,21,56,"spireCrown");
      for(const z of [-26,26]){
        addLocal(12,30,z,100,6.8,1,0x6a8a9b,MAT.glass);
        strip(5,25,z,106,1);
      }
    }else{
      for(const z of [-28,28]){
        addLocal(17,.22,z,42,.35,22,0x6b7f84,MAT.steel,true,true);
        strip(17,.49,z+10.5,43,1.3);
      }
    }
    panel(-67,14,0,7,36);
    return;
  }
  if(type===3){
    for(const z of [-48,48]){
      for(const x of [-58,-20,22,58]){
        pier(x,z,2.7,30,2.7);
        floor(x,z*.55,11,17);
        addLocal(x,3.5,z*.55,1.3,7,1.3,0x637270,MAT.steel,false,false,0,"oct");
        addLocal(x,8.0,z*.55,8.5,7.0,9.1,0x648b6d,MAT.foliage,false,false,.35,"flare");
      }
      roof(0,33,z,140,9,35,"civicShell");
      addLocal(0,38,z,116,7,30,0x68828c,MAT.glasswall,false,false,0,"vault");
      strip(0,29.9,z,130,1.2);
    }
    for(const x of [-46,-17,18,51]) addLocal(x,.75,0,9,1.5,5,0x6e8e87,MAT.glass,true,true);
    panel(-68,14,0,6,26);
    return;
  }
  if(type===6){
    for(const z of [-48,0,48]){
      addLocal(25,34,z,39,68,34,trim,MAT.steel,true,true,0,"tank");
      addLocal(25,51,z,41,4,36,light,MAT.light,false,false,0,"oct");
      addLocal(22,79,z,17,34,14,concrete,MAT.concrete,true,false,0,"spireCrown");
      pier(-38,z,9,17,13,"oct");
      roof(-15,22,z,59,5,13);
      strip(-15,19,z,51,1.3);
    }
    panel(-62,11,0,6,31);
    return;
  }
  for(const z of [-66,66]){
    for(const x of [-61,-5,55]) pier(x,z,7,48,7,"oct");
    roof(4,51,z,137,6,16);
    strip(4,46,z,127,1.1);
    if(detailed) for(const x of [-46,-16,16,46]){
      addLocal(x,4,z*.72,9.1,7.8,10,trim,MAT.steel,true,true);
      addLocal(x+2,8.8,z*.72,6,1.9,8,0x82695d,MAT.steel);
    }
  }
  for(const x of [-47,37]){
    roof(x,43,0,13,8,139);
    strip(x,38.8,0,2,122);
    addLocal(x,33,21,9,12,12,0x82685b,MAT.steel);
  }
  roof(12,61,14,119,22,108,"industrialShell");
  panel(-67,20,0,8,34);
}

export { buildLandmark };
