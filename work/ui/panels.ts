import { cityPrograms } from "../world/city-districts.ts";
import { requiredElement } from "./dom.ts";
import { atriumHalfWidth } from "../world/geometry.ts";
import { interior } from "../game/interiors.ts";
import { ORBIT_EDGE, orbitCoord, orbitMapPanel, orbitalHeight } from "../game/orbit.ts";
import { stationDecks } from "../game/station-decks.ts";
import {
  $, CELL, activePosition, ambience, cameraMotion, dirty, found, pointerLock, recoverAtShip,
  resetInput, save, sectors, seen, soundOn, started, state, toggleCameraMotion, toggleSound,
  toggleTouch, touch, updateHUD,
} from "../game/play.ts";
import { graphics, isQualityPreset, qualityPresets, saveGraphics } from "./preferences.ts";
import { fogStrength, resize, webgl } from "../render/render.ts";
import { galleryOffsets } from "../world/shafts.ts";
import { intermediateDecks } from "../world/structure.ts";
import { startFloorTrip, transportAt, transportPanel } from "../game/transit.ts";
import { LEVELS, RAIL_Z, SIZE, STOP_X, STOP_Z, TOP } from "../world/world-constants.ts";
import {
  SITES, THEMED_LEVELS, buildSector, chunkCoord, chunkKey, clamp, levelAt, shaftIn, shaftSector,
  themedAltitude,
} from "../world/world.ts";

let mapMode="plan", mapLevel=0, mapZoom=1;
let mapX=0,mapZ=0;
let lastFocus: HTMLElement | SVGElement | null=null;
let panelName: PanelName | ""="";
const panel=requiredElement("panel"),panelBody=requiredElement("panel-body");
const headings={map:"Карта города",log:"Журнал находок",pause:"Пауза",credits:"Материалы",graphics:"Графика и звук",lift:"Гиперлифт здания",transit:"Городской транспорт"};
type PanelName=keyof typeof headings;

