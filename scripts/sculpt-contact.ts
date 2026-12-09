import type {BufferAttribute,InterleavedBufferAttribute} from 'three/webgpu';

type Attribute=BufferAttribute|InterleavedBufferAttribute;
const SPACING=.0085;
const STEPS=[.017,.027,.040,.055,.075,.10,.125,.155,.19];

/** 把完整角色的表面写入体素占据图，烘焙头发投在脸上、碗投在手上的近场遮蔽。 */
export function contactVisibility(pos:Attribute,normal:Attribute,index:Attribute):Float32Array{
  const bound=[Infinity,Infinity,Infinity],upper=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<pos.count;i++)for(let j=0;j<3;j++){
    const x=pos.getComponent(i,j);bound[j]=Math.min(bound[j],x);upper[j]=Math.max(upper[j],x);
  }
  const dims=bound.map((x,j)=>Math.ceil((upper[j]-x)/SPACING)+5);
  const [width,height,depth]=dims,plane=width*height,grid=new Uint8Array(plane*depth);
  /** 顶点转为体素坐标，四周留出空格供插值。 */
  function voxel(vertex:number,axis:number):number{return (pos.getComponent(vertex,axis)-bound[axis])/SPACING+2;}
  for(let face=0;face<index.count;face+=3){
    const a=index.getX(face),b=index.getX(face+1),c=index.getX(face+2);
    const x=voxel(a,0),y=voxel(a,1),z=voxel(a,2);
    const bx=voxel(b,0)-x,by=voxel(b,1)-y,bz=voxel(b,2)-z;
    const cx=voxel(c,0)-x,cy=voxel(c,1)-y,cz=voxel(c,2)-z;
    const splits=Math.max(1,Math.ceil(1.8*Math.max(Math.hypot(bx,by,bz),Math.hypot(cx,cy,cz),Math.hypot(bx-cx,by-cy,bz-cz))));
    for(let j=0;j<=splits;j++)for(let k=0;k<=splits-j;k++){
      const u=j/splits,v=k/splits;
      grid[Math.round(x+bx*u+cx*v)+width*Math.round(y+by*u+cy*v)+plane*Math.round(z+bz*u+cz*v)]=1;
    }
  }
  const result=new Float32Array(pos.count),rays=24;
  for(let i=0;i<pos.count;i++){
    const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);
    const length=Math.hypot(nx,nz),tx=length>.001?nz/length:1,tz=length>.001?-nx/length:0;
    const x=voxel(i,0)+nx*1.65,y=voxel(i,1)+ny*1.65,z=voxel(i,2)+nz*1.65;
    let blocked=0;
    for(let j=0;j<rays;j++){
      const cos=Math.sqrt((j+.5)/rays),rad=Math.sqrt(1-cos*cos),a=j*2.399963;
      const u=rad*Math.cos(a),v=rad*Math.sin(a);
      const dx=(nx*cos+tx*u+ny*tz*v)/SPACING,dy=(ny*cos+(nz*tx-nx*tz)*v)/SPACING,dz=(nz*cos+tz*u-ny*tx*v)/SPACING;
      for(const d of STEPS){
        const xx=Math.round(x+dx*d),yy=Math.round(y+dy*d),zz=Math.round(z+dz*d);
        if(xx<0||yy<0||zz<0||xx>=width||yy>=height||zz>=depth)break;
        if(grid[xx+yy*width+zz*plane]){
          blocked+=(1-d/.215);break;
        }
      }
    }
    // 对摄影棚大面光源采样有限距离的遮挡，让碗沿、发梢在躯干与颈部投下半影。
    let shadow=0;
    for(let j=0;j<12;j++){
      const a=j*2.399963,r=.32*Math.sqrt((j+.5)/12);
      const dx=.37+r*Math.cos(a),dy=.72+r*.4*Math.sin(a),dz=.59-r*.75*Math.sin(a);
      if(nx*dx+ny*dy+nz*dz<=.06)continue;
      for(let step=0;step<23;step++){
        const d=(.023+step*.015)/SPACING,xx=Math.round(x+dx*d),yy=Math.round(y+dy*d),zz=Math.round(z+dz*d);
        if(xx<0||yy<0||zz<0||xx>=width||yy>=height||zz>=depth)break;
        if(grid[xx+width*yy+plane*zz]){shadow+=1-step*.012;break;}
      }
    }
    result[i]=(1-.82*blocked/rays)*(1-.48*shadow/12);
  }
  // 在真实三角形邻域低通可见度，消除体素边界和少量采样产生的明暗斑点。
  const total=new Float32Array(pos.count),count=new Uint16Array(pos.count);
  for(let pass=0;pass<6;pass++){
    total.fill(0);count.fill(0);
    for(let i=0;i<index.count;i+=3)for(let j=0;j<3;j++){
      const a=index.getX(i+j),b=index.getX(i+(j+1)%3);
      total[a]+=result[b];count[a]++;total[b]+=result[a];count[b]++;
    }
    for(let i=0;i<result.length;i++)if(count[i])result[i]=.30*result[i]+.70*total[i]/count[i];
  }
  return result;
}
