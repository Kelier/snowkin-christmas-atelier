import * as T from 'three/webgpu';
import measured from './reference-sections.json';
import {portraitAngle} from './portrait';
import type {FamilyKind} from './state';

const SECTIONS:Partial<Record<FamilyKind,number[][]>>=measured;
const PITCH=Math.atan(.1);

/** 用采样截面在展示视角调整体积。只量取参考轮廓，背面保留实际曲面及深度。 */
export function shapeFromOutline(geo:T.BufferGeometry,kind:FamilyKind):void{
  const rows=SECTIONS[kind];if(!rows)return;
  const yaw=portraitAngle(kind),cs=Math.cos(yaw),sn=Math.sin(yaw),cp=Math.cos(PITCH),sp=Math.sin(PITCH);
  const right=new T.Vector3(cs,0,-sn),up=new T.Vector3(-sp*sn,cp,-sp*cs),depth=new T.Vector3(cp*sn,sp,cp*cs);
  const position=geo.getAttribute('position'),normal=geo.getAttribute('normal'),v=new T.Vector3(),n=new T.Vector3();
  const box=new T.Box3(),p=new T.Vector3();let floor=Infinity;
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i);floor=Math.min(floor,v.y);box.expandByPoint(p.set(v.dot(right),v.dot(up),v.dot(depth)));
  }
  const centre=box.getCenter(new T.Vector3()),height=box.max.y-box.min.y,length=rows.length-1,span=.93/length;
  let newFloor=Infinity;
  /** 相邻区间用连续一阶切线拼合，眼缘与指尖沿同一个光滑变换移动。 */
  function sample(s:number,axis:number):[number,number]{
    const a=rows!,t=T.MathUtils.clamp((s-.035)/span,0,length),j=Math.min(length-1,Math.floor(t)),u=t-j;
    const b=a[j][axis],c=a[j+1][axis],m=j?(c-a[j-1][axis])*.5:0,k=j+1<length?(a[j+2][axis]-b)*.5:0;
    const v0=2*b-2*c+m+k,v1=-3*b+3*c-2*m-k;
    return [((v0*u+v1)*u+m)*u+b,(3*v0*u*u+2*v1*u+m)/span];
  }
  for(let i=0;i<position.count;i++){
    v.fromBufferAttribute(position,i);n.fromBufferAttribute(normal,i);
    const x=v.dot(right)-centre.x,y=v.dot(up),z=v.dot(depth)-centre.z,t=(y-box.min.y)/height;
    const [sx,dx]=sample(t,0),[offset,ds]=sample(t,1),sz=1+(sx-1)*.38;
    p.copy(right).multiplyScalar(centre.x+x*sx+offset*height).addScaledVector(up,y).addScaledVector(depth,centre.z+z*sz);
    position.setXYZ(i,p.x,p.y,p.z);newFloor=Math.min(newFloor,p.y);
    // 逆转置保留原始细腻法线，脸和背在侧光下不会形成横向接缝。
    const nx=n.dot(right)/sx,nz=n.dot(depth)/sz,ny=n.dot(up)-nx*(dx*x/height+ds)-nz*.38*dx*z/height;
    p.copy(right).multiplyScalar(nx).addScaledVector(up,ny).addScaledVector(depth,nz).normalize();normal.setXYZ(i,p.x,p.y,p.z);
  }
  for(let i=0;i<position.count;i++)position.setY(i,position.getY(i)+floor-newFloor);
}