function closePanel(recenter: boolean){
  if(!panelName) return;
  panelName="";
  panel.hidden=true;
  const target=lastFocus;
  lastFocus=null;
  if(target?.isConnected && !target.closest("[hidden]")) target.focus({preventScroll:true});
  if(recenter && started) pointerLock();
}
function togglePanel(name: PanelName){ if(panelName===name)closePanel(true);else openPanel(name); }
function openPanel(name: PanelName){
  const room=interior;
  if(name==="lift" && !room) return;
  if(!panelName){
    const active=document.activeElement;
    lastFocus=active instanceof HTMLElement || active instanceof SVGElement?active:null;
  }
  panelName=name;
  resetInput();
  if(document.pointerLockElement) document.exitPointerLock();
  if(started && dirty) save();
  panel.hidden=false;
  $("panel-title").textContent=headings[name];
  panelBody.replaceChildren();
  if(name==="transit"){
    const stop=transportAt();
    const spaceport=stop && "spaceport" in stop && stop.spaceport;
    if(spaceport || stop?.kind==="orbit") $("panel-title").textContent=spaceport?"Космопорт Гребня":"Ангар станции";
    if(stop?.kind==="shuttle") $("panel-title").textContent="Посадка на шаттл";
    transportPanel(panelBody);
  }else if(name==="lift" && room){
    const {building,floor:currentFloor}=room;
    const deckNames=building.stationDeck===undefined?undefined:stationDecks[building.stationDeck];
    $("panel-title").textContent=deckNames?"Лифт станции":"Лифт здания";
    const entries=building.doors?.map(door=>door.floor)??[building.entryFloor??0];
    const available=building.sections?.filter(section=>section.includes(currentFloor)).flat();
    const floors=document.createElement("div");
    floors.className="floor-buttons";
    const addFloor=(floor: number)=>{
      const button=document.createElement("button");
      button.type="button";
      const name=deckNames?.[floor]??(building.program?cityPrograms[building.program]?.[floor]:undefined);
      button.textContent=(floor+1)+(name?" · "+name:entries.includes(floor)?" · Вход":"");
      if(available && !available.includes(floor)) button.disabled=true;
      button.setAttribute("aria-label","Этаж "+(floor+1)+(entries.includes(floor)?", вход":""));
      button.setAttribute("aria-current",floor===currentFloor?"true":"false");
      button.addEventListener("click",()=>startFloorTrip(floor));
      floors.append(button);
    };
    if(building.floors>30){
      const form=document.createElement("form");
      form.className="floor-navigation";
      const field=document.createElement("input");
      Object.assign(field,{id:"target-floor",type:"number",min:"1",max:String(building.floors),step:"1",value:String(currentFloor+1),required:true});
      const label=document.createElement("label");
      label.htmlFor=field.id;
      label.textContent="Этаж от 1 до "+building.floors;
      const button=document.createElement("button");
      button.textContent="Поехать";
      form.addEventListener("submit",event=>{
        event.preventDefault();
        startFloorTrip(Number(field.value)-1);
      });
      form.append(label,field,button);
      panelBody.append(form);
      for(const floor of new Set([0,...entries,building.floors-1])) addFloor(floor);
    }else{
      for(let floor=0;floor<building.floors;floor++) addFloor(floor);
    }
    panelBody.append(floors);
  } else if(name==="map"){
    const p=activePosition();
    if(p.y>=ORBIT_EDGE){
      $("panel-title").textContent="Карта орбиты";
      orbitMapPanel(panelBody);
    }else{
      mapLevel=levelAt(p.y);
      mapX=p.x;
      mapZ=p.z;
      mapPanel();
    }
  } else if(name==="log") {
    if(!found.size) {
      panelBody.innerHTML="<p>Пока пусто. Ищи необычные сооружения и приближайся к ним. Находки записываются автоматически.</p>";
    } else {
      const entries=document.createElement("div");
      entries.className="log-list";
      for(const entry of [...found.values()].reverse()){
        const place=SITES[entry.orbit?entry.type-2:entry.type];
        if(!place || !LEVELS[entry.level]) continue;
        const article=document.createElement("article");
        article.className="log-entry";
        const title=document.createElement("h3");
        title.textContent=entry.title;
        const detail=document.createElement("div");
        detail.className="mono";
        detail.textContent=entry.orbit?"Орбита · "+orbitalHeight(entry.y)+" · сектор "+orbitCoord(entry.x)+" / "+orbitCoord(entry.z):
          place.tag+" · "+LEVELS[entry.level].title+" · "+entry.y+" м · квартал "+chunkCoord(entry.x)+" / "+chunkCoord(entry.z);
        const description=document.createElement("p");
        description.textContent=place.note;
        article.append(title,detail,description);
        entries.append(article);
      }
      panelBody.append(entries);
    }
  } else if(name==="pause") {
    panelBody.innerHTML=touch
      ?"<p>Джойстик — ходьба и полёт. Свайп по городу — обзор. «Сесть» и «Выйти» — аэрокар. В полёте держи ↑ или ↓ для смены высоты, » — для ускорения.</p>"
      :"<p>WASD — движение. Мышь — обзор. E — войти в здание, вызвать лифт или сесть в аэрокар. F — транспорт на площадке. Пробел / C — подъём и снижение. Shift — ускорение. M — карта, J — журнал.</p><p>Если курсор остался на экране, обзор работает при перетаскивании мышью.</p>";
    const button=document.createElement("button");
    button.className="primary";
    button.textContent="Продолжить";
    button.addEventListener("click",()=>closePanel(true));
    const controls=document.createElement("button");
    controls.textContent=touch?"Клавиатура и мышь":"Сенсорное управление";
    controls.addEventListener("click",()=>{
      toggleTouch();
      updateHUD();
      openPanel("pause");
    });
    const buttons=document.createElement("div");
    buttons.className="settings-buttons";
    const sound=document.createElement("button");
    sound.textContent=soundOn?"Выключить звук":"Включить звук";
    sound.addEventListener("click",()=>toggleSound(sound));
    const motion=document.createElement("button");
    motion.textContent=cameraMotion?"Покачивание камеры · вкл.":"Покачивание камеры · выкл.";
    motion.addEventListener("click",()=>{
      toggleCameraMotion();
      motion.textContent=cameraMotion?"Покачивание камеры · вкл.":"Покачивание камеры · выкл.";
      save();
    });
    const graphicsButton=document.createElement("button");
    graphicsButton.textContent="Графика и звук";
    graphicsButton.addEventListener("click",()=>openPanel("graphics"));
    buttons.append(button,controls,graphicsButton,sound,motion);
    const rescue=document.createElement("button");
    rescue.textContent="Я застрял";
    rescue.addEventListener("click",recoverAtShip);
    buttons.append(rescue);
    panelBody.append(buttons);
  } else if(name==="graphics"){
    graphicsPanel();
  } else {
    panelBody.innerHTML='<p><a href="https://polyhaven.com/a/concrete" target="_blank" rel="noopener noreferrer">Concrete</a>, <a href="https://polyhaven.com/a/metal_plate" target="_blank" rel="noopener noreferrer">Metal Plate</a> и <a href="https://polyhaven.com/a/asphalt_02" target="_blank" rel="noopener noreferrer">Asphalt 02</a> и <a href="https://polyhaven.com/a/factory_wall" target="_blank" rel="noopener noreferrer">Factory Wall</a> от Poly Haven. <a href="https://ambientcg.com/view?id=Facade001" target="_blank" rel="noopener noreferrer">Facade 001</a> от ambientCG.</p><p>Часть моделей аэрокаров, панели перехода и терминалы — <a href="https://opengameart.org/content/space-kit" target="_blank" rel="noopener noreferrer">Space Kit</a> от Kenney. Модели труб, грузов, экранов и дверей — <a href="https://opengameart.org/content/space-station-kit" target="_blank" rel="noopener noreferrer">Space Station Kit</a> от Kenney. Кабели и ребристые панели — <a href="https://kenney.nl/assets/modular-space-kit" target="_blank" rel="noopener noreferrer">Modular Space Kit</a> от Kenney. Фоновый звук — <a href="https://opengameart.org/content/space-flight" target="_blank" rel="noopener noreferrer">Space Flight</a> от wipics. Эти материалы, модели и звук — CC0.</p><p>Дальние силуэты прохожих — модель и анимация <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CesiumMan" target="_blank" rel="noopener noreferrer">Cesium Man</a> © 2017 Cesium, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Перекрашена без исходной символики, анимация преобразована в восемь кадров.</p><p>Рендеринг — Three.js, лицензия MIT.</p>';
  }
  $("close").focus({preventScroll:true});
}
function graphicsPanel(){
  panelBody.innerHTML=`
    <div class="graphics-options">
      <label for="quality">Качество</label><select id="quality">
        <option value="low">Эконом</option><option value="medium">Баланс</option>
        <option value="high">Высокое</option><option value="custom">Своё</option>
      </select>
      <label for="resolution">Масштаб рендера <output id="resolution-value"></output></label>
      <input id="resolution" type="range" min="50" max="120" step="5">
      <label for="fog-density">Туман</label><select id="fog-density">
        <option value="0">Выкл.</option><option value="0.58">Лёгкий</option>
        <option value="1">Обычный</option><option value="1.75">Густой</option>
      </select>
      <label for="ssr">SSR · отражения на полу</label><input id="ssr" type="checkbox">
      <label for="rays">Световые лучи</label><input id="rays" type="checkbox">
      <label for="shadows">Динамические тени</label><input id="shadows" type="checkbox">
      <label for="volume">Громкость <output id="volume-value"></output></label>
      <input id="volume" type="range" min="0" max="100" step="1">
    </div>
    <p id="effects-require-webgl">Отражения, световые лучи и тени требуют WebGL 2.</p>
    <div class="settings-buttons"><button id="graphics-audio" type="button"></button><button id="graphics-back" type="button">Назад</button></div>
  `;
  const effects=["ssr","rays","shadows"] as const;
  const quality=$<HTMLSelectElement>("quality");
  const resolution=$<HTMLInputElement>("resolution");
  const fogDensity=$<HTMLSelectElement>("fog-density");
  const volume=$<HTMLInputElement>("volume");
  function refresh(){
    quality.value=graphics.preset;
    resolution.value=String(Math.round(graphics.scale*100));
    $<HTMLOutputElement>("resolution-value").value=Math.round(graphics.scale*100)+"%";
    fogDensity.value=String(graphics.fog);
    volume.value=String(Math.round(graphics.volume*100));
    $<HTMLOutputElement>("volume-value").value=Math.round(graphics.volume*100)+"%";
    $("graphics-audio").textContent=soundOn?"Выключить звук":"Включить звук";
    for(const key of effects){
      $<HTMLInputElement>(key).checked=graphics[key];
      $<HTMLInputElement>(key).disabled=!webgl;
    }
    $("effects-require-webgl").hidden=webgl;
  }
  function apply(){
    refresh();
    fogStrength.value=graphics.fog;
    ambience.volume=graphics.volume*.45;
    resize();
    saveGraphics();
  }
  quality.addEventListener("change",()=>{
    const preset=quality.value;
    if(isQualityPreset(preset)) Object.assign(graphics,qualityPresets[preset]);
    else if(preset!=="custom") return;
    graphics.preset=preset;
    apply();
  });
  resolution.addEventListener("input",()=>{
    graphics.scale=Number(resolution.value)/100;
    graphics.preset="custom";
    apply();
  });
  fogDensity.addEventListener("change",()=>{
    graphics.fog=Number(fogDensity.value);
    graphics.preset="custom";
    apply();
  });
  for(const key of effects) $<HTMLInputElement>(key).addEventListener("change",()=>{
    graphics[key]=$<HTMLInputElement>(key).checked;
    graphics.preset="custom";
    apply();
  });
  volume.addEventListener("input",()=>{
    graphics.volume=Number(volume.value)/100;
    ambience.volume=graphics.volume*.45;
    $<HTMLOutputElement>("volume-value").value=Math.round(graphics.volume*100)+"%";
    saveGraphics();
  });
  $("graphics-audio").addEventListener("click",()=>toggleSound($("graphics-audio")));
  $("graphics-back").addEventListener("click",()=>openPanel("pause"));
  refresh();
}
function mapPanel(){
  panelBody.innerHTML='<div class="map-controls"><button id="map-plan">План</button><button id="map-cut">Разрез</button><button id="map-minus" class="zoom-first" aria-label="Уменьшить масштаб">−</button><button id="map-plus" aria-label="Увеличить масштаб">+</button><button id="map-center">Ко мне</button></div><div id="map-levels" class="map-controls"></div><canvas id="map-canvas" aria-label="Карта открытых кварталов"></canvas><p class="map-note">Стрелка — ты · ромб — находка · квадрат — посадочная площадка · круг — шахта · жёлтая точка — вход · оранжевая линия — рельсы</p>';
  const list=$("map-levels");
  LEVELS.forEach((level,i)=>{
    const button=document.createElement("button");
    button.textContent=level.title;
    button.addEventListener("click",()=>{mapLevel=i;mapMode="plan";drawMap();});
    list.append(button);
  });
  const canvas=$<HTMLCanvasElement>("map-canvas");
  let drag: { x: number; y: number } | null=null;
  canvas.addEventListener("pointerdown",e=>{
    drag={x:e.clientX,y:e.clientY};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove",e=>{
    if(!drag) return;
    const ppm=mapScale(canvas);
    mapX-=(e.clientX-drag.x)/ppm;
    if(mapMode==="plan") mapZ-=(e.clientY-drag.y)/ppm;
    drag={x:e.clientX,y:e.clientY};
    drawMap();
  });
  for(const name of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(name,()=>{drag=null;});
  canvas.addEventListener("wheel",e=>{e.preventDefault();zoomMap(e.deltaY<0?1.18:1/1.18);},{passive:false});
  $("map-plan").onclick=()=>{mapMode="plan";drawMap();};
  $("map-cut").onclick=()=>{mapMode="cut";drawMap();};
  $("map-plus").onclick=()=>zoomMap(1.35);
  $("map-minus").onclick=()=>zoomMap(1/1.35);
  $("map-center").onclick=()=>{
    const p=activePosition();
    mapX=p.x;
    mapZ=p.z;
    mapLevel=levelAt(p.y);
    drawMap();
  };
  drawMap();
}
function zoomMap(factor: number){mapZoom=clamp(mapZoom*factor,.24,4.7);drawMap();}
function mapScale(canvas: HTMLCanvasElement){return Math.min(canvas.clientWidth,canvas.clientHeight)*mapZoom/1060;}
function drawMap(){
  const canvas=document.querySelector<HTMLCanvasElement>("#map-canvas");
  if(!canvas) return;
  const list=$("map-levels");
  list.hidden=mapMode==="cut";
  Array.from(list.children).forEach((button,i)=>button.setAttribute("aria-pressed",String(i===mapLevel)));
  $("map-plan").setAttribute("aria-pressed",String(mapMode==="plan"));
  $("map-cut").setAttribute("aria-pressed",String(mapMode==="cut"));
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const density=Math.min(window.devicePixelRatio || 1,2);
  canvas.width=Math.round(w*density);
  canvas.height=Math.round(h*density);
  const c=canvas.getContext("2d");
  if(!c) return;
  c.scale(density,density);
  const ppm=mapScale(canvas);
  const fx=(x: number)=>w/2+(x-mapX)*ppm;
  const p=activePosition();
  const top=Math.max(LEVELS[TOP].y+2600,p.y+120);
  const fz=(z: number)=>mapMode==="plan"?h/2+(z-mapZ)*ppm:h-29-z*(h-62)/top;
  c.fillStyle="#101b23";
  c.fillRect(0,0,w,h);
  c.lineWidth=1;
  c.strokeStyle="#263740";
  c.beginPath();
  const full=Math.ceil(w/ppm/SIZE);
  for(let i=chunkCoord(mapX)-full;i<=chunkCoord(mapX)+full;i++){
    const x=fx(i*SIZE-SIZE/2);
    c.moveTo(x,0);
    c.lineTo(x,h);
  }
  if(mapMode==="plan"){
    const v=Math.ceil(h/ppm/SIZE);
    for(let i=chunkCoord(mapZ)-v;i<=chunkCoord(mapZ)+v;i++){
      const y=fz(i*SIZE-SIZE/2);
      c.moveTo(0,y);
      c.lineTo(w,y);
    }
  } else {
    for(const level of LEVELS){
      const y=fz(level.y);
      c.moveTo(0,y);c.lineTo(w,y);
    }
  }
  c.stroke();
  const size=CELL*ppm;
  const projected=new Set<string>(), projectedDecks=new Set<string>();
  const footprintCache=new Map<string,ReturnType<typeof buildSector>>();
  const drawFootprints=(x: number,z: number,px: number,py: number,layer: number)=>{
    const y=LEVELS[layer].y;
    const minX=x*CELL,minZ=z*CELL;
    c.save();
    c.beginPath();c.rect(px+.5,py+.5,size-1,size-1);c.clip();
    for(let i=chunkCoord(minX);i<=chunkCoord(minX+CELL);i++){
      for(let j=chunkCoord(minZ);j<=chunkCoord(minZ+CELL);j++){
        const key=chunkKey(i,j);
        let sector=footprintCache.get(key);
        if(!sector){
          sector=sectors.get(key)??buildSector(state.seed,i,j,false);
          footprintCache.set(key,sector);
        }
        const {segments,dock,joints,complex}=sector.plans[layer];
        c.globalAlpha=.84;
        c.strokeStyle="#8faeb5";
        c.lineCap="round";
        for(const {a,b,width} of segments){
          c.lineWidth=Math.max(1,width*ppm);
          c.beginPath();
          c.moveTo(fx(sector.ox+a.x),fz(sector.oz+a.z));
          c.lineTo(fx(sector.ox+b.x),fz(sector.oz+b.z));
          c.stroke();
        }
        c.fillStyle="#8faeb5";
        for(const pad of joints){
          c.fillRect(fx(sector.ox+pad.x-pad.w/2),fz(sector.oz+pad.z-pad.d/2),pad.w*ppm,pad.d*ppm);
        }
        const padX=fx(sector.ox+dock.x),padZ=fz(sector.oz+dock.z);
        c.fillStyle="#5c8e92";
        c.fillRect(padX-dock.w*ppm/2,padZ-dock.d*ppm/2,dock.w*ppm,dock.d*ppm);
        c.strokeStyle="#a9fbdf";
        c.lineWidth=1;
        c.strokeRect(padX-dock.w*ppm/2,padZ-dock.d*ppm/2,dock.w*ppm,dock.d*ppm);
        c.fillStyle="#a9fbdf";
        c.fillRect(padX-2,padZ-2,4,4);
        c.lineWidth=1;
        for(const box of sector.solids[layer]){
          if(box.deck || box.footprint || box.y-box.h/2>y+8 || box.y+box.h/2<y-.01) continue;
          const ox=sector.ox+box.x,oz=sector.oz+box.z;
          const reach=box.angle?Math.hypot(box.w,box.d)/2:0;
          const rx=reach||box.w/2,rz=reach||box.d/2;
          if(ox+rx<minX || oz+rz<minZ || ox-rx>minX+CELL || oz-rz>minZ+CELL) continue;
          c.save();
          c.translate(fx(ox),fz(oz));
          c.rotate(-box.angle);
          c.globalAlpha=.64;
          c.fillStyle="#132a33";
          c.fillRect(-box.w*ppm/2,-box.d*ppm/2,box.w*ppm,box.d*ppm);
          if(box.w*ppm>2 && box.d*ppm>2){
            c.globalAlpha=.38;c.strokeStyle=LEVELS[layer].color;
            c.strokeRect(-box.w*ppm/2,-box.d*ppm/2,box.w*ppm,box.d*ppm);
          }
          c.restore();
        }
        c.globalAlpha=1;
        c.fillStyle="#ffc48b";
        for(const entry of sector.entrances[layer]){
          c.beginPath();
          c.arc(fx(entry.x),fz(entry.z),2,0,Math.PI*2);
          c.fill();
        }
        c.strokeStyle="#c79360";
        c.lineWidth=1.5;
        c.beginPath();
        c.moveTo(fx(sector.ox-SIZE/2),fz(sector.oz+RAIL_Z));
        c.lineTo(fx(sector.ox+SIZE/2),fz(sector.oz+RAIL_Z));
        c.stroke();
        if(!complex){
          c.fillStyle="#ffcb81";
          c.fillRect(fx(sector.ox+STOP_X)-3,fz(sector.oz+STOP_Z)-3,6,6);
        }
        if(sector.shaft){
          const {x,z,r}=sector.shaft;
          c.globalAlpha=1;
          c.strokeStyle="#68ded2";
          c.setLineDash([4,3]);
          c.beginPath();
          c.arc(fx(sector.ox+x),fz(sector.oz+z),r*ppm,0,Math.PI*2);
          if(layer>0){c.fillStyle="#0a141c";c.fill();}
          c.stroke();
          c.setLineDash([]);
          if(layer>0){
            c.fillStyle="#68ded2";
            for(const side of [-1,1]) c.fillRect(fx(sector.ox+x+side*(r-10))-3,fz(sector.oz+z)-2,6,4);
          }
        }
      }
    }
    c.restore();
  };
  for(const key of seen){
    const [layer,x,z]=key.split(":").map(Number);
    const px=fx(x*CELL);
    if(px < -size || px > w) continue;
    if(mapMode==="plan"){
      if(layer!==mapLevel) continue;
      const py=fz(z*CELL);
      if(py < -size || py > h) continue;
      c.globalAlpha=.32;
      c.fillStyle=LEVELS[layer].color;
      c.fillRect(px+.6,py+.6,size-1.2,size-1.2);
      c.globalAlpha=1;
      drawFootprints(x,z,px,py,layer);
    }else{
      const cx=chunkCoord(x*CELL+CELL/2),cz=chunkCoord(z*CELL+CELL/2);
      const k=layer+":"+cx;
      const left=fx(cx*SIZE-SIZE/2), span=SIZE*ppm;
      if(!projected.has(k)){
        projected.add(k);
        c.fillStyle=LEVELS[layer].color;
        c.fillRect(left,fz(LEVELS[layer].y)-2,span,4);
      }
      if(cz===chunkCoord(p.z) && !projectedDecks.has(k)){
        projectedDecks.add(k);
        c.fillStyle="#8499a3";
        const shaft=shaftIn(state.seed,cx,cz);
        const zLocal=p.z-cz*SIZE;
        const shaftHalf=shaft && Math.abs(zLocal-shaft.z)<shaft.r?
          Math.sqrt(shaft.r**2-(zLocal-shaft.z)**2):0;
        for(const {y,atrium} of intermediateDecks(state.seed,cx,cz,layer)){
          const height=fz(LEVELS[layer].y+y);
          const center=atrium?.x??0;
          const hole=atrium?atriumHalfWidth(zLocal-atrium.z):shaftHalf;
          const start=clamp(center-hole+SIZE/2,0,SIZE)*ppm;
          const end=clamp(center+hole+SIZE/2,0,SIZE)*ppm;
          c.fillRect(left,height,start,2);
          c.fillRect(left+end,height,span-end,2);
        }
      }
    }
  }
  c.font="11px monospace";
  c.fillStyle="#c1d4d7";
  if(mapMode==="plan") {
    c.fillText("↑ С",12,20);
    const metres=ppm*500<w*.45?500:100;
    c.fillText(metres+" м",13,h-13);
    c.fillRect(13,h-8,metres*ppm,1);
  } else {
    for(const level of LEVELS) c.fillText(level.title+" · "+level.y+" м",12,fz(level.y)-8);
    for(const theme of THEMED_LEVELS){
      const y=themedAltitude(theme),height=fz(y);
      c.fillStyle="#a5bec7";
      c.fillText(theme.title+" · "+Math.round(y)+" м",12,height-5);
      c.strokeStyle="#3c515a";
      c.beginPath();c.moveTo(0,height);c.lineTo(w,height);c.stroke();
    }
    c.fillText("Запад ← проекция → Восток",12,18);
  }
  if(mapMode==="cut"){
    const sectorsWide=Math.ceil(w/(SIZE*ppm))+1;
    const g0=Math.floor(chunkCoord(mapX)/3);
    const gz=Math.floor(chunkCoord(p.z)/3);
    const known=Array.from(seen).map(key=>key.split(":").map(Number));
    for(let gx=g0-sectorsWide;gx<=g0+sectorsWide;gx++) for(let dz=-1;dz<=1;dz++){
      const {cx,cz}=shaftSector(state.seed,gx,gz+dz);
      const gate=shaftIn(state.seed,cx,cz);
      if(!gate) continue;
      const x=cx*SIZE+gate.x,z=cz*SIZE+gate.z;
      if(!known.some(([,gx,gz])=>Math.abs(gx*CELL+CELL/2-x)<CELL+gate.r && Math.abs(gz*CELL+CELL/2-z)<CELL+gate.r)) continue;
      c.strokeStyle="#68ded2";
      c.setLineDash([4,4]);
      for(const sx of [-1,1]){
        c.beginPath();c.moveTo(fx(x+sx*gate.r),fz(0));c.lineTo(fx(x+sx*gate.r),fz(LEVELS[TOP].y));c.stroke();
      }
      c.setLineDash([]);
      for(let i=1;i<=TOP;i++){
        const level=LEVELS[i];
        c.fillStyle="#568d8745";
        const dx=gate.r*ppm;
        c.fillRect(fx(x)-dx,fz(level.y),dx*2,fz(level.y-level.depth)-fz(level.y));
        c.strokeStyle="#9fdfd2";
        for(const y of galleryOffsets(i).slice(0,-1)){
          c.beginPath();
          c.moveTo(fx(x)-dx,fz(level.y+y));c.lineTo(fx(x)-dx*.63,fz(level.y+y));
          c.moveTo(fx(x)+dx*.63,fz(level.y+y));c.lineTo(fx(x)+dx,fz(level.y+y));
          c.stroke();
        }
      }
    }
  }
  for(const entry of found.values()){
    if(mapMode==="plan" && entry.level!==mapLevel) continue;
    const x=fx(entry.x),y=fz(mapMode==="plan"?entry.z:entry.y);
    if(mapMode==="plan" && entry.w && entry.d!==undefined && entry.cx!==undefined && entry.cz!==undefined){
      c.fillStyle="#ffbd7840";
      c.fillRect(fx(entry.cx-entry.w/2),fz(entry.cz-entry.d/2),entry.w*ppm,entry.d*ppm);
    }
    c.fillStyle="#ffc48b";
    c.beginPath();c.moveTo(x,y-5);c.lineTo(x+5,y);c.lineTo(x,y+5);c.lineTo(x-5,y);c.fill();
  }
  if(mapMode==="cut"||mapLevel===levelAt(p.y)){
    c.save();
    c.translate(fx(p.x),fz(mapMode==="plan"?p.z:p.y));
    if(mapMode==="plan") c.rotate(-state.yaw);
    c.fillStyle="#f1fff8";
    c.beginPath();
    c.moveTo(0,-8);c.lineTo(5,5);c.lineTo(0,2);c.lineTo(-5,5);c.closePath();c.fill();
    c.restore();
  }
}
window.addEventListener("resize",()=>{if(panelName==="map") drawMap();});
document.addEventListener("keydown",event=>{
  if(!started&&event.code==="Escape"&&panelName) closePanel(false);
});

export { panelName, closePanel, togglePanel, openPanel };
