import type {BufferGeometry,InstancedMesh} from 'three';
import {Attribute,BranchSurface,Geometry,Irradiance,attribute,colorNode,float,modelWorldMatrix,normalWorld,positionWorld,reference,scenePalette,treeRadiance,treeTime,treeWarmth,vec4,Vector3} from '../vendor/memory/assets/index-BwD7J03l.js';
import type {Kind} from './family-data';
import {sculptColors,type Volume} from './volume';

/** 用作者法线和原始色料建枝上曲面，遮蔽和表面光泽独立送入着色器。 */
export function branchGeometry(volume:Volume,kind:Kind,ink:number):BufferGeometry{
  const geometry=new Geometry();
  const finish=new Float32Array(volume.occlusion.length*2);
  for(let i=0;i<volume.occlusion.length;i++){
    finish[2*i]=volume.occlusion[i]/255;
    finish[2*i+1]=volume.gloss[i]/255;
  }
  geometry.setAttribute('position',new Attribute(volume.positions,3));
  geometry.setAttribute('normal',new Attribute(Float32Array.from(volume.normals,n=>n/32767),3));
  geometry.setAttribute('color',new Attribute(sculptColors(volume,kind,ink,'linear'),3));
  geometry.setAttribute('branchFinish',new Attribute(finish,2));
  geometry.setIndex(new Attribute(volume.indices,1));
  return geometry;
}

/** 从实际灯串中只取灯泡。为每个挂点预选最近一颗，以免逐帧遍历灯串。 */
export function readBranchBulbs(ribbons:InstancedMesh){
  const geometry=ribbons.geometry,anchors=geometry.getAttribute('aRibbonAnchor');
  const kinds=geometry.getAttribute('aRibbonKind'),params=geometry.getAttribute('aRibbonParams');
  const bulbs=Array.from({length:anchors.count},(_,i)=>i).filter(i=>kinds.getX(i)===1).map(i=>({
    position:new Vector3(anchors.getX(i),anchors.getY(i),anchors.getZ(i)),phase:params.getY(i),chain:params.getZ(i)
  }));
  return (x:number,y:number,z:number)=>{
    const anchor=new Vector3(x,y,z);
    return bulbs.reduce((near,bulb)=>anchor.distanceToSquared(bulb.position)<anchor.distanceToSquared(near.position)?bulb:near);
  };
}

/** 共享树景月光与半球光，并把挂点水晶和灯串的局部漫反射送入同一光照计算。 */
export function createBranchMaterial():InstanceType<typeof BranchSurface>{
  const material=new BranchSurface({vertexColors:true,metalness:0,fog:true});
  material.name='枝上奶娃';
  const finish=attribute('branchFinish','vec2');
  material.roughnessNode=float(.9).sub(finish.y.mul(.65));
  material.aoNode=finish.x;

  const lamp=reference('userData.branchLamp','vec3',null);
  const crystal=reference('userData.crystalTint','vec3',null);
  const toLamp=modelWorldMatrix.mul(vec4(lamp,1)).xyz.sub(positionWorld);
  const distanceSquared=toLamp.dot(toLamp).max(.0001);
  const facing=normalWorld.dot(toLamp.div(distanceSquared.sqrt())).mul(.65).add(.35).clamp(0,1);
  // 水晶是透明发光几何；按挂点位置近似灯串与水晶的反照，沿距离衰减到零。
  const lampColor=treeWarmth(colorNode(scenePalette.garlandGold).mul(.65).add(crystal.mul(.35)));
  const crystalLight=lampColor.mul(facing).mul(2.5).div(distanceSquared.mul(5).add(1));

  const bulb=reference('userData.bulbPosition','vec3',null);
  const phase=reference('userData.bulbPhase','float',null),chain=reference('userData.bulbChain','float',null);
  const toBulb=modelWorldMatrix.mul(vec4(bulb,1)).xyz.sub(positionWorld);
  const bulbDistance=toBulb.dot(toBulb).max(.0001);
  const bulbFacing=normalWorld.dot(toBulb.div(bulbDistance.sqrt())).mul(.5).add(.5).clamp(0,1);
  // 复用原场景灯泡的时间、相位和链号；将近邻灯串当作有宽度的光源，柔化背光。
  const pulse=treeTime.mul(1.35).add(phase.mul(1.7)).sin().mul(.5).add(.5).pow(1.6).mul(.5).add(.68);
  const garnet=chain.sub(1).clamp(0,1).mul(.35);
  const bulbColor=treeWarmth(colorNode(scenePalette.silverWarm).mul(garnet.oneMinus()).add(colorNode(scenePalette.garnetGlow).mul(garnet)));
  const ribbonLight=bulbColor.mul(pulse).mul(bulbFacing.mul(.78).add(.22)).mul(1.65).div(bulbDistance.mul(3).add(1));
  const below=normalWorld.y.negate().max(0);
  const meadowLight=colorNode(scenePalette.iceTeal).mul(.45).add(colorNode(scenePalette.grassTip).mul(.55))
    .mul(below).mul(.48).div(positionWorld.y.max(0).mul(.5).add(1));
  material.setupLightMap=()=>new Irradiance(crystalLight.add(ribbonLight).mul(treeRadiance).add(meadowLight));
  return material;
}
