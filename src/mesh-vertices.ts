import {bindAction,VERTEX_FLOATS} from './character-action';
import {sculptColors,type Volume} from './volume';
import type {Kind} from './family-data';
/** 实体与点云从完全相同的顶点读取颜料、光泽和法线，旋转不会改变颜料附着的位置。 */
export function meshVertices(volume:Volume,kind:Kind,color:number):Float32Array{
  const {positions,normals}=volume,pigment=sculptColors(volume,kind,color);
  const count=positions.length/3,result=new Float32Array(count*VERTEX_FLOATS);
  for(let i=0;i<count;i++){
    const o=i*VERTEX_FLOATS;
    for(let j=0;j<3;j++){const k=i*3+j;result[o+j]=positions[k];result[o+3+j]=normals[k]/32767;result[o+8+j]=pigment[k];}
    result[o+6]=volume.occlusion[i]/255;result[o+7]=volume.gloss[i]/255;result[o+11]=kind==='sun'?.78:kind==='milk'?-1:0;
    bindAction(kind,result[o],result[o+1],result[o+2],volume.gloss[i],result,o+12);
  }
  return result;
}
