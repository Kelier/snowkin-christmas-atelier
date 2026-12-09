import type {BufferGeometry} from 'three/webgpu';
import cage from './chef-shape.json';

/** 在 480 像素高的图鉴坐标系下采样三次样条形变及其一阶导数。 */
function cubic(t:number):[number[],number[]]{
  const u=1-t,t2=t*t;
  return [[u*u*u/6,(3*t*t2-6*t2+4)/6,(-3*t*t2+3*t2+3*t+1)/6,t*t2/6],
    [-.5*u*u,1.5*t2-2*t,-1.5*t2+t+.5,.5*t2]];
}
/** 将经图鉴测量的头肩、跑姿与握碗比例一次性雕入体积，并用逆转置更新表面法线。 */
export function fitChefProportions(geometry:BufferGeometry):void{
  const p=geometry.getAttribute('position'),n=geometry.getAttribute('normal');
  // 拉扯人物比例时保护车旋件：碗口、圈足与奶面共同采用一次仿射变换。
  const rigid=new Uint8Array(p.count),index=geometry.getIndex()!;
  for(const g of geometry.groups)if(g.materialIndex===4||g.materialIndex===1){
    for(let i=g.start;i<g.start+g.count;i++){const v=index.getX(i);if(g.materialIndex===4||p.getY(v)<.53)rigid[v]=1;}
  }
  const {columns,rows,cell,offsets}=cage,referenceHeight=480;
  for(let v=0;v<p.count;v++){
    const x=p.getX(v),y=p.getY(v),gx=(210+x*referenceHeight)/cell+1,gy=(1-y)*referenceHeight/cell+1;
    const ix=Math.floor(gx),iy=Math.floor(gy),[wx,dx]=cubic(gx-ix),[wy,dy]=cubic(gy-iy);
    let ux=0,uy=0,uxx=0,uxy=0,uyx=0,uyy=0;
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const col=Math.max(0,Math.min(columns-1,ix+i-1)),row=Math.max(0,Math.min(rows-1,iy+j-1));
      const [sx,sy]=offsets[row*columns+col],b=wx[i]*wy[j],bx=dx[i]*wy[j]/cell,by=wx[i]*dy[j]/cell;
      ux+=sx*b;uy+=sy*b;uxx+=sx*bx;uxy+=sx*by;uyx+=sy*bx;uyy+=sy*by;
    }
    if(rigid[v]){
      ux=(-.019*x+.0122)*referenceHeight;uy=-(.067*y-.0195+.040*x)*referenceHeight;
      uxx=-.019;uxy=0;uyx=-.040;uyy=.067;
    }
    p.setXY(v,x+ux/referenceHeight,y-uy/referenceHeight);
    const a=1+uxx,b=-uxy,c=-uyx,d=1+uyy,det=a*d-b*c;
    if(det<=0)throw Error('豆奶比例校准出现折叠');
    const nx=(d*n.getX(v)-c*n.getY(v))/det,ny=(a*n.getY(v)-b*n.getX(v))/det,nz=n.getZ(v);
    const l=Math.hypot(nx,ny,nz);n.setXYZ(v,nx/l,ny/l,nz/l);
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
}
