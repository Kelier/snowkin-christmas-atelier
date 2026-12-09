import * as T from 'three/webgpu';
import {gzipSync} from 'node:zlib';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {MeshoptSimplifier} from 'meshoptimizer';
import {refineChefPigment} from './chef-pigment';
import {refineImportedSurface} from './role-surface';
import {fitFamilyProportions} from './family-calibration';
import {fitChefProportions} from './chef-calibration';
import {contactVisibility} from './sculpt-contact';
import {bakeFigure} from '../src/figure';
import {makeToy} from '../src/objects';
import {KINDS,DEFAULT_COLORS,COLORS,type Kind} from '../src/family-data';

const OUTPUT=process.env.SCULPT_OUT??'public/portraits';
// 导入视角按角色名绑定；图鉴或轮播重排不会改变某款的基准朝向。
const IMPORT_YAW:Record<Kind,number>={
  plain:1.02,baby:.11,egg:.015,mouse:.17,pink:1.05,dog:-.80,bean:.32,swirl:.30,milk:-.40,rooster:-.55,
  sigma:.36,cat:-.45,fish:.52,lop:.34,sun:.08,angel:-.79,hopper:.94,santa:-.47,deer:-.47,bunny:-.47
};
const SIGNATURE=0x32504c53;

/** 生成节日款的染色权重，只让帽饰、耳饰及领结受印色影响。 */
function festive(kind:Kind){
  const color=DEFAULT_COLORS[kind],geo=makeToy({kind,color}).geometry;
  const pos=geo.getAttribute('position'),paint=geo.getAttribute('color'),weight=new Float32Array(pos.count);
  const base=new T.Color(COLORS[color].hex),ix=geo.index!;
  for(const group of geo.groups){
    if(group.materialIndex!==1)continue;
    for(let n=group.start;n<group.start+group.count;n++){
      const v=ix.getX(n);
      weight[v]=Math.hypot(paint.getX(v)-base.r,paint.getY(v)-base.g,paint.getZ(v)-base.b)<.025?1:0;
    }
  }
  return {geo,weight};
}
/** 编码两级网格，共用雕刻法线、染色权重和材质；树上远景独立简化。 */
async function bake(kind:Kind):Promise<void>{
  const seasonal=kind==='santa'||kind==='deer'||kind==='bunny';
  const {geo,weight}=seasonal?festive(kind):bakeFigure(kind,true);
  geo.rotateY(-IMPORT_YAW[kind]);geo.rotateX(.065);geo.computeBoundingBox();
  const box=geo.boundingBox!,height=box.max.y-box.min.y,center=box.getCenter(new T.Vector3());
  geo.translate(-center.x,-box.min.y,-center.z);geo.scale(1/height,1/height,1/height);
  if(kind==='milk')fitChefProportions(geo);else fitFamilyProportions(geo,kind);
  refineImportedSurface(geo,kind);
  const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal'),color=geo.getAttribute('color'),source=geo.index!;
  const ao=geo.getAttribute('surfaceAO'),belly=geo.getAttribute('inkDistance');
  const contact=contactVisibility(pos,normal,source);
  const contactWeight=kind==='milk'?1:.62;
  const pigment=new Uint8Array(pos.count*4),finish=new Uint8Array(pos.count),occlusion=new Uint8Array(pos.count);
  const metrics=new Float32Array(pos.count*7),cream=new T.Color('#f6e1b9'),tint=new T.Color();
  for(let i=0;i<pos.count;i++){
    tint.fromBufferAttribute(color,i);let dye=weight[i];
    if(belly){const patch=(1-T.MathUtils.smoothstep(belly.getX(i),.86,1.14))*.91;tint.lerp(cream,patch);dye*=1-patch*.9;}
    tint.convertLinearToSRGB();
    pigment[i*4]=Math.round(tint.r*255);pigment[i*4+1]=Math.round(tint.g*255);pigment[i*4+2]=Math.round(tint.b*255);pigment[i*4+3]=Math.round(255*T.MathUtils.clamp(dye,0,1));
    occlusion[i]=Math.round(Math.min(ao?ao.getX(i):1,1-(1-contact[i])*contactWeight)*255);
    metrics.set([normal.getX(i),normal.getY(i),normal.getZ(i),tint.r,tint.g,tint.b,dye],i*7);
  }
  for(const group of geo.groups){
    const gloss=seasonal?.10:[.06,.32,.86,.34,.72,.18][group.materialIndex??0];
    for(let j=group.start;j<group.start+group.count;j++)finish[source.getX(j)]=Math.round(gloss*255);
  }
  if(kind==='milk')refineChefPigment(pos,normal,finish,pigment,metrics);
  const positions=Float32Array.from(pos.array),indices=Uint32Array.from(source.array);
  const [coarse]=MeshoptSimplifier.simplifyWithAttributes(indices,positions,3,metrics,7,[.06,.06,.06,.35,.35,.35,.08],null,
    Math.min(indices.length,Math.max(3600,3*Math.floor(indices.length*(seasonal?.16:.060)/3))),.035);
  /** 去除闲置顶点，紧凑写入平滑法线和独立的颜色、遮蔽及光泽通道。 */
  async function pack(input:Uint32Array,suffix:string):Promise<void>{
    const used=Uint32Array.from(input),[remap,count]=MeshoptSimplifier.compactMesh(used);
    const buf=new ArrayBuffer(12+24*count+used.length*4),header=new Uint32Array(buf,0,3);
    header.set([SIGNATURE,count,used.length]);
    const p=new Float32Array(buf,12,count*3),n=new Int16Array(buf,12+12*count,count*3);
    const rgb=new Uint8Array(buf,12+18*count,4*count),occ=new Uint8Array(buf,12+22*count,count),spec=new Uint8Array(buf,12+23*count,count);
    for(let v=0;v<remap.length;v++){const id=remap[v];if(id>=count)continue;
      p.set(positions.subarray(3*v,3*v+3),3*id);for(let k=0;k<3;k++)n[id*3+k]=Math.round(normal.getComponent(v,k)*32767);
      rgb.set(pigment.subarray(4*v,4*v+4),id*4);occ[id]=occlusion[v];spec[id]=finish[v];
    }
    new Uint32Array(buf,12+24*count).set(used);await writeFile(join(OUTPUT,kind+suffix),gzipSync(new Uint8Array(buf),{level:7}));
  }
  if(!process.argv.includes('--branches'))await pack(indices,'.vol.gz');
  await pack(coarse,'.lod.gz');geo.dispose();
  console.log(kind,indices.length/3,coarse.length/3);
}
await mkdir(OUTPUT,{recursive:true});await MeshoptSimplifier.ready;MeshoptSimplifier.useExperimentalFeatures=true;
const requested=process.argv.slice(2).filter(arg=>arg!=='--branches');
for(const role of KINDS){if(!requested.length||requested.includes(role))await bake(role);}
