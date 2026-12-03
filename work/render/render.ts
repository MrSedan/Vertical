import concreteTexture from "../assets/CONCRETE.webp" with { type: "file" };
import metalTexture from "../assets/METAL.webp" with { type: "file" };
import panelTexture from "../assets/PANEL.webp" with { type: "file" };
import facadeTexture from "../assets/FACADE.webp" with { type: "file" };
import asphaltTexture from "../assets/ASPHALT.webp" with { type: "file" };
import orbitTexture from "../assets/ORBIT.webp" with { type: "file" };
import signTexture from "../assets/SIGN.webp" with { type: "file" };
import * as THREE from "three";
import { requiredElement } from "../ui/dom.ts";
import { loadMatrixComposer, type MatrixComposer } from "./instance-matrices.ts";
import type { WorldBox } from "../world/world-types.ts";
import { shapes } from "../world/geometry.ts";
import { graphics } from "../ui/preferences.ts";
import { LEVELS, TOP } from "../world/world-constants.ts";
import { CITY_FLOOR, MAT, SURFACE_DECK, hash, lerp, smoothstep } from "../world/world.ts";

type Renderer = Pick<THREE.WebGLRenderer, "domElement" | "setPixelRatio" | "setSize" | "render" | "outputColorSpace">;

const view = requiredElement("view");
const display = document.createElement("canvas");
const context=display.getContext("webgl2",{antialias:devicePixelRatio<=1.5,powerPreference:"high-performance"});
const webgl=Boolean(context);
const webglEngine=context ? new THREE.WebGLRenderer({canvas:display,context,logarithmicDepthBuffer:true}) : null;
let engine: Renderer | null=webglEngine;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(73,1,.46,6800);
camera.rotation.order = "YXZ";
const origin = new THREE.Vector3();
const color = new THREE.Color();
const hullMesh = new THREE.BoxGeometry(1,1,1);
const dummy = new THREE.Object3D();
let composeMatrices: MatrixComposer | undefined;
const fogTone = new THREE.Color();
const grade = { value:0 };
const hiddenOwner={value:0};
const roomClipCenter={value:new THREE.Vector3()},roomClipSize={value:new THREE.Vector3()},roomClipHeading={value:new THREE.Vector2()};
const nightSky={value:0};
const spaceMix={value:0},skyAltitude={value:0};
const lightLevel={value:0};
const cityMist={value:new THREE.Vector3()},mistTime={value:0};
const fogStrength={value:graphics.fog};
const enclosedCity={value:0},cityEdge={value:new THREE.Vector2()};
const layerAir={value:new THREE.Vector2()};
let airFloor=CITY_FLOOR,airCeiling=LEVELS[1].y;
function updateLayerAir(y: number,band: number,dt: number){
  const nextFloor=band===0?CITY_FLOOR:LEVELS[band].y+SURFACE_DECK;
  const nextCeiling=band===TOP?Infinity:LEVELS[band+1].y;
  const blend=1-Math.exp(-7*dt);
  airFloor=lerp(airFloor,nextFloor,blend);
  airCeiling=Number.isFinite(nextCeiling) && Number.isFinite(airCeiling)?lerp(airCeiling,nextCeiling,blend):nextCeiling;
  layerAir.value.set(Math.min(y-4,airFloor)-origin.y,
    Number.isFinite(airCeiling)?Math.max(y+8,airCeiling)-origin.y:1e6);
}
function neighboringTier(y: number,distance: number){
  const outside=Math.max(layerAir.value.x-y,y-layerAir.value.y);
  return smoothstep(12,165,outside)*smoothstep(26,185,distance);
}
const reflectionMask={value:0};
const shadowStrength={value:0};
const shadowDepth: THREE.IUniform<THREE.DepthTexture | null>={value:null};
const shadowMatrix={value:new THREE.Matrix4()};

