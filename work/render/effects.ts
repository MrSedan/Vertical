import * as THREE from "three";
import { state } from "../game/play.ts";
import { graphics } from "../ui/preferences.ts";
import {
  camera, engine, origin, reflectionMask, scene, shadowDepth, shadowMatrix, shadowStrength, sky,
  webglEngine,
} from "./render.ts";
import { galleryAt } from "../world/shafts.ts";
import { LEVELS, TOP } from "../world/world-constants.ts";
import type { Position } from "../world/world-types.ts";
import { levelAt, nearestShaft } from "../world/world.ts";

const uColor: THREE.IUniform<THREE.Texture | null>={value:null};
const uDepth: THREE.IUniform<THREE.DepthTexture | null>={value:null};
const postUniforms={
  uColor,uDepth,uProjection:{value:camera.projectionMatrix},
  uInverseProjection:{value:camera.projectionMatrixInverse},uUp:{value:new THREE.Vector3()},
  uLogFar:{value:Math.log2(camera.far+1)},uSsr:{value:0},uRays:{value:0},uDay:{value:0},uLight:{value:new THREE.Vector2()}
};
let postResources: ReturnType<typeof startPost> | undefined;
let shadowResources: {
  shadowTarget: THREE.WebGLRenderTarget;
  shadowCamera: THREE.OrthographicCamera;
  depthOnly: THREE.MeshDepthMaterial;
} | undefined;
let lastShadow=-Infinity;
const shadowOrigin=new THREE.Vector3(Infinity,Infinity,Infinity);
const renderSize=new THREE.Vector2();
const rayPoint=new THREE.Vector3();
const sunVector=new THREE.Vector3(-.57,.10,-.81).normalize();

