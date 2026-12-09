import * as T from 'three/webgpu';
import {MarchingCubes} from 'three/addons/objects/MarchingCubes.js';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';

export type Vec = [number,number,number];
const WIDTH=2, ORIGIN:Vec=[-1,-.22,-1];
const smooth=T.MathUtils.smoothstep;
const AO_COS=Array.from({length:10},(_,i)=>Math.cos((i+.25)*Math.PI/5));
const AO_SIN=Array.from({length:10},(_,i)=>Math.sin((i+.25)*Math.PI/5));
const AO_RADII=[.032,.083,.17,.26];
const VOLUMES=new Map<number,{grid:MarchingCubes;region:Float32Array}>();

/** 平滑体素离散带来的法线抖动，让长条反光能连续经过身体和手臂。 */
function smoothSurfaceNormals(mesh:T.BufferGeometry):void{
  const normal=mesh.getAttribute('normal') as T.BufferAttribute;
  const values=normal.array as Float32Array,index=mesh.getIndex()!;
  const sums=new Float32Array(values.length);
  for(let pass=0;pass<3;pass++){
    // 所有三角形共用焊接顶点。折角两侧的法线差异大，混合权重随之减小。
    sums.set(values);
    for(let i=0;i<index.count;i+=3){
      for(let edge=0;edge<3;edge++){
        const a=3*index.getX(i+edge),b=3*index.getX(i+(edge+1)%3);
        const dot=Math.max(0,values[a]*values[b]+values[a+1]*values[b+1]+values[a+2]*values[b+2]);
        const weight=.30*dot**8;
        for(let axis=0;axis<3;axis++){
          sums[a+axis]+=weight*values[b+axis];sums[b+axis]+=weight*values[a+axis];
        }
      }
    }
    for(let i=0;i<sums.length;i+=3){
      const inv=1/(Math.hypot(sums[i],sums[i+1],sums[i+2])||1);
      values[i]=sums[i]*inv;values[i+1]=sums[i+1]*inv;values[i+2]=sums[i+2]*inv;
    }
  }
}

