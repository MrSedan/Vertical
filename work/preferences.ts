const qualityPresets={
  low:{scale:.65,fog:.58,ssr:false,rays:false,shadows:false,fps:30},
  medium:{scale:1,fog:1,ssr:false,rays:false,shadows:false,fps:30},
  high:{scale:1.15,fog:1,ssr:true,rays:true,shadows:true,fps:60}
};
type QualityPreset = keyof typeof qualityPresets;
type Graphics = typeof qualityPresets.medium & { volume: number; audio: boolean; preset: QualityPreset | "custom" };

function isQualityPreset(value: unknown): value is QualityPreset {
  return typeof value==="string" && Object.hasOwn(qualityPresets,value);
}

const graphicsKey="vertical-graphics-v1";
function readGraphics(){
  const defaults: Graphics={...qualityPresets.medium,volume:.58,audio:false,preset:"medium"};
  try{
    const text=localStorage.getItem(graphicsKey);
    if(text===null) return defaults;
    const parsed: unknown=JSON.parse(text);
    if(!parsed || typeof parsed!=="object") return defaults;
    const p: Partial<Record<keyof Graphics,unknown>>=parsed;
    for(const key of ["ssr","rays","shadows","audio"] as const){
      const value=p[key];
      if(typeof value==="boolean") defaults[key]=value;
    }
    for(const [key,min,max] of [["scale",.5,1.2],["fog",0,1.75],["volume",0,1]] as const){
      const value=p[key];
      if(typeof value==="number" && Number.isFinite(value)) defaults[key]=Math.max(min,Math.min(max,value));
    }
    if(isQualityPreset(p.preset) || p.preset==="custom") defaults.preset=p.preset;
    if(p.fps===30 || p.fps===60) defaults.fps=p.fps;
    else if(defaults.preset==="high") defaults.fps=qualityPresets.high.fps;
  }catch{}
  return defaults;
}
const graphics=readGraphics();
function saveGraphics(){
  try{localStorage.setItem(graphicsKey,JSON.stringify(graphics));}catch{}
}

export { qualityPresets, graphics, isQualityPreset, saveGraphics };
