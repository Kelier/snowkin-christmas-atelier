import {inflateSync} from 'node:zlib';
import type {BufferGeometry} from 'three/webgpu';
import type {Kind} from '../src/family-data';
import offsets from './role-surfaces.json';

const REFERENCE_HEIGHT=256;
const REFERENCE_WIDTH=448;
const VERTICAL_MARGIN=24;
const GRID_STEP=2;
const GRID_SCALE=64;

/** 三次均匀样条的值和一阶导数，用于连续地搬运曲面和原有法线。 */
function basis(t:number):[number[],number[]]{
  const s=1-t;
  return [[s**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6],[-s*s/2,1.5*t*t-2*t,.5+t-1.5*t*t,t*t/2]];
}

/** 按每款参考方向修正真实网格；拟合范围外位移为零，厚度、部件和索引沿用原雕刻。 */
export function refineImportedSurface(mesh:BufferGeometry,kind:Kind):void{
  if(!Object.hasOwn(offsets,kind))return;
  const map=offsets[kind as keyof typeof offsets];
  // 格网以 1/64 参考像素量化，按行存储二轴位移，基于可见轮廓标定。
  const bytes=inflateSync(Buffer.from(map.offsets,'base64'));
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const points=mesh.getAttribute('position'),normals=mesh.getAttribute('normal');
  const unit=map.span/REFERENCE_HEIGHT;
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i);
    const gx=((x-map.center)/unit+REFERENCE_WIDTH/2-.5)/GRID_STEP-map.x;
    const gy=((map.top-y)/unit+VERTICAL_MARGIN-.5)/GRID_STEP-map.y;
    const col=Math.floor(gx),row=Math.floor(gy);
    const [wx,sx]=basis(gx-col),[wy,sy]=basis(gy-row);
    let ox=0,oy=0,xx=1,xy=0,yx=0,yy=1;
    for(let j=0;j<4;j++)for(let k=0;k<4;k++){
      const px=col+k-1,py=row+j-1;
      if(px<0||px>=map.width||py<0||py>=map.height)continue;
      const at=4*(py*map.width+px);
      const u=data.getInt16(at,true)/GRID_SCALE,v=data.getInt16(at+2,true)/GRID_SCALE;
      const w=wx[k]*wy[j],dx=sx[k]*wy[j]/GRID_STEP,dy=wx[k]*sy[j]/GRID_STEP;
      ox+=w*u;oy+=w*v;xx+=dx*u;xy-=dy*u;yx-=dx*v;yy+=dy*v;
    }
    const det=xx*yy-xy*yx;
    if(det<=.08||!Number.isFinite(det))throw Error(kind+' 的导入形变导致曲面折叠');
    const nx=(yy*normals.getX(i)-yx*normals.getY(i))/det;
    const ny=(xx*normals.getY(i)-xy*normals.getX(i))/det,nz=normals.getZ(i);
    const length=Math.hypot(nx,ny,nz);
    points.setXY(i,x+ox*unit,y-oy*unit);
    normals.setXYZ(i,nx/length,ny/length,nz/length);
  }
  mesh.computeBoundingBox();
  const box=mesh.boundingBox!,scale=1/(box.max.y-box.min.y);
  mesh.translate(-(box.max.x+box.min.x)/2,-box.min.y,0);
  mesh.scale(scale,scale,scale);mesh.computeBoundingSphere();
}
