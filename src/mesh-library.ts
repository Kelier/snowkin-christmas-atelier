import * as T from 'three/webgpu';
import type {FamilyKind} from './state';

export interface FigureTemplate {geo:T.BufferGeometry;natural:string;weight:Float32Array}
export interface PackedChannel {offset:number;size:number;min:number[];step:number[];bytes:1|2}
export interface PackedFigure {
  count:number;indexOffset:number;indexCount:number;natural:string;
  groups:Array<{start:number;count:number;materialIndex?:number}>;
  channels:Record<string,PackedChannel>;
}
let payload:ArrayBuffer|null=null;
let directory:Partial<Record<FamilyKind,PackedFigure>>={};
let pending:Promise<void>|null=null;

/** 一次读取预雕刻的网格，各角色第一次出场时再展开自身的顶点缓冲。 */
export function loadFigureLibrary():Promise<void>{
  if(!pending)pending=readLibrary().catch(()=>{pending=null;});
  return pending;
}
/** 在线和独立 HTML 共用同一份压缩模型以及相同的二进制格式。 */
async function readLibrary():Promise<void>{
  const embedded=(globalThis as typeof globalThis & {embeddedFigurePack?:string}).embeddedFigurePack;
  const response=await fetch(embedded??'./figures-v1.pack');
  if(!response.ok||!response.body)throw new Error('角色网格读取失败');
  const decoded=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const metaLength=new DataView(decoded).getUint32(0,true);
  const dataStart=4+Math.ceil(metaLength/4)*4;
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(decoded,4,metaLength)));
  if(meta.version!==1||!meta.figures)throw new Error('角色网格版本不匹配');
  directory=meta.figures;payload=decoded.slice(dataStart);
}
/** 解量化颜色、法线与距离属性，近景、换色和回弹共用同一拓扑。 */
export function readFigure(kind:FamilyKind):FigureTemplate|null{
  const entry=directory[kind];if(!payload||!entry)return null;
  const geo=new T.BufferGeometry();let weight=new Float32Array(0);
  for(const [name,channel] of Object.entries(entry.channels)){
    const length=entry.count*channel.size;
    const packed=channel.bytes===1?new Uint8Array(payload,channel.offset,length):new Uint16Array(payload,channel.offset,length);
    const values=new Float32Array(length);
    for(let i=0;i<length;i++){const axis=i%channel.size;values[i]=channel.min[axis]+channel.step[axis]*packed[i];}
    if(name==='weight')weight=values;
    else geo.setAttribute(name,new T.BufferAttribute(values,channel.size));
  }
  geo.setIndex(new T.BufferAttribute(new Uint32Array(payload,entry.indexOffset,entry.indexCount),1));
  for(const g of entry.groups)geo.addGroup(g.start,g.count,g.materialIndex);
  return {geo,natural:entry.natural,weight};
}