function depthTarget(width: number,height: number){
  const target=new THREE.WebGLRenderTarget(width,height);
  target.depthTexture=new THREE.DepthTexture(width,height,THREE.UnsignedIntType);
  return target;
}
function startPost(){
  const sceneTarget=depthTarget(1,1);
  const postScene=new THREE.Scene();
  const postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const postMaterial=new THREE.ShaderMaterial({
    uniforms:postUniforms,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 vUV;
      void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:`
      uniform sampler2D uColor,uDepth;
      uniform mat4 uProjection,uInverseProjection;
      uniform vec3 uUp;
      uniform vec2 uLight;
      uniform float uLogFar,uSsr,uRays,uDay;
      varying vec2 vUV;
      vec3 unproject(vec2 uv,float depth){
        float distance=exp2(depth*uLogFar)-1.;
        float z=-uProjection[2][2]+uProjection[3][2]/distance;
        vec4 p=uInverseProjection*vec4(uv*2.-1.,z,1.);
        return p.xyz/p.w;
      }
      vec2 onscreen(vec3 p){
        vec4 q=uProjection*vec4(p,1.);
        return q.xy/q.w*.5+.5;
      }
      void main(){
        vec4 original=texture2D(uColor,vUV);
        vec3 result=original.rgb;
        float depth=texture2D(uDepth,vUV).r;
        float reflectivity=clamp(1.-original.a,0.,.6);
        if(uSsr>.5 && reflectivity>.02 && depth<.99999){
          vec3 start=unproject(vUV,depth);
          vec3 ray=reflect(normalize(start),uUp);
          float t=1.7;
          for(int i=0;i<27;i++){
            t+=1.2+float(i)*.45;
            vec3 q=start+ray*t;
            if(q.z>-.3) break;
            vec2 uv=onscreen(q);
            if(any(lessThan(uv,vec2(.007)))||any(greaterThan(uv,vec2(.993)))) break;
            float z=texture2D(uDepth,uv).r;
            if(z>=.999995) continue;
            float delta=unproject(uv,z).z-q.z;
            if(delta>.05 && delta<1.6+t*.13){
              float edge=clamp(min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))*11.,0.,1.);
              float weight=reflectivity*edge*(1.-smoothstep(20.,171.,t));
              result=mix(result,texture2D(uColor,uv).rgb,weight);
              break;
            }
          }
        }
        if(uRays>.001){
          vec2 stride=(uLight-vUV)/17.;
          vec2 tap=vUV;
          float acc=0.,weight=1.;
          for(int i=0;i<17;i++){
            tap+=stride;
            vec3 rgb=texture2D(uColor,clamp(tap,vec2(.0),vec2(1.))).rgb;
            float coverage=texture2D(uDepth,clamp(tap,vec2(.0),vec2(1.))).r;
            float energy=dot(rgb,vec3(.23,.66,.11));
            float opening=uDay>.5?step(.999998,coverage)*.64:0.;
            acc+=(opening+smoothstep(.42,.88,energy)*.58)*weight;
            weight*=.94;
          }
          float cone=pow(1.-smoothstep(.03,.72,length((vUV-uLight)*vec2(1.,.72))),2.);
          result+=mix(vec3(.34,.58,.66),vec3(.98,.77,.50),uDay)*acc*cone*uRays*.034;
        }
        gl_FragColor=vec4(result,1.);
        #include <colorspace_fragment>
      }`
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),postMaterial);
  quad.frustumCulled=false;
  postScene.add(quad);
  postUniforms.uColor.value=sceneTarget.texture;
  postUniforms.uDepth.value=sceneTarget.depthTexture;
  return {sceneTarget,postScene,postCamera};
}
function renderShadows(renderer: THREE.WebGLRenderer,now: number,p: Position){
  if(!graphics.shadows){
    shadowStrength.value=0;
    return;
  }
  if(!shadowResources){
    const shadowTarget=depthTarget(1024,1024);
    const shadowCamera=new THREE.OrthographicCamera(-144,144,144,-144,.5,452);
    const depthOnly=new THREE.MeshDepthMaterial();
    shadowResources={shadowTarget,shadowCamera,depthOnly};
    shadowDepth.value=shadowTarget.depthTexture;
  }
  const {shadowTarget,shadowCamera,depthOnly}=shadowResources;
  if(now-lastShadow>195 || !origin.equals(shadowOrigin)){
    const x=p.x-origin.x,y=p.y-origin.y,z=p.z-origin.z;
    const day=levelAt(p.y)===TOP;
    shadowCamera.position.set(x-85,y+(day?180:59),z-54);
    shadowCamera.lookAt(x,y+3,z);
    shadowCamera.updateMatrixWorld();
    shadowMatrix.value.multiplyMatrices(shadowCamera.projectionMatrix,shadowCamera.matrixWorldInverse);
    const previous=scene.overrideMaterial;
    scene.overrideMaterial=depthOnly;
    sky.visible=false;
    renderer.setRenderTarget(shadowTarget);
    renderer.render(scene,shadowCamera);
    renderer.setRenderTarget(null);
    sky.visible=true;
    scene.overrideMaterial=previous;
    lastShadow=now;
    shadowOrigin.copy(origin);
  }
  shadowStrength.value=levelAt(p.y)===TOP?.58:.34;
}
function lightScreenPosition(p: Position){
  const day=levelAt(p.y)===TOP;
  postUniforms.uDay.value=Number(day);
  if(day){
    rayPoint.copy(camera.position).addScaledVector(sunVector,5000);
  }else{
    const shaft=nearestShaft(state.seed,p);
    if(shaft.distance>355) return 0;
    const gallery=galleryAt(state.seed,p);
    const ceiling=LEVELS[levelAt(p.y)+1];
    const y=gallery?Math.max(p.y+14,gallery.y+18):ceiling.y-ceiling.depth+8;
    rayPoint.set(shaft.x-origin.x,y-origin.y,shaft.z-origin.z);
  }
  rayPoint.applyMatrix4(camera.matrixWorldInverse);
  if(rayPoint.z>=-1) return 0;
  rayPoint.applyMatrix4(camera.projectionMatrix);
  if(Math.abs(rayPoint.x)>1.24 || Math.abs(rayPoint.y)>1.26) return 0;
  postUniforms.uLight.value.set(rayPoint.x*.5+.5,rayPoint.y*.5+.5);
  return day?.85:.56;
}
function renderFrame(now: number,p: Position){
  if(!webglEngine){
    engine?.render(scene,camera);
    return;
  }
  renderShadows(webglEngine,now,p);
  camera.updateMatrixWorld();
  const rays=graphics.rays?lightScreenPosition(p):0;
  const post=graphics.ssr || rays>0;
  reflectionMask.value=Number(graphics.ssr);
  if(!post){
    webglEngine.render(scene,camera);
    return;
  }
  const {sceneTarget,postScene,postCamera}=postResources??=startPost();
  webglEngine.getDrawingBufferSize(renderSize);
  if(sceneTarget.width!==renderSize.x || sceneTarget.height!==renderSize.y){
    sceneTarget.setSize(renderSize.x,renderSize.y);
  }
  postUniforms.uUp.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
  postUniforms.uSsr.value=Number(graphics.ssr);
  postUniforms.uRays.value=rays;
  webglEngine.setRenderTarget(sceneTarget);
  webglEngine.render(scene,camera);
  webglEngine.setRenderTarget(null);
  webglEngine.render(postScene,postCamera);
}

export { renderFrame };
