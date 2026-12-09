import * as T from 'three/webgpu';

const MAP_SIZE=96;
interface Footprint {texture:T.CanvasTexture;width:number;depth:number;x:number;z:number}
const FOOTPRINTS=new WeakMap<T.BufferAttribute|T.InterleavedBufferAttribute,Footprint>();

/** 从贴地网格烘焙脚印，两脚间的空隙和脚趾的方向均来自模型。 */
function footprint(mesh:T.Mesh):Footprint{
  const geo=mesh.geometry,p=geo.getAttribute('position'),cached=FOOTPRINTS.get(p);
  if(cached)return cached;
  const box=new T.Box3().setFromBufferAttribute(p as T.BufferAttribute),height=box.max.y-box.min.y;
  const cutoff=Math.max(.03,height*.065),pad=Math.max(.035,height*.055);
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(let i=0;i<p.count;i++){
    if(p.getY(i)>box.min.y+cutoff)continue;
    minX=Math.min(minX,p.getX(i));maxX=Math.max(maxX,p.getX(i));minZ=Math.min(minZ,p.getZ(i));maxZ=Math.max(maxZ,p.getZ(i));
  }
  const width=maxX-minX+2*pad,depth=maxZ-minZ+2*pad;
  const mask=document.createElement('canvas');mask.width=mask.height=MAP_SIZE;
  const ctx=mask.getContext('2d')!,ids=geo.index?.array;
  ctx.fillStyle='white';ctx.beginPath();
  for(let i=0;i<(ids?.length??p.count);i+=3){
    const a=ids?ids[i]:i,b=ids?ids[i+1]:i+1,c=ids?ids[i+2]:i+2;
    if(Math.max(p.getY(a),p.getY(b),p.getY(c))>box.min.y+cutoff)continue;
    const ax=(p.getX(a)-minX+pad)*MAP_SIZE/width,ay=(p.getZ(a)-minZ+pad)*MAP_SIZE/depth;
    const bx=(p.getX(b)-minX+pad)*MAP_SIZE/width,by=(p.getZ(b)-minZ+pad)*MAP_SIZE/depth;
    const cx=(p.getX(c)-minX+pad)*MAP_SIZE/width,cy=(p.getZ(c)-minZ+pad)*MAP_SIZE/depth;
    // 统一绕序，使上下表面的投影相加而不会互相抵消。
    ctx.moveTo(ax,ay);
    if((bx-ax)*(cy-ay)-(by-ay)*(cx-ax)>0){ctx.lineTo(bx,by);ctx.lineTo(cx,cy);}
    else{ctx.lineTo(cx,cy);ctx.lineTo(bx,by);}
    ctx.closePath();
  }
  ctx.fill();const soft=document.createElement('canvas');soft.width=soft.height=MAP_SIZE;
  const ink=soft.getContext('2d')!;ink.filter='blur(3px)';ink.drawImage(mask,0,0);
  const result={texture:new T.CanvasTexture(soft),width,depth,x:(minX+maxX)/2,z:(minZ+maxZ)/2};
  FOOTPRINTS.set(p,result);return result;
}

/** 接触影始终使用当前姿态的根变换，摇晃时不采集上一帧的身体轮廓。 */
export class SoleContact{
  private readonly material=new T.MeshBasicMaterial({color:'#1b1117',transparent:true,depthWrite:false,toneMapped:false});
  readonly plane=new T.Mesh(new T.PlaneGeometry(1,1),this.material);
  private current:Footprint|null=null;
  /** 初始化贴地的透明承影面。 */
  constructor(){this.plane.rotation.x=-Math.PI/2;this.plane.visible=false;}
  /** 切换角色时准备一次纹理，按压与滚轮帧仅更新变换。 */
  bind(mesh:T.Mesh):void{
    this.current=footprint(mesh);this.material.map=this.current.texture;this.material.needsUpdate=true;
  }
  /** 使鞋底轻微横向扩张与实际压缩、离地高度同步。 */
  pose(mesh:T.Mesh,visibility:number,press=0,lift=0):void{
    const f=this.current;this.plane.visible=Boolean(f)&&visibility>.001;
    if(!f||!this.plane.visible)return;
    const angle=mesh.rotation.y,scale=mesh.scale.x*(1+.0832*press);
    this.plane.rotation.order='YXZ';this.plane.rotation.y=angle;
    this.plane.position.set(mesh.position.x+scale*(f.x*Math.cos(angle)+f.z*Math.sin(angle)),-.001,mesh.position.z+scale*(f.z*Math.cos(angle)-f.x*Math.sin(angle)));
    this.plane.scale.set(f.width*scale,f.depth*scale,1);
    this.material.opacity=.39*visibility/(1+lift*12);
  }
}
