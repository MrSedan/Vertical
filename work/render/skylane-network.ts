import { LineCurve,QuadraticBezierCurve,Vector2 } from "three/webgpu";
import { groundStreetInset,horizontalArterial,namedStreetZ,sectorRoad,streetDirections,streetExits,verticalArterial } from "../world/layout.ts";
import { canyonTheme } from "../world/structure.ts";
import { SIZE,SKYLANE_HEIGHTS,STREET_SKYLANES } from "../world/world-constants.ts";
import type { Position } from "../world/world-types.ts";
import { chunkCoord,randomFor } from "../world/world.ts";

const districtSize=4,margin=3,windowSize=districtSize+2*margin;
const opposite=(direction: number)=>(direction+2)%4;

type Skylane={length: number;samples: Float64Array;open?: boolean};
type Section={curve: LineCurve|QuadraticBezierCurve;grade: number;end: number};

function skylaneAnchor(coordinate: number){
  return Math.floor(chunkCoord(coordinate)/districtSize)*districtSize*SIZE;
}

function createNetworkRoutes(seed: string,anchor: Position,street=false){
  const west=chunkCoord(skylaneAnchor(anchor.x))-margin,north=chunkCoord(skylaneAnchor(anchor.z))-margin;
  const roadZ=namedStreetZ(street?undefined:canyonTheme(anchor.y)?.id);
  const junctionRadius=street?STREET_SKYLANES.turnRadius:84,laneOffset=street?STREET_SKYLANES.laneOffset:17;
  const laneHeights=street?STREET_SKYLANES.heights:[SKYLANE_HEIGHTS[1],SKYLANE_HEIGHTS[2]];
  const routes: Skylane[]=[];
  const point=new Vector2();

  for(const [level,height] of laneHeights.entries()){
    const nodes=Array.from({length:windowSize**2},(_,index)=>{
      const x=index%windowSize,z=Math.floor(index/windowSize),cx=west+x,cz=north+z;
      const exits=streetExits(seed,cx,cz).flatMap((open,dir)=>open?[dir]:[]);
      let shift=1;
      if(exits.length===4) shift=level===0 || randomFor(seed,cx,cz,"skylane-junction")()<.65?2:3;
      if(exits.length===3){
        const along=horizontalArterial(cz) && exits.includes(1) && exits.includes(3)?3:
          verticalArterial(cx) && exits.includes(0) && exits.includes(2)?0:null;
        if(along!==null){
          const from=level===0?along:opposite(along);
          shift=(exits.indexOf(opposite(from))-exits.indexOf(from)+3)%3;
        }else if(level===1){
          shift=2;
        }
      }
      const streetX=street?sectorRoad(seed,cx,cz,roadZ,groundStreetInset).center.x:0;
      return {x,z,exits,shift,center:new Vector2(cx*SIZE+streetX,cz*SIZE+roadZ)};
    });
    const adjacent=(index: number,dir: number)=>{
      const {x,z}=nodes[index],step=streetDirections[dir],nx=x+step.x,nz=z+step.z;
      return nx>=0 && nx<windowSize && nz>=0 && nz<windowSize?nz*windowSize+nx:-1;
    };
    const position=(center: Vector2,dir: number,distance: number,offset: number)=>{
      const {x,z}=streetDirections[dir];
      return new Vector2(center.x+x*distance+z*offset,center.y+z*distance-x*offset);
    };

    const boundary=(index: number,dir: number,offset: number)=>{
      const {x,z,center}=nodes[index],step=streetDirections[dir];
      const inset=street?(center.x-(west+x)*SIZE)*step.x+roadZ*step.z:0;
      return position(center,dir,SIZE/2-inset,offset);
    };

    const used=new Set<number>();
    const trace=(start: number,entryDir: number)=>{
      if(used.has(start*4+entryDir)) return;
      const sections: Section[]=[];
      let length=0;
      const add=(curve: Section["curve"],grade=0)=>{
        length+=curve.getLength();
        sections.push({curve,grade,end:length});
      };
      let index=start,from=entryDir,closed=false;
      const first=position(nodes[start].center,from,junctionRadius,-laneOffset);
      let previous=adjacent(start,from)<0?boundary(start,from,-laneOffset):null;

      while(index>=0){
        used.add(index*4+from);
        const {center,exits,shift}=nodes[index];
        const to=exits[(exits.indexOf(from)+shift)%exits.length];
        const entry=position(center,from,junctionRadius,-laneOffset);
        const exit=position(center,to,junctionRadius,laneOffset);
        if(previous) add(new LineCurve(previous,entry));
        const control=position(center,from,0,-laneOffset).add(position(center,to,0,laneOffset)).sub(center);
        // Keep crossing traffic on separate heights near the center of the junction.
        const grade=exits.length>2?(from-1.5)*(street?2.4:7):0;
        add(to===opposite(from)?new LineCurve(entry,exit):new QuadraticBezierCurve(entry,control,exit),grade);
        previous=exit;
        const next=adjacent(index,to);
        if(next<0){
          add(new LineCurve(exit,boundary(index,to,laneOffset)));
          break;
        }
        from=opposite(to);
        index=next;
        if(index===start && from===entryDir){
          add(new LineCurve(exit,first));
          closed=true;
          break;
        }
      }

      const count=Math.ceil(length/1.5),samples=new Float64Array((count+1)*3);
      let part=0,base=0;
      for(let i=0;i<=count;i++){
        const distance=length*i/count;
        while(part+1<sections.length && distance>sections[part].end) base=sections[part++].end;
        const {curve,grade,end}=sections[part],t=Math.min(1,(distance-base)/(end-base));
        curve.getPointAt(t,point);
        const blend=Math.sin(Math.PI*t);
        samples.set([point.x,anchor.y+height+grade*blend*blend,point.y],i*3);
      }
      routes.push({length,samples,open:!closed});
    };

    // Boundary entries produce through routes. Any unvisited links form local loops.
    for(const [index,{exits}] of nodes.entries()) for(const entry of exits){
      if(adjacent(index,entry)<0) trace(index,entry);
    }
    for(const [index,{exits}] of nodes.entries()) for(const entry of exits) trace(index,entry);
  }
  return routes;
}

export { createNetworkRoutes,skylaneAnchor };
export type { Skylane };