const loader = new THREE.TextureLoader();
function texture(data: string) {
  if(!webglEngine) return null;
  const tex=loader.load(data,undefined,undefined,()=>console.warn("Текстура недоступна"));
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.anisotropy=Math.min(4,webglEngine.capabilities.getMaxAnisotropy());
  return tex;
}
const material = new THREE.ShaderMaterial({
  uniforms:{
    uConcrete:{value:texture(concreteTexture)},
    uMetal:{value:texture(metalTexture)},
    uPanel:{value:texture(panelTexture)},
    uAsphalt:{value:texture(asphaltTexture)},
    uFacade:{value:texture(facadeTexture)},
    uSign:{value:texture(signTexture)},
    uFog:{value:fogTone}, uGrade:grade, uWealth:lightLevel,uFogStrength:fogStrength,uCityMist:cityMist,uMistTime:mistTime,uReflect:reflectionMask,uLayerAir:layerAir,uNight:nightSky,uSpace:spaceMix,uHiddenOwner:hiddenOwner,uEnclosed:enclosedCity,uCityEdge:cityEdge,
    uShadowStrength:shadowStrength,uShadowDepth:shadowDepth,uShadowMatrix:shadowMatrix,
    uRoomCenter:roomClipCenter,uRoomSize:roomClipSize,uRoomHeading:roomClipHeading
  },
  vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute float aKind, aVariation, aStorey, aOwner;
    attribute vec3 aTint;
    flat varying float vKind, vVariation, vStorey;
    varying float vHeight;
    flat varying float vOwner;
    varying vec3 vPaint, vNormal, vLocal, vP, vFace, vUnit, vWorld;
    void main() {
      vec3 scale = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vLocal=position*scale;
      vUnit=position+.5;
      vFace=normal;
      vKind=aKind;
      vStorey=aStorey;
      vOwner=aOwner;
      vHeight=vUnit.y*scale.y;
      vVariation=aVariation;
      vPaint=instanceColor*aTint;
      vNormal=normalize(mat3(modelMatrix) * mat3(instanceMatrix) * (normal/(scale*scale)));
      vec4 view = modelViewMatrix * instanceMatrix * vec4(position,1.0);
      vP=view.xyz;
      vWorld=(modelMatrix*instanceMatrix*vec4(position,1.0)).xyz;
      gl_Position=projectionMatrix*view;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader:`
    #include <logdepthbuf_pars_fragment>
    uniform sampler2D uConcrete, uMetal, uPanel, uAsphalt, uFacade, uSign;
    uniform vec3 uFog,uCityMist,uRoomCenter,uRoomSize;
    uniform float uMistTime;
    uniform vec2 uLayerAir,uCityEdge,uRoomHeading;
    uniform float uGrade,uWealth,uFogStrength,uReflect,uShadowStrength,uNight,uSpace,uHiddenOwner,uEnclosed;
    uniform sampler2D uShadowDepth;
    uniform mat4 uShadowMatrix;
    flat varying float vKind, vVariation, vStorey;
    varying float vHeight;
    flat varying float vOwner;
    varying vec3 vPaint, vNormal, vLocal, vP, vFace, vUnit, vWorld;
    float noise(vec2 p) {
      vec3 p3=fract(vec3(p.xyx)*0.1031);
      p3+=dot(p3,p3.yzx+33.33);
      return fract((p3.x+p3.y)*p3.z);
    }
    float cellNoise(vec2 cell, float seed) {
      uvec2 id=uvec2(ivec2(cell));
      uint n=id.x*1664525u+id.y*1013904223u+uint(seed)*2246822519u;
      n=(n^(n>>15u))*2246822519u;
      return float((n^(n>>13u))&65535u)/65535.;
    }
    float panelEdge(float coord,float edge){
      float a=clamp(fwidth(coord)*.67,.008,.38);
      return smoothstep(edge-a,edge+a,abs(fract(coord)-.5))*(1.-smoothstep(.15,.38,a));
    }
    void main(){
      if(uHiddenOwner>.5 && vOwner==uHiddenOwner) discard;
      if(uRoomSize.y>0.){
        vec3 delta=vWorld-uRoomCenter;
        vec2 side=vec2(uRoomHeading.x,-uRoomHeading.y);
        vec3 local=vec3(dot(delta.xz,side),delta.y,dot(delta.xz,uRoomHeading.yx));
        if(all(lessThan(abs(local),uRoomSize))) discard;
      }
      vec3 n=normalize(vNormal);
      #include <logdepthbuf_fragment>
      if(vKind==${MAT.glazing.toFixed(1)}){
        vec3 viewNormal=mat3(viewMatrix)*n;
        float grazing=pow(1.-clamp(dot(viewNormal,normalize(-vP)),0.,1.),2.);
        gl_FragColor=vec4(mix(vPaint,vec3(.29,.64,.78),grazing*.64),.23+grazing*.31);
        #include <colorspace_fragment>
        return;
      }
      vec3 face=abs(vFace);
      vec2 uv=face.y>.5?vLocal.xz:face.x>.5?vLocal.zy:vLocal.xy;
      float lambert=max(0.,dot(n,normalize(vec3(-.54,.73,.43))));
      float shade=mix(.40,.81,uWealth)+mix(.28,.50,uWealth)*lambert+.095*max(0.,n.y);
      vec3 paint=vPaint*shade;
      float d=length(vP);
      if((abs(vStorey)>.5 || (vKind>1.5 && vKind<2.5) || (vKind>7.5 && vKind<8.5)) && face.y<.84){
        float glass=step(7.5,vKind);
        float floorHeight=abs(vStorey)>.5?abs(vStorey):mix(6.6,5.1,glass);
        float bayWidth=mix(7.,15.,vVariation);
        vec2 bay=vec2(uv.x/bayWidth,vHeight/floorHeight);
        vec2 cell=floor(bay);
        float shaft=cellNoise(vec2(cell.x,0.),floor(vVariation*251.+.5));
        float block=cellNoise(vec2(cell.x,floor(cell.y/mix(3.,6.,shaft))),77.);
        float pick=cellNoise(cell,135.);
        vec2 f=abs(fract(bay)-.5);
        vec2 frequency=fwidth(bay);
        vec2 aa=clamp(frequency,.008,.34);
        float bayReveal=1.-smoothstep(.29-aa.x,.34+aa.x,f.x);
        float vertical=1.-smoothstep(.16-aa.x,.22+aa.x,f.x);
        float slit=1.-smoothstep(.078-aa.y,.135+aa.y,f.y);
        float narrow=1.-smoothstep(.061-aa.x,.111+aa.x,f.x);
        float ribbon=vertical*slit;
        float window=mix(ribbon,narrow*(1.-smoothstep(.35-aa.y,.46+aa.y,f.y)),step(.55,shaft));
        float visible=1.-smoothstep(.16,.42,max(frequency.x,frequency.y));
        float belt=panelEdge(bay.y/mix(4.,8.,shaft),.465);
        vec3 glazing=mix(vec3(.026,.049,.069),vec3(.048,.085,.109),glass);
        vec3 lamp=mix(vec3(.15,.43,.58),vec3(.66,.36,.15),step(vStorey<0.?.28:.70,shaft));
        float surfaceGrain=texture2D(uFacade,uv/vec2(23.,17.)).r;
        paint*=.82+shaft*.22+surfaceGrain*.13;
        paint=mix(paint,paint*.42+glazing*.46,bayReveal*mix(.55,.89,block));
        paint=mix(paint,glazing+lamp*step(.48,pick)*(.55+.67*uNight),window*visible*mix(.46,.93,block));
        paint=mix(paint,paint*.53,belt*.74);
      } else if(vKind>8.5){
        float index=floor(vKind+.5)-9.;
        float u=face.x>.5?vUnit.z:vUnit.x;
        if(vFace.z<-.5||vFace.x>.5)u=1.-u;
        vec2 st=(vec2(clamp(u,.003,.997),clamp(vUnit.y,.003,.997))+vec2(mod(index,4.),3.-floor(index/4.)))/vec2(4.,4.);
        paint=pow(texture2D(uSign,st).rgb,vec3(2.2))*1.12;
      } else if(vKind>6.5 && vKind<7.5){
        float grain=texture2D(uAsphalt,uv*.27+vVariation).r;
        vec2 groove=abs(fract(mat2(.707,.707,-.707,.707)*uv*2.7)-.5);
        float tread=(1.-smoothstep(.06,.17,groove.x))*(1.-smoothstep(.24,.42,groove.y));
        tread*=1.-smoothstep(.13,.41,max(fwidth(uv.x),fwidth(uv.y)));
        float rail=panelEdge(uv.x/1.26,.48);
        paint=paint*(.60+grain*.55+tread*.37-rail*.23);
      } else if(vKind>3.5 && vKind<4.5){
        vec2 tile=uv/vec2(mix(1.65,3.8,vVariation),2.65);
        tile.x+=.5*mod(floor(tile.y),2.);
        float boards=max(panelEdge(tile.x,.477),panelEdge(tile.y,.477));
        float variation=noise(floor(tile)+vVariation*47.);
        float stone=texture2D(uConcrete,uv*.62+vec2(vVariation,.14)).r;
        paint*=.64+stone*.50+variation*.27-boards*.29;
      } else if(vKind<-.5){
        vec2 st=uv/vec2(11.9,8.07);
        float steel=texture2D(uPanel,st+vec2(vVariation*.52,0.)).r;
        vec2 bay=uv/vec2(7.7,5.63);
        float joins=max(panelEdge(bay.x,.472),panelEdge(bay.y,.481));
        paint*=.45+steel*.94-joins*.28;
      } else if(vKind<1.5){
        bool steel=vKind>.5;
        float scale=steel?mix(.24,.60,vVariation):mix(.19,.42,vVariation);
        vec2 detail=uv*scale+vec2(vVariation*.91,vVariation*.51);
        vec3 sampleColor=steel?texture2D(uMetal,detail).rgb:texture2D(uConcrete,detail).rgb;
        float grit=dot(sampleColor,vec3(.30,.59,.11));
        vec2 panel=uv/vec2(mix(3.5,8.,vVariation),steel?2.45:mix(4.,8.,vVariation));
        float panelTone=noise(floor(panel)+vVariation*197.);
        paint*=.49+grit*.84+panelTone*.17;
        paint*=1.-max(panelEdge(panel.x,.480),panelEdge(panel.y,.480))*(steel?.32:.20);
      } else if(vKind>2.5 && vKind<3.5){
        paint=vPaint*1.12+vec3(.035);
      } else if(vKind>4.5 && vKind<5.5) {
        paint=mix(paint,vec3(.25,.53,.60),.32+.25*sin(uv.x*.47+uv.y*.37));
      } else if(vKind>5.5 && vKind<6.5){
        paint*=.61+.56*noise(floor(uv*1.8))+.14*max(n.y,0.);
      }
      if(uShadowStrength>.005 && !(vKind>2.5 && vKind<3.5) && vKind<8.5){
        vec3 s=(uShadowMatrix*vec4(vWorld,1.)).xyz*.5+.5;
        if(all(greaterThan(s,vec3(.002)))&&all(lessThan(s,vec3(.998)))){
          float direct=0.;
          float bias=.0032+(1.-lambert)*.0024;
          for(int i=0;i<4;i++){
            vec2 off=vec2(mod(float(i),2.),floor(float(i)/2.))-.5;
            direct+=step(s.z-bias,texture2D(uShadowDepth,s.xy+off*.00145).r);
          }
          paint*=1.-(1.-direct*.25)*uShadowStrength;
        }
      }
      float outside=max(uLayerAir.x-vWorld.y,vWorld.y-uLayerAir.y);
      float otherTier=smoothstep(12.,165.,outside)*smoothstep(26.,185.,d);
      vec3 deepAir=uFog*(vWorld.y<uLayerAir.x?.32:.59);
      float cityHaze=1.-exp(-(d*mix(.00061,.00027,uGrade)+otherTier*.97)*uFogStrength);
      float spaceHaze=.12*smoothstep(750.,4300.,d)+.78*smoothstep(4300.,6750.,d);
      float depthFog=0.;
      if(uCityMist.z>.005){
        float low=1.-smoothstep(uCityMist.x,uCityMist.x+uCityMist.y,vWorld.y);
        float airLane=.61+.37*sin(vWorld.x*.041+vWorld.z*.013+uMistTime*.36)
          *cos(vWorld.z*.027-uMistTime*.28);
        depthFog=uCityMist.z*airLane*low*smoothstep(3.,68.,d)*uFogStrength;
      }
      float haze=mix(cityHaze+(1.-cityHaze)*depthFog,spaceHaze,uSpace);
      vec3 atmosphere=mix(uFog,deepAir,otherTier*.86);
      float enclosedHaze=uEnclosed*smoothstep(uCityEdge.x,uCityEdge.y,d);
      atmosphere=mix(atmosphere,uFog*.43,enclosedHaze);
      paint*=1.-otherTier*.56;
      float wet=n.y>.68&&(vKind<.5 || (vKind>6.5 && vKind<7.5))?.46:0.;
      gl_FragColor=vec4(mix(paint,atmosphere,max(clamp(haze,0.,.96),enclosedHaze)),1.-wet*uReflect);
      #include <colorspace_fragment>
    }`
});
const glazingMaterial=new THREE.ShaderMaterial({
  uniforms:material.uniforms,vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
  transparent:true,depthWrite:false
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(6400,28,16),new THREE.ShaderMaterial({
  side:THREE.BackSide,depthWrite:false,
  uniforms:{uGrade:grade,uFog:{value:fogTone},uNight:nightSky,uSpace:spaceMix,uAltitude:skyAltitude,uEnclosed:enclosedCity,uOrbitLights:{value:texture(orbitTexture)}},
  vertexShader:`
    varying vec3 vRay;
    void main(){
      vRay=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    uniform float uGrade,uNight,uSpace,uAltitude,uEnclosed;
    uniform sampler2D uOrbitLights;
    uniform vec3 uFog;
    varying vec3 vRay;
    float hashSpace(vec2 p){
      vec3 q=fract(vec3(p.xyx)*.1031);
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    void main(){
      vec3 dir=normalize(vRay);
      if(uEnclosed>.5){
        gl_FragColor=vec4(uFog*.43,1.);
        #include <colorspace_fragment>
        return;
      }
      vec3 horizon=mix(vec3(.041,.062,.067),vec3(.59,.66,.68),uGrade);
      vec3 zenith=mix(vec3(.017,.032,.039),vec3(.19,.28,.36),uGrade);
      float y=max(dir.y,0.);
      vec3 c=mix(uFog,horizon,smoothstep(-.17,.085,dir.y));
      c=mix(c,zenith,smoothstep(.02,.84,y));
      vec3 sun=normalize(vec3(-.57,.10,-.81));
      float s=max(0.,dot(dir,sun));
      c+=pow(s,7.)*mix(vec3(.065,.092,.078),vec3(.16,.13,.09),uGrade);
      c+=smoothstep(.99905,.99925,s)*vec3(.85,.51,.22)*(.035+.80*uGrade);
      c+=sin(dir.x*27.+dir.z*19.+sin(dir.y*21.)*2.)*smoothstep(.10,.18,y)*(1.-smoothstep(.20,.35,y))*.025;
      vec3 night=mix(vec3(.009,.025,.039),vec3(.002,.006,.014),smoothstep(.03,.94,y));
      night=mix(uFog*.73,night,smoothstep(-.16,.22,dir.y));
      float star=fract(sin(dot(floor(dir.xz/max(.36,1.+dir.y)*1532.),vec2(45.33,91.87)))*5839.23);
      night+=step(.9994,star)*smoothstep(.20,.75,y)*.21;
      vec2 sphere=vec2(atan(dir.x,dir.z),asin(dir.y));
      vec2 cells=sphere*190.;
      float seed=hashSpace(floor(cells));
      vec2 offset=vec2(hashSpace(floor(cells)+13.),hashSpace(floor(cells)+27.))*.65+.175;
      float starSize=mix(.046,.18,pow(seed,16.));
      float pin=1.-smoothstep(starSize,starSize+min(.19,fwidth(cells.x)*.34),length(fract(cells)-offset));
      vec3 space=vec3(.0012,.0023,.0075)+.22*step(.987,seed)*pin*vec3(.68,.81,1.);
      float band=exp(-abs(dot(dir,normalize(vec3(.46,.19,.61))))*14.);
      space+=band*vec3(.004,.006,.012)*(.28+.72*hashSpace(floor(sphere*86.)));

      float radius=1.+max(3.,uAltitude)/4800.;
      float limb=sqrt(max(0.,1.-1./(radius*radius)));
      float down=-dir.y;
      float air=exp(-abs(down-limb)*49.)*(.46+.54*max(0.,dot(dir,sun)));
      space+=air*vec3(.020,.093,.203);
      if(down>limb){
        float t=radius*down-sqrt(max(0.,1.-radius*radius*(1.-down*down)));
        vec3 n=normalize(vec3(t*dir.x,radius+t*dir.y,t*dir.z));
        float day=smoothstep(-.28,.68,dot(n,sun));
        vec2 map=mat2(.91,-.41,.41,.91)*n.xz;
        vec3 cities=texture2D(uOrbitLights,map*vec2(.5,-.5)+.5).rgb;
        float clouds=smoothstep(.35,.8,sin(n.x*19.+sin(n.z*11.))*.44+sin(n.z*25.+n.x*9.)*.30);
        vec3 ground=mix(vec3(.006,.010,.018),vec3(.11,.14,.18),day);
        ground+=clouds*mix(vec3(.013,.018,.024),vec3(.11,.13,.14),day);
        ground+=pow(cities,vec3(1.65))*(.86-.65*day)*(1.-.38*clouds);
        float rim=pow(1.-sqrt(clamp((down-limb)/(1.-limb),0.,1.)),5.);
        space=mix(ground,vec3(.039,.133,.237),rim*.70);
      }
      gl_FragColor=vec4(mix(mix(c,night,uNight),space,uSpace),1.);
      #include <colorspace_fragment>
    }`
}));
sky.frustumCulled=false;
sky.renderOrder=-10;
scene.add(sky);

const shapeCache=new Map<string, THREE.BufferGeometry>();
function makeGeometry(name: string){
  if(!name) return hullMesh;
  const cached=shapeCache.get(name);
  if(cached) return cached;
  const model=shapes[name], points: number[]=[],normals: number[]=[],tints: number[]=[];
  model.faces.forEach((face,i)=>{
    const normal=model.normals[i];
    const paint=model.paint?.[i]??[1,1,1];
    const shade=model.paint?.[i] ? .64+Math.max(0,normal[1])*.34+Math.max(0,normal[2])*.14:1;
    for(let j=1;j<face.length-1;j++){
      for(const index of [face[0],face[j],face[j+1]]){
        points.push(...model.points[index]);
        normals.push(...normal);
        tints.push(...paint.map(v=>Math.max(.14,v)*shade));
      }
    }
  });
  const result=new THREE.BufferGeometry();
  result.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  result.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  result.setAttribute("aTint",new THREE.Float32BufferAttribute(tints,3));
  result.setAttribute("color",result.attributes.aTint);
  shapeCache.set(name,result);
  return result;
}
const solidTint=new Float32Array(hullMesh.attributes.position.count*3).fill(1);
hullMesh.setAttribute("aTint",new THREE.Float32BufferAttribute(solidTint,3));
const vehicle = new THREE.Group();
scene.add(vehicle);
const hull=new THREE.Mesh(makeGeometry("pilot"),new THREE.MeshBasicMaterial({color:0x9caab2,vertexColors:true}));
hull.scale.set(3.1,1.58,4.92);
vehicle.add(hull);
for(const s of [-1,1]){
  const engineHousing=new THREE.Mesh(makeGeometry("oct"),new THREE.MeshBasicMaterial({color:0x465b68}));
  engineHousing.position.set(s*1.18,-.07,-1.17);
  engineHousing.scale.set(.86,.64,2.61);
  engineHousing.userData.shape="oct";
  vehicle.add(engineHousing);
  const fairing=new THREE.Mesh(makeGeometry("bridgeKeel"),new THREE.MeshBasicMaterial({color:0x768c98}));
  fairing.position.set(s*1.06,.08,-.12);
  fairing.scale.set(.93,.32,2.43);
  fairing.userData.shape="bridgeKeel";
  vehicle.add(fairing);
  const vent=new THREE.Mesh(makeGeometry("bulkhead"),new THREE.MeshBasicMaterial({color:0x354956}));
  vent.position.set(s*.82,.51,-1.23);
  vent.scale.set(.32,.33,1.30);
  vent.userData.shape="bulkhead";
  vehicle.add(vent);
  for(const end of [-1,1]){
    const lamp=new THREE.Mesh(hullMesh,new THREE.MeshBasicMaterial({color:end<0?0xff785b:0xc2f7ff}));
    lamp.position.set(s*(end<0?1.14:.36),-.10,end<0?-2.43:2.17);
    lamp.scale.set(end<0?.46:.27,.15,.13);
    lamp.userData.emissive=true;
    vehicle.add(lamp);
  }
}

type RenderSector = { cx?: number; cz?: number; renderBaseY?: number; bands: WorldBox[][]; detailed?: boolean };
type RenderSlice = { id: number; boxes: WorldBox[]; bottom: number; top: number };
const SLICE_HEIGHT=768;
const citySlices=new WeakMap<WorldBox[][],RenderSlice[]>();
const coarseShapes: Record<string,string>={
  streetDeck:"streetDeckLow", streetDeckOpening:"streetDeckLow", atriumPanel:"atriumPanel", shaftFoundation:"shaftFoundation",
  deckHaunch:"bridgeKeel", towerShoulder:"flare", civicShell:"oct", facadePier:"oct", industrialShell:"oct",
  spireCrown:"steeple", spire:"steeple", observatory:"oct", rotunda:"oct", vault:"oct", crownArch:"crownArch",
  shaftWall:"shaftWall", shaftRail:"shaftRail", shaftGate:"shaftGate", shaftFloor:"shaftFloor",
  oct:"oct", octRim:"octRim", rotundaRim:"octRim", bridgeKeel:"bridgeKeel", grade:"grade",
};

function renderSector(sector: RenderSector & { ox: number; oz: number }) {
  const group=new THREE.Group();
  if(!webgl) return group;
  group.position.set(sector.ox-origin.x,(sector.renderBaseY??0)-origin.y,sector.oz-origin.z);
  scene.add(group);
  return group;
}
function activeBands(band: number){
  return [Math.max(0,band-1),Math.min(TOP,band+1)];
}
function renderSlice(y: number){return Math.floor(y/SLICE_HEIGHT);}
function renderShape(shape: string,detailed?: boolean){return detailed===false?coarseShapes[shape]??"":shape;}

function visibleSlices(sector: RenderSector,band: number,slice?: number){
  if(slice===undefined){
    const [first,last]=activeBands(band),groups: RenderSlice[]=[];
    for(let i=first;i<=last;i++){
      if(sector.bands[i].length) groups.push({id:i,boxes:sector.bands[i],bottom:-Infinity,top:Infinity});
    }
    return groups;
  }
  let slices=citySlices.get(sector.bands);
  if(!slices){
    const groups=new Map<number,RenderSlice>();
    for(const level of sector.bands) for(const box of level){
      const id=renderSlice(box.y);
      let group=groups.get(id);
      if(!group) groups.set(id,group={id,boxes:[],bottom:Infinity,top:-Infinity});
      const extent=.5*(box.h+Math.abs(Math.sin(box.roll))*box.w);
      group.bottom=Math.min(group.bottom,box.y-extent);
      group.top=Math.max(group.top,box.y+extent);
      group.boxes.push(box);
    }
    slices=[...groups.values()];
    citySlices.set(sector.bands,slices);
  }
  const reach=sector.detailed?6800:1650;
  const bottom=slice*SLICE_HEIGHT-reach,top=(slice+1)*SLICE_HEIGHT+reach;
  return slices.filter(group=>group.top>=bottom && group.bottom<=top);
}
function drawBands(sector: RenderSector & { mesh: THREE.Group },band: number,slice?: number){
  const groups=visibleSlices(sector,band,slice);
  const needed=new Set(groups.map(group=>group.id));
  const loaded=new Set<number>();
  for(const node of [...sector.mesh.children]){
    if(needed.has(node.userData.band)) loaded.add(node.userData.band);
    else removeBand(sector.mesh,node);
  }
  for(const group of groups){
    if(loaded.has(group.id)) continue;
    const node=new THREE.Group();
    node.userData.band=group.id;
    const batches=new Map<string, WorldBox[]>();
    for(const box of group.boxes){
      const shape=renderShape(box.shape,sector.detailed);
      const key=box.material===MAT.glazing?"glazing:"+shape:shape;
      let batch=batches.get(key);
      if(!batch) batches.set(key,batch=[]);
      batch.push(box);
    }
    for(const boxes of batches.values()){
      const shape=renderShape(boxes[0].shape,sector.detailed);
      const geometry=makeGeometry(shape).clone();
      geometry.setAttribute("aKind",new THREE.InstancedBufferAttribute(Float32Array.from(boxes,b=>b.material),1));
      geometry.setAttribute("aStorey",new THREE.InstancedBufferAttribute(Float32Array.from(boxes,b=>b.storey||0),1));
      geometry.setAttribute("aOwner",new THREE.InstancedBufferAttribute(Float32Array.from(boxes,b=>b.owner||0),1));
      geometry.setAttribute("aVariation",new THREE.InstancedBufferAttribute(Float32Array.from(boxes,b=>
        (hash([sector.cx,sector.cz,Math.round(b.x/5),Math.round(b.y/12),Math.round(b.z/5),b.material].join("/"))%251)/250),1));
      const mesh=new THREE.InstancedMesh(geometry,boxes[0].material===MAT.glazing?glazingMaterial:material,boxes.length);
      const baseY=sector.renderBaseY??0;
      const matrices=mesh.instanceMatrix.array;
      const compose=composeMatrices;
      const composed=compose && matrices instanceof Float32Array;
      if(composed) compose(boxes,baseY,matrices);
      boxes.forEach((b,index)=>{
        if(!composed){
          dummy.position.set(b.x,b.y-baseY,b.z);
          dummy.rotation.set(0,b.angle,b.roll,"YXZ");
          dummy.scale.set(b.w,b.h,b.d);
          dummy.updateMatrix();
          mesh.setMatrixAt(index,dummy.matrix);
        }
        mesh.setColorAt(index,color.setHex(b.color));
      });
      mesh.computeBoundingSphere();
      node.add(mesh);
    }
    sector.mesh.add(node);
  }
}
function removeBand(group: THREE.Group,node: THREE.Object3D){
  group.remove(node);
  for(const mesh of node.children){
    if(!(mesh instanceof THREE.InstancedMesh)) continue;
    mesh.geometry.dispose();
    mesh.dispose();
  }
}
function discardSector(sector: { mesh: THREE.Group | null }) {
  if(!webgl || !sector.mesh) return;
  scene.remove(sector.mesh);
  for(const node of [...sector.mesh.children]) removeBand(sector.mesh,node);
}
function resize() {
  const {clientWidth:w,clientHeight:h}=view;
  if (!w || !h || !engine) return;
  camera.aspect=w/h;
  camera.fov=w<h ? 81:73;
  camera.updateProjectionMatrix();
  if(webgl) engine.setPixelRatio(Math.min(devicePixelRatio,1.35)*graphics.scale);
  engine.setSize(w,h,false);
}
function initializeRenderer(canvasRenderer: () => Renderer){
  engine??=canvasRenderer();
  if(webgl) void loadMatrixComposer().then(compose=>{composeMatrices=compose;});
  engine.setPixelRatio(Math.min(devicePixelRatio,webgl?1.35:1));
  engine.outputColorSpace = THREE.SRGBColorSpace;
  view.append(engine.domElement);
  window.addEventListener("resize",resize);
  resize();
}

export {
  view, webgl, webglEngine, engine, scene, camera, origin, color, hullMesh, dummy, fogTone, grade, hiddenOwner,
  roomClipCenter, roomClipSize, roomClipHeading, nightSky, spaceMix, skyAltitude, lightLevel,
  cityMist, mistTime, fogStrength, enclosedCity, cityEdge, layerAir, updateLayerAir, neighboringTier,
  reflectionMask, shadowStrength, shadowDepth, shadowMatrix, loader, material, sky, makeGeometry,
  vehicle, hull, renderSector, renderSlice, renderShape, visibleSlices, drawBands, removeBand, discardSector, resize,
  initializeRenderer,
};
export type { Renderer };