/** 局部距离场使用同一体素缓冲，按角色依次提取有连续法线的蒙皮网格。 */
export class Sculpt {
  region=1;
  private profileNormal?: (x:number,y:number,z:number,normal:T.Vector3)=>void;
  private jointBand?: {bottom:number;top:number};
  private readonly resolution:number;
  private readonly cell:number;
  private readonly grid:MarchingCubes;
  private readonly weights:Float32Array;
  /** 主角用较细体素留住指间与脚趾间隙，其余角色复用常规分辨率的工作缓冲。 */
  constructor(detailed=false,resolution=detailed?124:86){
    this.resolution=resolution;this.cell=WIDTH/this.resolution;
    let volume=VOLUMES.get(this.resolution);
    if(!volume){
      volume={grid:new MarchingCubes(this.resolution,new T.MeshBasicMaterial(),false,false,Math.max(64000,Math.ceil(resolution*resolution*5))),region:new Float32Array(this.resolution**3)};
      VOLUMES.set(this.resolution,volume);
    }
    this.grid=volume.grid;this.weights=volume.region;
    this.weights.fill(0);this.grid.field.fill(-.22);this.grid.normal_cache.fill(0);this.grid.isolation=0;
  }
  /** 局部包围盒内作平滑并集，手掌、肩部、腿根保留自然的软组织过渡。 */
  private blend(lo:Vec,hi:Vec,join:number,distance:(x:number,y:number,z:number)=>number):void{
    const lower=lo.map((v,i)=>Math.max(1,Math.floor((v-ORIGIN[i]-join-.07)/this.cell)));
    const upper=hi.map((v,i)=>Math.min(this.resolution-2,Math.ceil((v-ORIGIN[i]+join+.07)/this.cell)));
    for(let iz=lower[2];iz<=upper[2];iz++)for(let iy=lower[1];iy<=upper[1];iy++){
      const z=ORIGIN[2]+iz*this.cell,y=ORIGIN[1]+iy*this.cell;
      let index=iz*this.resolution*this.resolution+iy*this.resolution+lower[0];
      for(let ix=lower[0];ix<=upper[0];ix++,index++){
        const d=-distance(ORIGIN[0]+ix*this.cell,y,z),old=this.grid.field[index];
        const overlap=Math.max(0,join-Math.abs(d-old));
        const influence=Math.min(1,Math.max(0,.5+.5*(d-old)/join));
        this.weights[index]+=(this.region-this.weights[index])*influence;
        this.grid.field[index]=Math.max(d,old)+overlap*overlap/(4*join);
      }
    }
  }
  /** 放置可以收尖、向前探或倾斜的软椭球。 */
  blob(center:Vec,radii:Vec,join=.055,taper=0,tilt=0):void {
    const [cx,cy,cz]=center,[rx,ry,rz]=radii,c=Math.cos(tilt),s=Math.sin(tilt);
    const bx=rx*(1+Math.abs(taper))*Math.abs(c)+ry*Math.abs(s),by=ry*Math.abs(c)+rx*(1+Math.abs(taper))*Math.abs(s);
    this.blend([cx-bx,cy-by,cz-rz*(1+Math.abs(taper))],[cx+bx,cy+by,cz+rz*(1+Math.abs(taper))],join,(x,y,z)=>{
      const dx=x-cx,dy=y-cy,lx=c*dx+s*dy,ly=(-s*dx+c*dy)/ry;
      const taperWidth=Math.max(.45,1-taper*Math.max(-1,Math.min(1,ly)));
      const a=lx/(rx*taperWidth),b=(z-cz)/(rz*taperWidth);
      const k=Math.sqrt(a*a+b*b+ly*ly);
      return (k-1)*Math.min(rx,ry,rz);
    });
  }
  /** 插值一组实测水平截面，独立控制后背、前胸和横向宽度。 */
  profile(slices:Vec[],fronts:number[],join=.04):void {
    const first=slices[0][0],last=slices[slices.length-1][0];
    const sections:Array<{width:number;back:number;front:number}>=[];
    for(let row=0;row<this.resolution;row++){
      const y=ORIGIN[1]+row*this.cell;
      let k=0;
      while(k<slices.length-2&&y>slices[k+1][0])k++;
      const a=slices[k],b=slices[k+1],lo=Math.max(0,k-1),hi=Math.min(slices.length-1,k+2);
      const span=b[0]-a[0],t=T.MathUtils.clamp((y-a[0])/span,0,1);
      /** 用形状保持的三次斜率消除头顶、后颈和胯部截面之间的折线。 */
      function section(v0:number,v1:number,prev:number,next:number):number{
        const slope=(v1-v0)/span,dl=(v1-prev)/(b[0]-slices[lo][0]),dr=(next-v0)/(slices[hi][0]-a[0]);
        const m0=slope*dl<=0?0:Math.sign(slope)*Math.min(Math.abs(dl),3*Math.abs(slope));
        const m1=slope*dr<=0?0:Math.sign(slope)*Math.min(Math.abs(dr),3*Math.abs(slope));
        return (2*t**3-3*t*t+1)*v0+(t**3-2*t*t+t)*m0*span+(-2*t**3+3*t*t)*v1+(t**3-t*t)*m1*span;
      }
      sections.push({width:section(a[1],b[1],slices[lo][1],slices[hi][1]),back:section(a[2],b[2],slices[lo][2],slices[hi][2]),front:section(fronts[k],fronts[k+1],fronts[lo],fronts[hi])});
    }
    const sectionNormal=new T.Vector3();
    // 从椭圆截面的切线直接求曲面法线，宽腹部上的长反射不会显出体素三角形。
    this.profileNormal=(x,y,z,normal)=>{
      if(y<=first+.025||y>=last-.025)return;
      const height=(y-ORIGIN[1])/this.cell,row=Math.floor(height),t=height-row;
      const a=sections[row],b=sections[row+1],prev=sections[row-1],next=sections[row+2];
      const width=T.MathUtils.lerp(a.width,b.width,t);
      const front=T.MathUtils.lerp(a.front,b.front,t),back=T.MathUtils.lerp(a.back,b.back,t);
      const depth=(front-back)*.5,center=(front+back)*.5;
      const u=x/width,v=(z-center)/depth,error=Math.abs(Math.hypot(u,v)-1)*Math.min(width,depth);
      const weight=(1-smooth(error,.003,.018))*smooth(y,first+.025,first+(this.resolution>100?.16:.085))*(1-smooth(y,last-.085,last-.025));
      if(weight<=0)return;
      /** 插值相邻截面的斜率，避免采样行交界处出现亮线。 */
      const derivative=(v0:number,v1:number,v2:number,v3:number)=>T.MathUtils.lerp(v2-v0,v3-v1,t)/(2*this.cell);
      const dw=derivative(prev.width,a.width,b.width,next.width);
      const df=derivative(prev.front,a.front,b.front,next.front),db=derivative(prev.back,a.back,b.back,next.back);
      const nx=u/width,nz=v/depth,ny=-nx*u*dw-nz*((df+db)*.5+v*(df-db)*.5);
      sectionNormal.set(nx,ny,nz).normalize();normal.lerp(sectionNormal,weight).normalize();
    };
    this.blend([-.46,first,-.52],[.46,last,.55],join,(x,y,z)=>{
      const {width,back,front}=sections[Math.round((y-ORIGIN[1])/this.cell)];
      const depth=Math.max(.002,(front-back)/2),center=(back+front)/2;
      const side=(Math.hypot(x/Math.max(.002,width),(z-center)/depth)-1)*Math.min(width,depth);
      return Math.max(side,first-y,y-last);
    });
  }
  /** 单条连续螺旋的外包络，每个截面的沟槽绕中心轴逐渐推进。 */
  coil():void{
    this.blend([-.50,-.015,-.46],[.50,.846,.46],.027,(x,y,z)=>{
      const radial=Math.hypot(x,z/.92),angle=Math.atan2(z/.92,x);
      let distance=1;
      // 每层截面为椭圆，圆润的圈从宽底连续向上收细；背面保留相同旋向。
      for(let turn=-1;turn<=4;turn++){
        const t=T.MathUtils.clamp((turn+.43-angle/(2*Math.PI))/3.20,0,1);
        const axis=.323*(1-t)**.76+.014,rx=.145-.063*t,ry=.143-.049*t;
        const cy=.114+.685*t;distance=Math.min(distance,(Math.hypot((radial-axis)/rx,(y-cy)/ry)-1)*ry);
      }
      const v=T.MathUtils.clamp((y-.10)/.70,0,1),fill=Math.max(radial-(.267*(1-v)**.84+.036),y-.799);
      return Math.max(Math.min(distance,fill),.008-y,y-.835);
    });
  }
  /** 将猫耳从头颅内部生长到耳尖，底部用平滑并集封住。 */
  catEar(side:number):void{
    this.blend([side>0?.04:-.34,.715,-.09],[side>0?.34:-.04,1.045,.15],.032,(x,y,z)=>{
      const t=Math.max(0,Math.min(1,(y-.725)/.302)),r=.116*(1-t)**.62;
      const cx=side*(.156+.104*t),cz=.036-.040*t;
      return Math.max((Math.hypot(x-cx,(z-cz)*1.48)-r)*.69,.725-y,y-1.027);
    });
  }
  /** 从根部到软尖沿弧线挤出扁鳍，用距离场将鳍根与躯干融合。 */
  fin(start:Vec,end:Vec,width:number,thickness:number,bow:number,join:number,rays=false):void{
    const dx=end[0]-start[0],dy=end[1]-start[1],length=Math.hypot(dx,dy);
    const tx=dx/length,ty=dy/length,nx=-ty,ny=tx,margin=width+Math.abs(bow);
    const lo:Vec=[Math.min(start[0],end[0])-margin,Math.min(start[1],end[1])-margin,Math.min(start[2],end[2])-thickness];
    const hi:Vec=[Math.max(start[0],end[0])+margin,Math.max(start[1],end[1])+margin,Math.max(start[2],end[2])+thickness];
    this.blend(lo,hi,join,(x,y,z)=>{
      const u=((x-start[0])*tx+(y-start[1])*ty)/length,t=Math.max(0,Math.min(1,u));
      const middle=4*t*(1-t),cross=(x-start[0])*nx+(y-start[1])*ny-bow*middle;
      const depth=z-start[2]-(end[2]-start[2])*t;
      const taper=1.24-.43*t;
      // 尾叶前侧两道浅沟随尾柄散开，沟底在鳍尖前自然消失。
      let relief=1;
      if(rays&&depth>0){
        const across=cross/(width*taper),separation=.10+.40*t;
        const groove=Math.exp(-(((Math.abs(across)-separation)/.11)**2));
        relief-=.14*groove*smooth(t,.12,.38)*(1-smooth(t,.78,1));
      }
      return (Math.hypot(2*u-1,cross/(width*taper),depth/(thickness*taper*relief))-1)*thickness;
    });
  }
  /** 以半径连续变化的样条塑形，路径两端均为圆头。 */
  limb(points:Vec[],radii:number[],join=.04):void {
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'catmullrom',.42);
    const rc=new T.CatmullRomCurve3(radii.map((r,i)=>new T.Vector3(i,r,0)),false,'catmullrom',.32);
    const samples=path.getPoints((points.length-1)*3),widths=samples.map((_,i)=>Math.max(.006,rc.getPoint(i/(samples.length-1)).y));
    const segments=samples.slice(0,-1).map((a,i)=>{const b=samples[i+1],x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;const length=Math.hypot(x,y,z)||1,dr=widths[i+1]-widths[i],m=dr/length;return {a,x,y,z,len:1/(length*length),r:widths[i],dr,pitch:m/Math.sqrt(Math.max(.00001,1-m*m))/length};});
    const lo:Vec=[1,2,1],hi:Vec=[-1,-1,-1];
    samples.forEach((p,i)=>{[p.x,p.y,p.z].forEach((v,j)=>{lo[j]=Math.min(lo[j],v-widths[i]);hi[j]=Math.max(hi[j],v+widths[i]);});});
    this.blend(lo,hi,join,(x,y,z)=>{
      let best=2;
      for(const seg of segments){
        const ax=x-seg.a.x,ay=y-seg.a.y,az=z-seg.a.z,along=(ax*seg.x+ay*seg.y+az*seg.z)*seg.len;
        // 在变半径锥面上找最近点，避免脚踝和手指的斜面出现一圈圈的接缝。
        const lateral=Math.sqrt(Math.max(0,ax*ax+ay*ay+az*az-along*along/seg.len));
        const t=Math.min(1,Math.max(0,along+lateral*seg.pitch));
        const dx=ax-t*seg.x,dy=ay-t*seg.y,dz=az-t*seg.z;
        best=Math.min(best,Math.sqrt(dx*dx+dy*dy+dz*dz)-seg.r-t*seg.dr);
      }
      return best;
    });
  }
  /** 在腿根的交叠体积上平滑距离场，脚趾、上身和五官保留原始几何。 */
  softenJoint(bottom:number,top:number):void{
    this.jointBand={bottom,top};
    const n=this.resolution,n2=n*n,field=this.grid.field;
    const low=Math.max(2,Math.floor((bottom-ORIGIN[1])/this.cell)),high=Math.min(n-3,Math.ceil((top-ORIGIN[1])/this.cell));
    const scratch=new Float32Array((high-low+1)*n2);
    for(let pass=0;pass<18;pass++){
      for(let y=low;y<=high;y++)for(let z=1;z<n-1;z++){
        const row=z*n2+y*n,j=(y-low)*n2+z*n;
        for(let x=1;x<n-1;x++){
          const i=row+x;
          scratch[j+x]=(field[i]*2+field[i-1]+field[i+1]+field[i-n]+field[i+n]+field[i-n2]+field[i+n2])*.125;
        }
      }
      for(let y=low;y<=high;y++){
        const wy=ORIGIN[1]+y*this.cell,w=smooth(wy,bottom,bottom+.04)*(1-smooth(wy,top-.04,top));
        for(let z=1;z<n-1;z++)for(let x=1;x<n-1;x++){
          const j=(y-low)*n2+z*n+x,i=z*n2+y*n+x;field[i]+=(scratch[j]-field[i])*w;
        }
      }
    }
  }
  /** 插值采样表面，用于贴合五官和计算褶皱处的遮蔽。 */
  density(x:number,y:number,z:number,layer=this.grid.field):number{
    const a=(x-ORIGIN[0])/this.cell,b=(y-ORIGIN[1])/this.cell,c=(z-ORIGIN[2])/this.cell;
    const i=Math.floor(a),j=Math.floor(b),k=Math.floor(c),n=this.resolution,n2=n*n;
    if(i<1||j<1||k<1||i>=n-2||j>=n-2||k>=n-2)return -.22;
    const f=layer,o=i+j*n+k*n2,fx=a-i,fy=b-j,fz=c-k;
    const near=(f[o]*(1-fx)+f[o+1]*fx)*(1-fy)+(f[o+n]*(1-fx)+f[o+n+1]*fx)*fy;
    const far=(f[o+n2]*(1-fx)+f[o+n2+1]*fx)*(1-fy)+(f[o+n+n2]*(1-fx)+f[o+n+n2+1]*fx)*fy;
    return near*(1-fz)+far*fz;
  }
  /** 从镜头方向回溯首个表面交点，令眼睛和笑线贴合头部弧度。 */
  front(x:number,y:number):number{
    for(let z=.91;z>-.75;z-=.014){
      const d=this.density(x,y,z);if(d<0)continue;
      const ahead=this.density(x,y,z+.014);return z+.014*d/(d-ahead||1);
    }
    return 0;
  }
  /** 提取等值面并焊接顶点，在凹折部位烘焙局部环境遮蔽。 */
  geometry(continuousNormals=false):T.BufferGeometry{
    this.grid.update();const count=this.grid.count;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.BufferAttribute(this.grid.positionArray.slice(0,count*3),3));
    geometry.setAttribute('normal',new T.BufferAttribute(this.grid.normalArray.slice(0,count*3),3));
    geometry.translate(0,1+ORIGIN[1],0);geometry.normalizeNormals();
    const mesh=mergeVertices(geometry,.00006);geometry.dispose();smoothSurfaceNormals(mesh);
    const pos=mesh.getAttribute('position'),normal=mesh.getAttribute('normal'),ao=new Float32Array(pos.count),region=new Float32Array(pos.count),softLight=new Float32Array(pos.count);
    const surfaceNormal=new T.Vector3(),jointNormal=new T.Vector3();
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      surfaceNormal.fromBufferAttribute(normal,i);
      if(continuousNormals){
        // 在统一的三维距离场上重估梯度，跨越体素格线的肩膀与脚背呈连续明暗。
        const r=this.cell*1.24;
        surfaceNormal.set(this.density(x-r,y,z)-this.density(x+r,y,z),
          this.density(x,y-r,z)-this.density(x,y+r,z),this.density(x,y,z-r)-this.density(x,y,z+r)).normalize();
      }
      this.profileNormal?.(x,y,z,surfaceNormal);
      if(this.jointBand){
        const {bottom,top}=this.jointBand;
        const blend=smooth(y,bottom,bottom+.042)*(1-smooth(y,top-.042,top));
        if(blend>0){
          // 用跨越数个体素的中心差分估计关节切面，避免单面片改变整条明暗交界。
          const r=3.4*this.cell;
          jointNormal.set(this.density(x-r,y,z)-this.density(x+r,y,z),
            this.density(x,y-r,z)-this.density(x,y+r,z),
            this.density(x,y,z-r)-this.density(x,y,z+r)).normalize();
          surfaceNormal.lerp(jointNormal,blend).normalize();
        }
      }
      const {x:nx,y:ny,z:nz}=surfaceNormal;normal.setXYZ(i,nx,ny,nz);
      let thickness=.34,insideDepth=.012,inside=this.density(x-nx*insideDepth,y-ny*insideDepth,z-nz*insideDepth);
      // 在两次采样间求出穿出表面的距离，薄处的透光不会按采样层级跳变。
      for(const depth of [.045,.09,.15,.23,.32]){
        const sample=this.density(x-nx*depth,y-ny*depth,z-nz*depth);
        if(sample<0){
          const fraction=T.MathUtils.clamp(inside/(inside-sample||1),0,1);
          thickness=insideDepth+(depth-insideDepth)*fraction;
          break;
        }
        insideDepth=depth;inside=sample;
      }
      softLight[i]=.16+.84*(1-smooth(thickness,.045,.32));
      region[i]=Math.min(1,Math.max(0,this.density(x,y,z,this.weights)));
      // 在切线半球采样可见度，手臂内侧、指缝和眼窝附近的凹折会形成接触暗部。
      const len=Math.hypot(nx,nz);
      const tx=len>.001?nz/len:1,tz=len>.001?-nx/len:0;
      const bx=ny*tz,by=nz*tx-nx*tz,bz=-ny*tx;
      let cavity=0;
      for(let j=0;j<AO_COS.length;j++){
        const cs=AO_COS[j],sn=AO_SIN[j];
        const dx=.43*nx+.90*(cs*tx+sn*bx),dy=.43*ny+.90*sn*by,dz=.43*nz+.90*(cs*tz+sn*bz);
        let blocked=0;
        for(const r of AO_RADII){
          const hit=this.density(x+dx*r,y+dy*r,z+dz*r);
          blocked=Math.max(blocked,smooth(hit,-.13*r,.24*r)*(1-r*.92));
        }
        cavity+=blocked;
      }
      ao[i]=1-.60*cavity/AO_COS.length;
    }
    mesh.setAttribute('softLight',new T.BufferAttribute(softLight,1));mesh.setAttribute('region',new T.BufferAttribute(region,1));mesh.setAttribute('aoBake',new T.BufferAttribute(ao,1));return mesh;
  }
}
