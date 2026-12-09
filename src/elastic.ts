import * as T from 'three/webgpu';
import type {Kind} from './state';

interface Targets{position:T.BufferAttribute[];normal:T.BufferAttribute[]}
const TARGETS=new WeakMap<object,Targets>();
export interface Motion{press:number;sway:number;lift:number;active:boolean}
export type Gesture='hold'|'release'|'land'|'tap';
/** 只在一只角色首次发生变形时生成其三组形态差值。 */
function targets(geo:T.BufferGeometry):Targets{
  const pos=geo.getAttribute('position'),known=TARGETS.get(pos);if(known)return known;
  geo.computeBoundingBox();const bounds=geo.boundingBox!,h=Math.max(.15,bounds.max.y-bounds.min.y),floor=bounds.min.y;
  const nrm=geo.getAttribute('normal'),morphPosition:T.BufferAttribute[]=[],morphNormal:T.BufferAttribute[]=[];
  for(let mode=0;mode<3;mode++){
    const dp=new Float32Array(pos.count*3),dn=new Float32Array(pos.count*3);
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i)-floor,z=pos.getZ(i),v=T.MathUtils.clamp(y/h,0,1),k=i*3;
      const sin=Math.sin(Math.PI*v),cos=Math.cos(Math.PI*v);
      const grow=mode===0?.16*(.52+.48*sin):0,dg=mode===0?.16*.48*Math.PI*cos/h:0;
      const sy=mode===0?.765:1,shear=mode===1?.115*v*v*h:0,ds=mode===1?.23*v:0;
      if(mode===2){
        // 耳尖、翅膀和尾巴在远离身体的地方迟一拍下垂，足底保持稳定。
        const reach=Math.max(0,Math.abs(x)-h*.105),back=Math.max(0,-z-h*.12),height=T.MathUtils.smoothstep(v,.17,.63);
        dp[k+1]=-(.49*reach+.29*back)*height;dp[k+2]=.13*reach*height;
        const ny=nrm.getY(i),nx=nrm.getX(i)+.49*Math.sign(x)*height*ny*(reach>0?1:0),nz=nrm.getZ(i)-.29*height*ny*(back>0?1:0),len=Math.hypot(nx,ny,nz)||1;
        dn[k]=nx/len-nrm.getX(i);dn[k+1]=ny/len-nrm.getY(i);dn[k+2]=nz/len-nrm.getZ(i);continue;
      }
      dp[k]=x*grow+shear;dp[k+1]=y*(sy-1);dp[k+2]=z*grow;
      // 法线使用形变雅可比矩阵的逆转置，高光会随软体表面移动。
      const nx=nrm.getX(i),ny=nrm.getY(i),nz=nrm.getZ(i),ax=nx/(1+grow),az=nz/(1+grow),ay=(ny-(x*dg+ds)*ax-z*dg*az)/sy;
      const len=Math.hypot(ax,ay,az)||1;dn[k]=ax/len-nx;dn[k+1]=ay/len-ny;dn[k+2]=az/len-nz;
    }
    morphPosition.push(new T.BufferAttribute(dp,3));morphNormal.push(new T.BufferAttribute(dn,3));
  }
  const result={position:morphPosition,normal:morphNormal};TARGETS.set(pos,result);return result;
}
/** 给角色共用的静止几何挂上相对形态，渲染器负责变换顶点和法线。 */
export function prepareElastic(mesh:T.Mesh):void{
  if(!mesh.geometry.morphAttributes.position){
    const shape=targets(mesh.geometry);
    mesh.geometry.morphTargetsRelative=true;
    mesh.geometry.morphAttributes.position=shape.position;
    mesh.geometry.morphAttributes.normal=shape.normal;
    mesh.geometry.computeBoundingSphere();
  }
  if(!mesh.morphTargetInfluences)mesh.updateMorphTargets();
}
/** 仅写入该实例的三个形态权重，无须复制几何或上传逐顶点动画。 */
export function deform(mesh:T.Mesh,press:number,sway:number,flutter:number):void{
  prepareElastic(mesh);
  const influences=mesh.morphTargetInfluences!;
  influences[0]=press;influences[1]=sway;influences[2]=flutter;
}
/** 清空当前实例的形态权重，让静止位置与初始网格逐点重合。 */
export function relax(mesh:T.Mesh):void{mesh.morphTargetInfluences?.fill(0);}
/** 按真实经过时间求欠阻尼响应；落枝阶段先自由落下，再作衰减回弹。 */
export function response(kind:Kind,action:Gesture,seconds:number,strength=1):Motion{
  const time=Math.max(0,seconds),heavy=['sigma','pink','swirl','dog'].includes(kind),small=['bean','baby','hopper','egg'].includes(kind);
  const omega=heavy?15.5:small?20:17.5,decay=heavy?7.1:small?8.0:7.5;
  if(action==='hold')return {press:.82*(1-Math.exp(-time*23)),sway:.12*(1-Math.exp(-time*17)),lift:0,active:time<.34};
  if(action==='land'&&time<.18){const t=time/.18;return {press:-.21*Math.sin(Math.PI*t),sway:-.16*Math.sin(Math.PI*t),lift:.31*(1-t*t),active:true};}
  const t=action==='land'?time-.18:time;
  if(t>1.15)return {press:0,sway:0,lift:0,active:false};
  const phase=omega*t,wave=Math.exp(-decay*t);
  const press=action==='release'?strength*wave*(Math.cos(phase)+decay/omega*Math.sin(phase)):1.13*wave*Math.sin(phase);
  const sway=.32*Math.exp(-(decay-.7)*t)*Math.sin(phase*.81);
  return {press,sway,lift:action==='land'?Math.max(0,-press)*.11:0,active:true};
}
