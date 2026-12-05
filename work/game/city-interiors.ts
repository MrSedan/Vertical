import type { AddRoomBox } from "./interiors.ts";
import { MAT } from "../world/world.ts";
import type { Building } from "../world/world-types.ts";

function districtRoomHeight(program: NonNullable<Building["program"]>,floor: number){
  const heights={
    buried:[4.5,4.2,3.8],service:[16.4,8.05,4.2],repair:[15.6,8.1,4.8],
    closed:[6.5,4.8,4.1],market:[13.4,6.6,5.1],canyon:[11.0,7.3,5.4],
    housing:[7.4,4.1,4.3],diplomatic:[4.5,10.5,4.8],civic:[17.2,10.2,4.8],
    factory:[18.5,7.55,4.4]
  };
  return heights[program]?.[floor<3?floor:2];
}

function furnishCityRoom(add: AddRoomBox,w: number,d: number,h: number,building: Building,floor: number,
  wall: number,metal: number,light: number,rng: () => number){
  const X=w/2,Z=d/2;
  const program=building.program;
  const use=floor<3?floor:2;
  const deck=(x: number,z: number,w: number,d: number,color: number,height=.023)=>add(x,height,z,w,.040,d,color,MAT.deck);
  const bench=(x: number,z: number,w=4.8,d=1.86)=>add(x,.48,z,w,.96,d,0x6d7268,MAT.steel,true,"propBench");
  const box=(x: number,z: number,w: number,d: number,high: number,c: number)=>add(x,high/2,z,w,high,d,c,MAT.steel,true);
  const glow=(x: number,y: number,z: number,w: number,d: number,color=light)=>add(x,y,z,w,.16,d,color,MAT.light);
  const beam=(x: number,y: number,z: number,w: number,d: number)=>add(x,y,z,w,.62,d,metal,MAT.steel);
  const ribs=(y: number,step=12)=>{
    for(let z=-Z+7;z<Z-3;z+=step){
      beam(0,y,z,w-.3,1.35);
      glow(0,y-.40,z,Math.min(w-8,20),.31);
    }
  };
  const path=-Z*.18;
  if(program==="civic"){
    if(use===0){
      const aisle=Math.min(12,X*.80),deskX=aisle/2+4.6;
      deck(0,0,aisle,d-2,0xa99c86);
      for(const s of [-1,1]){
        for(const z of [-Z*.67,-Z*.30,Z*.16,Z*.59]){
          add(s*X*.61,h*.5,z,1.8,h,2.1,0xa1a29b,MAT.concrete,true,"oct");
        }
        const seats=s*X*.40;
        for(const z of [-Z*.22,Z*.32]){
          deck(seats,z,7.4,6.1,0x8e9b91);
          for(const row of [-1,1]){
            add(seats,.49,z+row*1.68,2.27,.98,.72,0xe0d5bf,MAT.steel,true,"marketBench",row>0?Math.PI:0);
          }
        }
        add(s*(aisle/2+1.6),.885,Z*.57,.75,1.77,.57,0xe0e2d6,MAT.steel,true,"civicTerminal",-s*Math.PI/2);
        add(s*deskX,.69,-Z*.73,6.8,1.38,2.7,0x8c9995,MAT.steel,true,"bulkhead");
        add(s*deskX,2.84,-Z*.73-1.42,3.2,1.60,.14,0xffffff,MAT.sign+9);
      }
      ribs(h-1.6,16);
    }else{
      for(const s of [-1,1]) for(const z of [-Z*.66,-Z*.24,Z*.16]){
        box(s*X*.53,z,Math.min(17,X*.56),5.7,1.22,0x647783);
        if(use===2) add(s*X*.79,1.7,z-3.8,Math.min(17,X*.37),3.4,.42,wall,MAT.concrete,true);
      }
      ribs(h-.82);
    }
  }else if(program==="housing" || program==="diplomatic" || program==="closed"){
    if(program==="closed" && use<2){
      deck(0,path,7,d*.72,0x6d746e);
      for(const s of [-1,1]){
        box(s*X*.47,-3,Math.min(X*.49,9),9,1.27,0x687983);
        add(s*4.8,2.17,-3,1.1,4.34,1.42,0x4c5c65,MAT.steel,true);
        glow(s*4.8,3.31,-3,.96,1.28,0xffcd94);
        bench(s*(X-3.5),Z*.48);
      }
      add(0,2.9,-Z+1.25,8,5.8,.72,0x45535e,MAT.steel,true);
      ribs(h-.95,8.2);
    }else{
      const elegant=program==="diplomatic";
      deck(0,0,Math.min(8,X*.5),d-.8,elegant?0x9d8c77:0x637270);
      for(const s of [-1,1]){
        for(const [i,z] of [-Z*.63,-Z*.15,Z*.38].entries()){
          const u=s*X*.57,seat=elegant?7.2:4.7;
          box(u,z,seat,2.95,.94,i%2?0x7d7774:0x6f8083);
          add(u,1.25,z-.58,seat,.61,1.52,elegant?0x978574:0x857867,MAT.deck);
          box(u-s*2.7,z+3.3,3.2,2.35,.72,0x637275);
          if(elegant){
            add(u,2.1,z-3.9,.27,4.2,.34,0x63625a,MAT.steel);
            add(u,3.97,z-3.9,1.58,.81,1.47,0xf5c38b,MAT.light,false,"vault");
          }else if(use===2){
            add(u,.97,z-4.8,4.7,1.94,1.92,0x87908a,MAT.steel,true);
            add(u,1.38,z-3.78,1.9,1.05,.12,0x536d78,MAT.glass);
          }else{
            add(u,1.57,z-4.9,Math.min(8.4,X*.49),3.12,.42,wall,MAT.concrete,true);
            glow(u,3.27,z-4.9,Math.min(6,X*.47),.3,0xecc995);
          }
        }
        bench(s*(X-2.5),-Z*.38,2,d*.27);
        if(elegant) add(s*(X-1),3.8,Z*.38,.44,7,d*.23,0x6f7184,MAT.deck);
      }
      ribs(h-.92,elegant?15:9.5);
    }
  }else if(program==="market" && building.type===27 && use===0){
    const stallX=(X+3.2)/2,stallWidth=Math.min(5.5,X-4.1);
    const waitingZ=Z*.32,serviceZ=-Z*.52;
    deck(0,0,5.6,d-1,0x7d8d8c);
    for(const s of [-1,1]) deck(s*2.85,0,.08,d-1,0xb38a5d,.037);
    for(const s of [-1,1]){
      const rows=s<0?[-.72,-.47,.30,.65]:[-.72,.66];
      for(const row of rows){
        const x=s*stallX,z=row*Z;
        const tint=[0xa1746e,0x82778c,0x84917d,0xb38d63][Math.floor(rng()*4)];
        box(x,z,stallWidth,2.7,1.14,metal);
        add(x,3.23,z,stallWidth+.55,.37,4.0,tint,MAT.steel,false,"canopy");
        for(const offset of [-1,1]) add(x+offset*(stallWidth*.5-.15),2.13,z-.96,.22,1.98,.22,metal,MAT.steel);
        glow(x,3.01,z+1.48,stallWidth-.33,.13);
      }
    }
    deck(stallX,waitingZ,Math.min(5.7,X-3.4),5.6,0x828579);
    for(const s of [-1,1]){
      add(stallX,.49,waitingZ+s*1.52,2.27,.98,.72,0xd4c0ac,MAT.steel,true,"marketBench",s>0?0:Math.PI);
    }
    add(stallX,1.10,waitingZ,.44,2.20,1.84,metal,MAT.steel,true);
    add(stallX-.25,1.67,waitingZ,.08,.74,1.48,0xffffff,MAT.sign+13);
    deck(X-2.7,serviceZ,4.2,6.4,0x727c77);
    for(const offset of [-.65,.65]){
      add(X-1.25,.845,serviceZ+offset,.83,1.69,.75,0xd3ddd8,MAT.steel,true,"marketCabinet",-Math.PI/2);
    }
    for(const offset of [-1.34,.04]){
      const tint=rng()<.5?0xc6aa8a:0xb0a398;
      add(X-3.35,.506,serviceZ+offset,1.44,1.012,1.015,tint,MAT.steel,true,"marketCargo");
    }
    ribs(h-1.56,13.3);
  }else if(program==="market" && use<2){
    deck(0,0,5,d-1,0x806e5b);
    const plaza=use===0 && w>45 && d>42;
    if(plaza){
      add(0,.047,0,w*.51,.054,Math.min(32,d*.42),0x9a8672,MAT.deck,false,"oct");
      for(const side of [-1,1]){
        const x=side*X*.32;
        add(x,.64,0,Math.min(X*.33,8),1.25,4.4,0x56747d,MAT.steel,true,"bulkhead");
        add(x,1.31,0,Math.min(X*.31,7.40),.15,3.8,0x7dabb5,MAT.glass,false,"oct");
        add(x,4.29,0,Math.min(X*.36,9),.77,5.9,0x796f63,MAT.steel,false,"civicShell");
        glow(x,3.92,0,Math.min(X*.22,5),.34);
      }
    }
    const step=w>75?12:9;
    for(const s of [-1,1]){
      const lane=X*.43;
      for(let z=-Z+9,i=0;z<Z-10;z+=step,i++){
        if(plaza?Math.abs(z)<12:z>-.9 && z<4) continue;
        const tint=[0xa1746e,0x82778c,0x84917d,0xb38d63][Math.floor(rng()*4)];
        const awning=Math.min(13,X*.5);
        box(s*lane,z,awning-1.3,5.8,1.12,metal);
        add(s*lane,3.86,z,awning,1.1,7.9,tint,MAT.steel,false,"canopy");
        glow(s*lane,3.30,z+3.55,awning-.5,.22,tint);
        for(const offset of [-2.2,2.2]) add(s*lane+offset,1.42,z,2.1,.64,2.3,tint,MAT.panel,false,"propCargo");
        add(s*(lane+awning*.51),2.1,z-1.8,.38,4.2,.39,wall,MAT.steel);
      }
    }
    ribs(h-1.56,13.3);
  }else if(program==="repair" && floor===(building.entryFloor??0)){
    const bayX=Math.min(18,X*.52),shipZ=-Z*.43,serviceZ=Z*.50;
    const annex=floor>0,shipHeight=annex?2:3.7;
    deck(0,0,8,d-1,0x61777b,.087);
    for(const s of [-1,1]){
      deck(s*4.09,0,.15,d-2,0xc0a276,.087);
      deck(s*bayX,shipZ,11.3,17.4,0x566367,.087);
      add(s*bayX,.395,shipZ,6.10,.79,3.05,0xdae2db,MAT.steel,true,"repairStand");
      add(s*bayX,.70+shipHeight/2,shipZ,annex?5.0:7.42,shipHeight,annex?8.2:12.4,
        0xb6c1bd,MAT.steel,true,annex?"speeder":"shuttle");
      deck(s*bayX,serviceZ,8.3,6.0,0x727d70,.087);
      add(s*(bayX+2.32),.845,serviceZ,.83,1.69,.75,0xd3ddd8,MAT.steel,true,"marketCabinet",-s*Math.PI/2);
      for(const offset of [-1.12,.18]){
        add(s*bayX,.506,serviceZ+offset,1.44,1.012,1.015,rng()<.5?0xc6aa8a:0xb0a398,MAT.steel,true,"marketCargo");
      }
    }
    ribs(h-1.1,13.2);
  }else if(program==="repair" || program==="factory" || program==="service" || program==="market"){
    deck(0,0,Math.min(11,X*.58),d-1,0x677a80);
    for(const s of [-1,1]){
      deck(s*Math.min(6,X*.24),0,.29,d-2,0xc0a276);
      for(let z=-Z+8;z<Z-11;z+=w>70?17:13){
        const x=s*X*.62,width=Math.min(16,X*.58);
        if(use===0 && program==="service"){
          add(x,3.35,z,width,6.7,Math.min(11,Z*.28),0x526e72,MAT.steel,true,"tank");
          glow(x,6.75,z,width*.68,2.4,0x96dacd);
        }else if(use===0 && program==="factory"){
          add(x,3.7,z,width,7.4,10.4,0x566369,MAT.panel,true,"oct");
          glow(x,5.7,z+5.33,width*.68,.48,0xe8a16c);
          add(x,9.3,z,width*.51,3.8,4.1,0x60757b,MAT.steel,false,"propRibs");
        }else{
          add(x,1.13,z,width*.85,2.26,5.8,0x777b73,MAT.steel,true,use===1?"propCargo":"");
          if(program!=="market") add(x,2.72,z,width*.57,1.0,2.8,0x63848a,MAT.glass);
        }
      }
      if(use===0 && h>12){
        beam(s*X*.57,h-2.02,0,2.1,d-.5);
      }
    }
    ribs(h-1.1,13.2);
  }else if(program==="canyon"){
    deck(0,0,9,d-2,0x68828d);
    for(const s of [-1,1]){
      for(const z of [-Z*.65,-Z*.20,Z*.25]){
        bench(s*X*.64,z,Math.min(13,X*.53),2.25);
        if(use!==1) add(s*(X-1.25),3.5,z,.34,1.45,5.9,0xffffff,MAT.sign+6);
      }
      glow(s*X*.68,h-1.15,0,1.3,d-5);
    }
    ribs(h-.91,15);
  }else{
    deck(0,0,8,d-3,0x75645b);
    for(const s of [-1,1]) for(const z of [-Z*.57,-Z*.16,Z*.31]){
      box(s*X*.63,z,3.9,6.15,.84,0x6f6256);
      add(s*(X*.63+.51),1.28,z-1.28,2.3,.88,2.47,0x837965,MAT.steel,false,"propCargo");
    }
    ribs(h-.86,9.7);
  }
}

export { districtRoomHeight, furnishCityRoom };
