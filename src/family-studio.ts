import type {Kind} from './family-data';
import studio from './family-studio.json';

/** 将图鉴可见肤面拟合成低频棚光；转面沿用实时观察法线，网格和高斯点共享同一响应。 */
export function familyStudioShader(kind:Kind,language:'wgsl'|'glsl'):string {
  const gpu=language==='wgsl',vector=gpu?'vec3f':'vec3';
  const header=gpu?'fn familyLight(n:vec3f)->vec3f':'vec3 familyLight(vec3 n)';
  if(kind==='milk')return header+'{return '+vector+'(0.0);}';
  const terms=['1.0','n.x','n.y','n.z','(n.y*n.z)','(n.x*n.z)','(1.5*pow(clamp(1.0-n.z,0.0,1.0),3.0))'];
  const expression=studio[kind].map((rgb,i)=>vector+'('+rgb.map(v=>v.toFixed(5)).join(',')+')*'+terms[i]).join('+');
  return header+'{return 0.85*clamp('+expression+','+vector+'(-0.28),'+vector+'(0.28));}';
}
