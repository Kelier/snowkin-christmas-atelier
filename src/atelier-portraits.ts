import * as T from 'three/webgpu';
import {KINDS,type Kind} from './family-data';
import {loadVolume,sculptColors,type Volume} from './volume';
import type {Toy} from './state';
const VOLUMES=new Map<Kind,Volume>(),GEOMETRIES=new Map<string,T.BufferGeometry>();
/** 准备所有远景挂件，供旧工作室的同步拼装入口使用。 */
export async function loadAtelierPortraits():Promise<void>{
  await Promise.all(KINDS.map(async kind=>{VOLUMES.set(kind,await loadVolume(kind,true));}));
}
/** 将同一份参考网格交给工作室的形变、拾取与投影系统。 */
export function atelierPortrait(toy:Toy):T.Mesh{
  const v=VOLUMES.get(toy.kind)!;
  const key=toy.kind+toy.color;let geo=GEOMETRIES.get(key);
  if(!geo){geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(v.positions,3));geo.setAttribute('color',new T.BufferAttribute(sculptColors(v,toy.kind,toy.color,'legacy'),3));geo.setIndex(new T.BufferAttribute(v.indices,1));geo.computeVertexNormals();GEOMETRIES.set(key,geo);}
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});return new T.Mesh(geo,mat);
}
