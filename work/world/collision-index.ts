import type { WorldBox } from "./world-types.ts";

const HEIGHT=256;
const CELL=64;
const byHeight=new WeakMap<WorldBox[],Map<number,WorldBox[]>>();
const byCell=new WeakMap<WorldBox[],Map<string,WorldBox[]>>();
const empty: WorldBox[]=[];

function horizontalCandidates(boxes: WorldBox[],x: number,z: number,padding: number){
  if(!boxes.length) return empty;
  let index=byCell.get(boxes);
  if(!index){
    index=new Map();
    for(const box of boxes){
      const sin=Math.abs(Math.sin(box.angle)),cos=Math.abs(Math.cos(box.angle));
      const halfX=(cos*box.w+sin*box.d)/2,halfZ=(sin*box.w+cos*box.d)/2;
      for(let i=Math.floor((box.x-halfX)/CELL);i<=Math.floor((box.x+halfX)/CELL);i++){
        for(let j=Math.floor((box.z-halfZ)/CELL);j<=Math.floor((box.z+halfZ)/CELL);j++){
          const key=i+","+j;
          let cell=index.get(key);
          if(!cell) index.set(key,cell=[]);
          cell.push(box);
        }
      }
    }
    byCell.set(boxes,index);
  }
  const left=Math.floor((x-padding)/CELL),right=Math.floor((x+padding)/CELL);
  const near=Math.floor((z-padding)/CELL),far=Math.floor((z+padding)/CELL);
  if(left===right && near===far) return index.get(left+","+near)??empty;
  const result=new Set<WorldBox>();
  for(let i=left;i<=right;i++) for(let j=near;j<=far;j++){
    for(const box of index.get(i+","+j)??empty) result.add(box);
  }
  return result;
}

function solidCandidates(boxes: WorldBox[],bottom: number,top: number){
  if(!Number.isFinite(bottom) || !Number.isFinite(top)) return boxes;
  let index=byHeight.get(boxes);
  if(!index){
    index=new Map();
    for(const box of boxes){
      const first=Math.floor((box.y-box.h/2)/HEIGHT),last=Math.floor((box.y+box.h/2)/HEIGHT);
      for(let slice=first;slice<=last;slice++){
        let group=index.get(slice);
        if(!group) index.set(slice,group=[]);
        group.push(box);
      }
    }
    byHeight.set(boxes,index);
  }
  const first=Math.floor(bottom/HEIGHT),last=Math.floor(top/HEIGHT);
  if(first===last) return index.get(first)??empty;
  const result=[];
  for(let slice=first;slice<=last;slice++){
    const group=index.get(slice);
    if(group) result.push(...group);
  }
  return result;
}

export { horizontalCandidates, solidCandidates };
