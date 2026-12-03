import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MATERIAL_DURASTEEL, MATERIAL_TRANSPARISTEEL } from "../render/materials.ts";
import type { Building } from "../world/world-types.ts";

type CityInteriorRole = "hangar" | "concourse" | "vault";
type RoomDimensions = { width: number; depth: number; height: number };
type RoomPart = [x: number, y: number, z: number, w: number, h: number, d: number, roll?: number];

function cityInteriorRole(building: Pick<Building,"program" | "entryFloor" | "orbit">,floor: number,height: number): CityInteriorRole | null {
  if(building.orbit) return null;
  const {program}=building;
  if(program==="repair" && floor===(building.entryFloor??0) && height>=8) return "hangar";
  if((program==="civic" || program==="canyon" || program==="market") && height>=8.3) return "concourse";
  if(program==="buried" || program==="service" && floor>=2) return "vault";
  return null;
}

function buildCityInteriorVisuals(role: CityInteriorRole,{width,depth,height}: RoomDimensions){
  const group=new THREE.Group(),geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
  const box=new THREE.BoxGeometry(1,1,1);
  const octagon=new THREE.CylinderGeometry(.5,.5,1,8);
  octagon.rotateY(Math.PI/8);
  const dummy=new THREE.Object3D();
  const steel=new THREE.MeshStandardMaterial(MATERIAL_DURASTEEL);
  const white=emissive(0xf6faff,2.4),cyan=emissive(0x71e5fc,1.8);
  const W=width/2,D=depth/2;

  function emissive(color: number,intensity: number){
    return new THREE.MeshStandardMaterial({color:0x000000,emissive:color,emissiveIntensity:intensity});
  }

  function batch(name: string,parts: RoomPart[],material: THREE.Material,geometry: THREE.BufferGeometry=box){
    const mesh=new THREE.InstancedMesh(geometry,material,parts.length);
    mesh.name=name;
    for(const [index,[x,y,z,w,h,d,roll=0]] of parts.entries()){
      dummy.position.set(x,y,z);
      dummy.scale.set(w,h,d);
      dummy.rotation.z=roll;
      dummy.updateMatrix();
      mesh.setMatrixAt(index,dummy.matrix);
    }
    mesh.computeBoundingSphere();
    geometries.add(geometry);
    materials.add(material);
    group.add(mesh);
  }

  function mount(name: string,geometry: THREE.BufferGeometry,material: THREE.Material,x: number,y: number,z: number){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;
    mesh.position.set(x,y,z);
    geometries.add(geometry);
    materials.add(material);
    group.add(mesh);
    return mesh;
  }

  function hangar(){
    const floor: RoomPart[]=[],arches: RoomPart[]=[],pipes: RoomPart[]=[],gantry: RoomPart[]=[];
    const whiteLights: RoomPart[]=[],amberLights: RoomPart[]=[];
    const openingWidth=Math.min(28,width*.74),openingHeight=Math.min(9,height*.71);
    const rear=-D+.36,deckLine=Math.min(W*.25,5.2);
    const field=new THREE.MeshBasicMaterial({color:0x00f0ff,opacity:.15,transparent:true,depthWrite:false,side:THREE.DoubleSide});
    mount("Containment field",new THREE.PlaneGeometry(openingWidth,openingHeight),field,0,openingHeight/2,rear);
    const wing=(width-openingWidth)/2,beamTop=height-openingHeight;
    batch("Containment bulkhead",[
      [-W+wing/2,height/2,rear,wing,height,.52],[W-wing/2,height/2,rear,wing,height,.52],
      [0,openingHeight+beamTop/2,rear,openingWidth,beamTop,.52],
    ],steel);
    batch("Containment field perimeter",[
      [-openingWidth/2,openingHeight/2,rear+.29,.11,openingHeight,.09],
      [openingWidth/2,openingHeight/2,rear+.29,.11,openingHeight,.09],
      [0,openingHeight,rear+.29,openingWidth,.12,.09],
      [0,.054,rear+.29,openingWidth,.10,.15],
    ],cyan);
    const plates=Math.ceil(depth/6),plateDepth=depth/plates;
    for(let i=0;i<plates;i++){
      const z=-D+(i+.5)*plateDepth;
      for(const side of [-1,1]){
        floor.push([side*W*.5,.039,z,W-.095,.055,plateDepth-.085]);
        whiteLights.push([side*deckLine,.076,z,.42,.045,.66]);
      }
    }
    const archY=Math.min(height*.77,height-1),corner=Math.min(W*.38,5);
    for(const z of [-D*.77,-D*.35,D*.13,D*.58]){
      arches.push([0,height-.53,z,width-2*corner,.82,.9]);
      for(const side of [-1,1]){
        const x=side*(W-corner*.5);
        arches.push([side*(W-.67),archY/2,z,1.1,archY,1.1]);
        const rise=height-.53-archY,dx=corner-.67;
        arches.push([x-.335*side,archY+rise/2,z,Math.hypot(dx,rise),.84,.93,Math.atan2(-side*rise,dx)]);
        amberLights.push([side*(W-1.26),Math.min(4.4,height*.5),z,.12,.23,.49]);
      }
    }
    const railHeight=height-1.6,cradleY=railHeight-Math.min(height*.25,3.8);
    for(const side of [-1,1]){
      for(const rise of [0,.25]) pipes.push([side*(W-1.33),archY+rise,0,.18,.18,depth-.95]);
      gantry.push([side*deckLine,railHeight,0,.4,.5,depth-1.6]);
      for(const z of [-D*.51,D*.17]){
        gantry.push([side*deckLine,(railHeight+cradleY)/2,z,.17,railHeight-cradleY,.19]);
        gantry.push([side*deckLine,cradleY-.50,z,.62,1.3,1.34]);
        amberLights.push([side*deckLine,cradleY-.23,z+.72,.45,.16,.09]);
      }
    }
    for(const z of [-D*.51,D*.17]) gantry.push([0,cradleY,z,deckLine*2+.63,.53,1.32]);
    batch("Polished durasteel floor plates",floor,new THREE.MeshStandardMaterial({color:0x181d24,metalness:.9,roughness:.16}));
    batch("Structural arches",arches,steel);
    batch("Yellow hydraulic pipes",pipes,new THREE.MeshStandardMaterial({color:0xd9a329,metalness:.33,roughness:.36}));
    batch("Gantry rails and repair cradles",gantry,steel);
    batch("Floor spotlights",whiteLights,white);
    batch("Bulkhead status lamps",amberLights,emissive(0xffa93e,2.4));
  }

  function concourse(){
    const wallHeight=height-.3,rear=-D+.22;
    const glazing=new THREE.MeshStandardMaterial({color:MATERIAL_TRANSPARISTEEL.color,roughness:MATERIAL_TRANSPARISTEEL.roughness,
      metalness:.16,opacity:.19,transparent:true,depthWrite:false,side:THREE.DoubleSide});
    mount("Transparisteel curtain wall",new THREE.PlaneGeometry(width-.08,wallHeight),glazing,0,wallHeight/2,rear);
    const supports: RoomPart[]=[],mullions: RoomPart[]=[],screens: RoomPart[]=[],graphics: RoomPart[]=[];
    const glazingLights: RoomPart[]=[],intervals=Math.ceil(width/7.5);
    for(let i=0;i<=intervals;i++) mullions.push([(i/intervals-.5)*(width-.5),wallHeight/2,rear+.06,.20,wallHeight,.22]);
    mullions.push([0,.045,rear+.06,width-.20,.09,.26],[0,wallHeight-.09,rear+.06,width-.20,.18,.24]);
    for(const side of [-1,1]){
      for(const row of [-.70,-.34,.10,.55]){
        supports.push([side*(W-.91),height*.48,D*row,1.68,height*.96,1.60]);
      }
      const x=side*Math.min(6.7,W*.43);
      screens.push([x,3.12,rear+.26,3.4,1.75,.28],[x,1.09,rear+.31,1.02,1.04,.38]);
      glazingLights.push([x,3.17,rear+.42,3.05,1.40,.035],[x,1.23,rear+.53,.78,.42,.03]);
      graphics.push([x-.62,3.48,rear+.446,1.63,.081,.017],[x-.78,3.18,rear+.446,1.28,.071,.017],
        [x-.91,2.89,rear+.446,1.02,.067,.017],[x+.95,3.17,rear+.446,.63,.94,.017]);
    }
    batch("Octagonal durasteel columns",supports,steel,octagon);
    batch("Curtain wall mullions",mullions,steel);
    batch("Wall terminal housings",screens,steel);
    batch("Holographic information displays",glazingLights,emissive(0x084d68,1.2));
    batch("Security terminal graphics",graphics,cyan);
  }

  function vault(){
    const ceiling=Math.min(2.6,height-.3),end=D-8,mid=(end-D)/2,span=D+end;
    const iron=new THREE.MeshStandardMaterial({color:0x413230,metalness:.40,roughness:.87});
    batch("Vault ceiling",[[0,ceiling+.12,mid,width+.02,.24,span]],iron);
    const sodium=emissive(0xff9520,2.5),emergency=emissive(0xff1810,2.5);
    const plates: RoomPart[]=[],hatches: RoomPart[]=[],coolant: RoomPart[]=[],grating: RoomPart[]=[];
    const oil: RoomPart[]=[],lamps: RoomPart[]=[],beacons: RoomPart[]=[],cables: THREE.BufferGeometry[]=[];
    for(const side of [-1,1]){
      const wall=side*(W-.34),pipe=side*(W-.86);
      const count=Math.ceil(span/4),length=span/count;
      for(let i=0;i<count;i++){
        const z=-D+(i+.5)*length;
        plates.push([wall,1.1,z,.14,2.2,length-.11]);
        coolant.push([pipe,2.14,z,.27,.25,length-.04]);
        if(i%3!==1){
          hatches.push([wall-side*.13,1.4,z,.15,.86,length*.60]);
        }else{
          hatches.push([wall-side*.25,1.05,z+length*.21,.13,.10,length*.48,-side*.22]);
          grating.push([pipe-side*.3,.034,z,1.05,.043,length*.75]);
          oil.push([pipe-side*.43,.065,z,1.03,.024,length*.67]);
        }
        for(let cable=0;cable<3;cable++){
          const x=pipe-side*(.34+cable*.13);
          const route=new THREE.CatmullRomCurve3([
            new THREE.Vector3(x,ceiling,z-length*.46),new THREE.Vector3(x+side*.07,ceiling-.37+cable*.07,z),
            new THREE.Vector3(x,ceiling,z+length*.46),
          ]);
          cables.push(new THREE.TubeGeometry(route,7,.035,5,false));
        }
      }
      for(const z of [mid-span*.36,mid-span*.07,mid+span*.24]) lamps.push([side*(W-1.32),ceiling-.14,z,.56,.14,.23]);
      beacons.push([side*(W-.65),1.96,mid+span*.42,.23,.17,.42]);
    }
    batch("Corroded iron plates",plates,iron);
    batch("Inspection hatch panels",hatches,new THREE.MeshStandardMaterial({color:0x684731,metalness:.51,roughness:.8}));
    batch("Coolant ducts",coolant,new THREE.MeshStandardMaterial({color:0x4d6357,metalness:.38,roughness:.63}));
    batch("Puddle gratings",grating,steel);
    batch("Synthetic oil puddles",oil,new THREE.MeshStandardMaterial({color:0x161b1f,metalness:.85,roughness:.15}),octagon);
    mount("Hanging cables",mergeGeometries(cables),new THREE.MeshStandardMaterial({color:0x282522,roughness:.92}),0,0,0);
    for(const geometry of cables) geometry.dispose();
    batch("Sodium fixtures",lamps,sodium);
    batch("Emergency strobes",beacons,emergency);
    const vapor=smokeTexture();
    const steam=new THREE.Group();
    steam.name="Steam";
    group.add(steam);
    for(let i=0;i<5;i++){
      const material=new THREE.SpriteMaterial({map:vapor,color:0xbbd8d1,transparent:true,depthWrite:false});
      materials.add(material);
      steam.add(new THREE.Sprite(material));
    }
    return {update(now: number){
      const t=now*.001,jitter=Math.sin(t*37)*Math.sin(t*31);
      sodium.emissiveIntensity=jitter>.76?.86:3.1;
      emergency.emissiveIntensity=t%1.5<.19?3.5:.21;
      const pulse=t%5;
      steam.visible=pulse<1.6;
      if(steam.visible) for(const [index,sprite] of (steam.children as THREE.Sprite[]).entries()){
        const age=(pulse*.8+index*.17)%1;
        sprite.position.set(-W+1.17+age*.40,.48+1.17*age,mid-span*.22+Math.sin(index)*age*.4);
        sprite.scale.setScalar(.23+age*.84);
        sprite.material.opacity=.29*Math.sin(Math.PI*age)*Math.sin(Math.PI*pulse/1.6);
      }
    },dispose(){vapor.dispose();}};
  }

  const animation=role==="vault"?vault():null;
  if(role==="hangar") hangar();
  if(role==="concourse") concourse();
  return {group,update(now: number){animation?.update(now);},dispose(){
    animation?.dispose();
    for(const geometry of geometries) geometry.dispose();
    for(const material of materials) material.dispose();
    for(const object of group.children) if(object instanceof THREE.InstancedMesh) object.dispose();
  }};
}

function smokeTexture(){
  const size=32,texels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1;
    const edge=Math.max(0,1-u*u-v*v),grain=.84+.16*Math.sin(x*.71+y*.38)*Math.cos(y*.67-x*.27);
    texels.set([255,255,255,Math.round(255*edge**2*grain)],(y*size+x)*4);
  }
  const texture=new THREE.DataTexture(texels,size,size);
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

export { buildCityInteriorVisuals, cityInteriorRole, smokeTexture };
export type { CityInteriorRole };
