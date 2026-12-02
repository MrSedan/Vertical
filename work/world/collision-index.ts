import type { WorldBox } from "./world-types.ts";

const HEIGHT=256;
const byHeight=new WeakMap<WorldBox[],Map<number,WorldBox[]>>();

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
  if(first===last) return index.get(first)??[];
  const result=[];
  for(let slice=first;slice<=last;slice++){
    const group=index.get(slice);
    if(group) result.push(...group);
  }
  return result;
}

export { solidCandidates };
