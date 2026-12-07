import type { DockWaypoint } from "../game/dock-approach.ts";
import { Vector3, type PerspectiveCamera } from "three/webgpu";
import type { Position } from "../world/world-types.ts";

const points=[
  {element:document.getElementById("waypoint-dock")!,label:"Причал",distance:0,target:null as Position|null},
  {element:document.getElementById("waypoint-shaft")!,label:"Шахта",distance:0,target:null as Position|null},
];
const projected=new Vector3(),viewPoint=new Vector3();

function updateWaypoints(camera: PerspectiveCamera,origin: Position,player: Position,
    dock: DockWaypoint | null,shaft: Position | null,dt: number){
  camera.updateMatrixWorld();
  for(const [index,point] of points.entries()){
    const target=index===0?dock:shaft;
    const {element}=point;
    if(!target){element.hidden=true;point.target=null;continue;}
    projected.set(target.x-origin.x,target.y-origin.y,target.z-origin.z);
    const inFront=viewPoint.copy(projected).applyMatrix4(camera.matrixWorldInverse).z<-.5;
    projected.project(camera);
    element.hidden=!inFront || Math.abs(projected.x)>.92 || Math.abs(projected.y)>.83;
    if(element.hidden) continue;
    const distance=Math.hypot(target.x-player.x,target.y-player.y,target.z-player.z);
    const last=point.target;
    if(!last || target.x!==last.x || target.y!==last.y || target.z!==last.z) point.distance=distance;
    else point.distance+=(distance-point.distance)*(1-Math.exp(-11*dt));
    point.target=target;
    const label=index===0 && dock?.approach?"Заход на причал":point.label;
    const text=label+" · "+Math.round(point.distance).toLocaleString("ru-RU")+" м";
    if(element.textContent!==text) element.textContent=text;
    element.style.left=(50+50*projected.x)+"%";
    element.style.top=(50-50*projected.y)+"%";
  }
}

export { updateWaypoints };
