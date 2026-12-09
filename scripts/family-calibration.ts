import type {BufferGeometry} from 'three/webgpu';
import {Vector3} from 'three/webgpu';
import type {Kind} from '../src/family-data';
import study from './family-shapes.json';
import contours from './family-contours.json';

/** 返回某个方向的均匀三次样条系数，以及相对于归一化图鉴坐标的一阶导数。 */
function cubicBasis(value:number):{weight:number[];slope:number[]} {
  const fraction=value-Math.floor(value),left=1-fraction,squared=fraction*fraction;
  return {
    weight:[left**3/6,(3*fraction**3-6*squared+4)/6,(-3*fraction**3+3*squared+3*fraction+1)/6,fraction**3/6],
    slope:[-.5*left*left,1.5*squared-2*fraction,-1.5*squared+fraction+.5,.5*squared]
  };
}

/** 用逐款标定的轮廓、负空间和部位坐标修正实体；近景、点云和远模共用校准后的三维曲面。 */
function applyCage(geometry:BufferGeometry,kind:Exclude<Kind,'milk'>,offsets:readonly number[][]):void {
  const {height,width,cell,columns,rows}=study;
  const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  for(let vertex=0;vertex<position.count;vertex++){
    const x=position.getX(vertex),y=position.getY(vertex);
    const gx=(width/2+x*height)/cell+2,gy=(1-y)*height/cell+2;
    const ix=Math.floor(gx),iy=Math.floor(gy),horizontal=cubicBasis(gx),vertical=cubicBasis(gy);
    let moveX=0,moveY=0,xx=1,xy=0,yx=0,yy=1;
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const column=Math.max(0,Math.min(columns-1,ix+i-1)),row=Math.max(0,Math.min(rows-1,iy+j-1));
      const [u,v]=offsets[row*columns+column],weight=horizontal.weight[i]*vertical.weight[j];
      const dx=horizontal.slope[i]*vertical.weight[j]/cell,dy=horizontal.weight[i]*vertical.slope[j]/cell;
      moveX+=weight*u;moveY+=weight*v;xx+=u*dx;xy-=u*dy;yx-=v*dx;yy+=v*dy;
    }
    // 两个实脚站姿在踝下采用刚性步位，避免从正面把互相遮挡的脚压成同一片。
    if(kind==='plain'||kind==='dog'){
      const blend=Math.max(0,Math.min(1,(y-.14)/.28)),w=blend*blend*(3-2*blend),rate=6*blend*(1-blend)/.28;
      xx=1+w*(xx-1);xy=w*xy+rate*moveX/height;
      yx*=w;yy=1+w*(yy-1)-rate*moveY/height;
      moveX*=w;moveY*=w;
    }
    const determinant=xx*yy-xy*yx;
    if(!(determinant>.20))throw Error(kind+' 的图鉴校准在模型表面产生折叠');
    position.setXY(vertex,x+moveX/height,y-moveY/height);
    // 用局部导数的逆转置搬运作者法线；分离的瞳孔、羽片和连续肤面共享空间形变。
    const nx=(yy*normal.getX(vertex)-yx*normal.getY(vertex))/determinant;
    const ny=(xx*normal.getY(vertex)-xy*normal.getX(vertex))/determinant,nz=normal.getZ(vertex);
    const length=Math.hypot(nx,ny,nz);
    normal.setXYZ(vertex,nx/length,ny/length,nz/length);
  }
  geometry.computeBoundingBox();
  const box=geometry.boundingBox!,center=box.getCenter(new Vector3()),scale=1/(box.max.y-box.min.y);
  geometry.translate(-center.x,-box.min.y,0);
  geometry.scale(scale,scale,scale);
  geometry.computeBoundingSphere();
}

/** 第一遍固定解剖点，第二遍校正有序边界；分别归一化以复现两轮实拍使用的坐标。 */
export function fitFamilyProportions(geometry:BufferGeometry,kind:Exclude<Kind,'milk'>):void {
  if(kind==='egg')return; // 原雕刻的完整蛋壳与图鉴已重合，保留其旋转剖面。
  applyCage(geometry,kind,study.roles[kind]);
  applyCage(geometry,kind,contours[kind]);
  if(kind==='plain'||kind==='dog')separatePaws(geometry,kind);
}

/** 根据实测踝部中心识别前后脚，刚性移动脚掌，再沿小腿平滑衔接到原胯部。 */
function separatePaws(geometry:BufferGeometry,kind:'dog'|'plain'):void {
  const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    if(y>=.40)continue;
    const t=Math.max(0,Math.min(1,(y-.11)/.29)),w=1-t*t*(3-2*t),rate=-6*t*(1-t)/.29;
    // 在深度上分开被遮挡的远脚。沿 x 方向的比例恒为一，趾节的宽度保持稳定。
    const center=kind==='dog'?-.273:-.161,radius=kind==='dog'?.124:.135;
    const far=Math.exp(-((z-center)**2)/radius**2),slope=-2*(z-center)/radius**2*far;
    const near=Math.exp(-((z-.275)**2)/.017),nearSlope=-2*(z-.275)/.017*near;
    const offsetX=kind==='dog'?-.009-.179*far:-.021;
    const offsetY=kind==='dog'?.020+.020*far-.020*near:.026*far;
    const dxDz=kind==='dog'?-.179*slope:0,dyDz=kind==='dog'?.020*(slope-nearSlope):.026*slope;
    const vertical=1+rate*offsetY;
    if(vertical<=.20)throw Error(kind+' 的小腿形变出现折叠');
    const nx=normal.getX(i),ny=(normal.getY(i)-rate*offsetX*nx)/vertical;
    const nz=normal.getZ(i)-w*(dxDz*nx+dyDz*ny),length=Math.hypot(nx,ny,nz);
    position.setXY(i,x+w*offsetX,y+w*offsetY);normal.setXYZ(i,nx/length,ny/length,nz/length);
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
}
