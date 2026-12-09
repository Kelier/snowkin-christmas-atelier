import {COLORS,DEFAULT_COLORS,type Kind} from './family-data';

export interface Volume {
  positions:Float32Array;normals:Int16Array;indices:Uint32Array;colors:Uint8Array;occlusion:Uint8Array;gloss:Uint8Array;
}
const LIBRARY=new Map<string,Promise<Volume>>();
const SIGNATURE=0x32504c53;
/** 离线文件读取内嵌数据，普通站点使用相同的资源路径。 */
export function portraitUrl(name:string):string{
  const key='portraits/'+name;
  return (globalThis as typeof globalThis & {embeddedMemory?:Record<string,string>}).embeddedMemory?.[key]??'./'+key;
}
/** 读取同一曲面的顶点、作者法线、色料及真实材质，服务端已解压时也可读取。 */
async function readVolume(kind:Kind,branch:boolean):Promise<Volume>{
  const response=await fetch(portraitUrl(kind+(branch?'.lod.gz':'.vol.gz')));
  if(!response.ok)throw Error('未能读取角色曲面');
  const raw=await response.arrayBuffer(),magic=new Uint8Array(raw,0,2);
  const buf=magic[0]===31&&magic[1]===139?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw;
  const header=new Uint32Array(buf,0,3),v=header[1],n=header[2];
  if(header[0]!==SIGNATURE||!v||!n||n%3||buf.byteLength!==12+24*v+4*n)throw Error('角色数据不完整');
  return {positions:new Float32Array(buf,12,v*3),normals:new Int16Array(buf,12+12*v,v*3),
    colors:new Uint8Array(buf,12+18*v,v*4),occlusion:new Uint8Array(buf,12+22*v,v),
    gloss:new Uint8Array(buf,12+23*v,v),indices:new Uint32Array(buf,12+24*v,n)};
}
/** 同款同精度只解压一次，读取失败时允许再次打开。 */
export function loadVolume(kind:Kind,branch=false):Promise<Volume>{
  const key=kind+Number(branch);let job=LIBRARY.get(key);
  if(!job){job=readVolume(kind,branch).catch(error=>{LIBRARY.delete(key);throw error;});LIBRARY.set(key,job);}return job;
}
/** 用模型上的印色权重换色；眼睛与嘴唇的权重为零。输出用于近看的显示色或树景的线性色。 */
export function sculptColors(volume:Volume,kind:Kind,color:number,output:'display'|'linear'|'legacy'='display'):Float32Array{
  const coat=volume.colors,count=coat.length/4,out=new Float32Array(count*3),hex=COLORS[color].hex;
  const target=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),native=color===DEFAULT_COLORS[kind];
  for(let i=0;i<count;i++){
    const a=i*4,b=i*3,w=native?0:coat[a+3]/255;
    const value=(.34*coat[a]+.53*coat[a+1]+.13*coat[a+2])/213;
    const light=output==='legacy'?.79+.22*Math.max(0,(-.47*volume.normals[b]+.72*volume.normals[b+1]+.51*volume.normals[b+2])/32767):1;
    for(let j=0;j<3;j++){
      const raw=coat[a+j]/255,mixed=raw*(1-w)+Math.min(1,target[j]*value)*w;
      const lit=mixed*light;out[b+j]=output!=='display'?(lit<.04045?lit/12.92:((lit+.055)/1.055)**2.4):lit;
    }
  }
  return out;
}
