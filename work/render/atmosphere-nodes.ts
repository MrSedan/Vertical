import { BackSide, Color, Mesh, SphereGeometry, type Scene, type Texture } from "three/webgpu";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, abs, atan2, cos, exp, fog, hash, mix, normalize, positionLocal, positionView, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { canyonFogRange, lowerFogColor, sunColor, sunDirection } from "./atmosphere.ts";

const fogTone=new Color();
const grade=uniform(0);
const nightSky=uniform(0);
const spaceMix=uniform(0);
const skyAltitude=uniform(0);
const enclosedCity=uniform(0);
const fogStrength=uniform(1);
const fogDatum=uniform(0);

const sun=uniform(sunDirection);
const warmSolar=uniform(sunColor);
const upperFog=uniform(new Color(0xab9980));
const lowerFog=uniform(lowerFogColor);
const fogTint=uniform(fogTone);

function installAtmosphere(scene: Scene,orbitTexture: Texture){
  const height=fogDatum.sub(positionWorld.y).div(canyonFogRange).saturate();
  const atmosphericDepth=positionView.length().mul(
    mix(.00055,.00022,grade).add(height.mul(height).mul(.015))
  ).mul(fogStrength);
  const cityDepth=height.greaterThanEqual(1).select(1,exp(atmosphericDepth.negate()).oneMinus());
  const spaceDepth=smoothstep(750,6600,positionView.length()).mul(.88);
  scene.fogNode=fog(
    mix(mix(mix(upperFog,fogTint,nightSky.add(enclosedCity).saturate()),lowerFog,height),fogTint,spaceMix),
    mix(cityDepth,spaceDepth,spaceMix)
  );

  const material=new MeshBasicNodeMaterial({side:BackSide,depthWrite:false,fog:false});
  material.colorNode=Fn(()=>{
    const ray=normalize(positionLocal).toVar();
    const above=ray.y.max(0).toVar();
    const cosTheta=ray.dot(sun).clamp(-1,1).toVar();
    const rayleigh=cosTheta.mul(cosTheta).add(1).mul(.0597);
    const g=.76;
    const mie=cosTheta.mul(-2*g).add(1+g*g).pow(-1.5).mul((1-g*g)*.033);
    const opticalLength=above.mul(7).add(.9).reciprocal();
    const scattered=vec3(.30,.53,1).mul(rayleigh).mul(exp(above.mul(-.65)))
      .add(warmSolar.mul(mie).mul(opticalLength)).add(vec3(.045,.09,.19));
    const haze=exp(above.mul(-6.5));
    const cirrusBand=smoothstep(.12,.25,above).mul(smoothstep(.25,.52,above).oneMinus());
    const cirrus=smoothstep(.26,.64,sin(ray.x.mul(41).add(ray.z.mul(19))).mul(.41)
      .add(sin(above.mul(103).add(ray.x.mul(7))).mul(.32))).mul(cirrusBand);
    const day=mix(scattered,upperFog, haze.mul(.66))
      .add(warmSolar.mul(cirrus).mul(.125))
      .add(warmSolar.mul(smoothstep(.99965,.99979,cosTheta)).mul(8));
    const azimuth=atan2(ray.x,ray.z);
    // The shader hash converts its seed to uint, so keep both cell coordinates positive.
    const cells=vec2(azimuth.add(Math.PI),ray.y.add(1)).mul(vec2(848/(2*Math.PI),135));
    const seed=hash(cells.floor().dot(vec2(12497,8423)));
    const star=smoothstep(.95,.995,seed).mul(smoothstep(.018,.10,cells.fract().sub(.5).length()).oneMinus());
    const night=mix(vec3(.018,.035,.065),vec3(.002,.006,.02),above).add(star.mul(.38));
    const sky=mix(day,night,nightSky);
    const stratosphere=mix(fogTint.mul(.54),sky,smoothstep(-.30,.085,ray.y)).toVar();
    const radius=skyAltitude.max(3).div(4800).add(1);
    const limb=radius.reciprocal().pow(2).oneMinus().max(0).sqrt();
    const down=ray.y.negate();
    const border=exp(abs(down.sub(limb)).mul(-56));
    const space=vec3(.0012,.0023,.0075).add(star.mul(.75))
      .add(vec3(.014,.077,.23).mul(border)).toVar();
    const groundDistance=radius.mul(down).sub(radius.pow(2).mul(down.pow(2).oneMinus()).oneMinus().max(0).sqrt());
    const groundNormal=ray.mul(groundDistance).add(vec3(0,radius,0)).normalize().toVar();
    const cityUV=groundNormal.xz.mul(vec2(.5,-.5)).add(.5);
    const daylight=smoothstep(-.2,.6,groundNormal.dot(sun));
    const cities=texture(orbitTexture,cityUV).rgb.pow(1.65).mul(daylight.mul(-.68).add(.86));
    const clouds=smoothstep(.35,.8,sin(groundNormal.x.mul(19).add(sin(groundNormal.z.mul(11)))).mul(.44)
      .add(cos(groundNormal.z.mul(25).add(groundNormal.x.mul(9))).mul(.30)));
    const ground=mix(vec3(.006,.010,.018),vec3(.09,.12,.17),daylight).add(cities)
      .add(vec3(.075,.12,.17).mul(clouds).mul(daylight.add(.1)));
    space.assign(down.greaterThan(limb).select(ground.add(vec3(.014,.077,.23).mul(border)),space));
    return mix(mix(stratosphere,fogTint.mul(.43),enclosedCity),space,spaceMix);
  })();
  const sky=new Mesh(new SphereGeometry(6400,28,16),material);
  sky.frustumCulled=false;
  sky.renderOrder=-10;
  scene.add(sky);
  return sky;
}

export { enclosedCity, fogDatum, fogStrength, fogTone, grade, installAtmosphere, nightSky, skyAltitude, spaceMix };
