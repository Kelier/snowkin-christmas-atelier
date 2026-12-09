import * as T from 'three/webgpu';
import {finishIndexedSurface} from '../src/mesh-finish';
import {gzipSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import {MeshoptSimplifier} from 'meshoptimizer';
import {bakeFigure} from '../src/figure';
import {FAMILY} from '../src/state';
import type {PackedFigure,PackedChannel} from '../src/mesh-library';

await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures=true;
const chunks:Buffer[]=[];
let offset=0;
const figures:Record<string,PackedFigure>={};
/** 写入四字节对齐的数据块，浏览器可以直接按类型访问。 */
function append(data:ArrayBufferView):number{
  const start=offset,buffer=Buffer.from(data.buffer,data.byteOffset,data.byteLength);
  const pad=(4-buffer.byteLength%4)%4;chunks.push(buffer,Buffer.alloc(pad));offset+=buffer.length+pad;return start;
}
for(const kind of FAMILY){
  const {geo,natural,weight}=bakeFigure(kind),p=geo.getAttribute('position');
  const positions=p.array as Float32Array,original=geo.index!.array,previous:number[]=[],remap=new Map<number,number>(),indices:number[]=[];
  const groups:PackedFigure['groups']=[];
  const normals=geo.getAttribute('normal'),colors=geo.getAttribute('color'),metrics=new Float32Array(p.count*6);
  for(let i=0;i<p.count;i++)for(let axis=0;axis<3;axis++){
    metrics[i*6+axis]=normals.array[i*3+axis];metrics[i*6+3+axis]=colors.array[i*3+axis];
  }
  for(const g of geo.groups){
    const source=Uint32Array.from(original.subarray(g.start,g.start+g.count));
    // 分材质简化，法线和顶点漆色都计入误差；小五官保留原始边缘。
    const target=Math.floor(g.count*(g.materialIndex===0?.28:.60)/3)*3;
    const kept=g.count<=700?source:MeshoptSimplifier.simplifyWithAttributes(source,positions,3,metrics,6,[.018,.018,.018,.09,.09,.09],null,target,.0014,['Sparse'])[0];
    groups.push({start:indices.length,count:kept.length,materialIndex:g.materialIndex});
    for(const v of kept){
      let id=remap.get(v);if(id===undefined){id=previous.length;previous.push(v);remap.set(v,id);}
      indices.push(id);
    }
  }
  const channels:Record<string,PackedChannel>={};
  const attrs=[...Object.entries(geo.attributes).map(([name,a])=>({name,values:a.array,size:a.itemSize})),{name:'weight',values:weight,size:1}];
  // 先重现浏览器解码后的坐标，再检查简化和量化共同造成的尖端塌面。
  const reduced=new T.BufferGeometry();
  reduced.setIndex(indices);for(const group of groups)reduced.addGroup(group.start,group.count,group.materialIndex);
  const positionMin:number[]=[],positionStep:number[]=[];
  for(const {name,values,size} of attrs){
    const samples=new Float32Array(previous.length*size);
    previous.forEach((v,i)=>{for(let j=0;j<size;j++)samples[i*size+j]=values[v*size+j];});
    if(name==='position')for(let j=0;j<3;j++){
      let low=Infinity,high=-Infinity;for(let i=j;i<samples.length;i+=3){low=Math.min(low,samples[i]);high=Math.max(high,samples[i]);}
      const step=(high-low)/65535;positionMin.push(low);positionStep.push(step);
      for(let i=j;i<samples.length;i+=3)samples[i]=low+step*Math.round((samples[i]-low)/(step||1));
    }
    reduced.setAttribute(name,new T.BufferAttribute(samples,size));
  }
  const packed=finishIndexedSurface(reduced);
  for(const [name,attr] of Object.entries(packed.attributes)){
    const {array:values,itemSize:size,count}=attr;
    const bytes=name==='position'||name==='normal'||name==='inkDistance'?2:1,max=bytes===2?65535:255;
    const min=Array(size).fill(Infinity),high=Array(size).fill(-Infinity);
    for(let i=0;i<values.length;i++){const j=i%size;min[j]=Math.min(min[j],values[i]);high[j]=Math.max(high[j],values[i]);}
    const low=name==='position'?positionMin:min,step=name==='position'?positionStep:high.map((h,j)=>(h-min[j])/max);
    const dst=bytes===2?new Uint16Array(count*size):new Uint8Array(count*size);
    for(let i=0;i<values.length;i++){const j=i%size;dst[i]=Math.round((values[i]-low[j])/(step[j]||1));}
    channels[name]={size,bytes,min:low,step,offset:append(dst)};
  }
  const packedIndex=packed.getIndex()!;
  figures[kind]={count:packed.getAttribute('position').count,groups:packed.groups,natural,channels,indexOffset:append(Uint32Array.from(packedIndex.array)),indexCount:packedIndex.count};
  console.log(kind,original.length/3,indices.length/3);
}
const header=Buffer.from(JSON.stringify({version:1,figures})),prefix=Buffer.alloc(4+Math.ceil(header.length/4)*4);
prefix.writeUInt32LE(header.length);header.copy(prefix,4);
writeFileSync('public/figures-v1.pack',gzipSync(Buffer.concat([prefix,...chunks]),{level:9}));
