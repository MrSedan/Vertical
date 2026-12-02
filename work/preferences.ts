const qualityPresets={
  low:{scale:.65,fog:.58,ssr:false,rays:false,shadows:false,fps:30},
  medium:{scale:1,fog:1,ssr:false,rays:false,shadows:false,fps:30},
  high:{scale:1.15,fog:1,ssr:true,rays:true,shadows:true,fps:60}
};
const graphicsKey="vertical-graphics-v1";
function readGraphics(){
  const defaults={...qualityPresets.medium,volume:.58,audio:false,preset:"medium"};
  try{
    const p=JSON.parse(localStorage.getItem(graphicsKey));
    if(!p) return defaults;
    for(const key of ["ssr","rays","shadows","audio"]) if(typeof p[key]==="boolean") defaults[key]=p[key];
    for(const [key,min,max] of [["scale",.5,1.2],["fog",0,1.75],["volume",0,1]] as const){
      if(Number.isFinite(p[key])) defaults[key]=Math.max(min,Math.min(max,p[key]));
    }
    if(Object.hasOwn(qualityPresets,p.preset) || p.preset==="custom") defaults.preset=p.preset;
    if(p.fps===30 || p.fps===60) defaults.fps=p.fps;
    else if(defaults.preset==="high") defaults.fps=qualityPresets.high.fps;
  }catch{}
  return defaults;
}
const graphics=readGraphics();
function saveGraphics(){
  try{localStorage.setItem(graphicsKey,JSON.stringify(graphics));}catch{}
}

export { qualityPresets, graphics, saveGraphics };
