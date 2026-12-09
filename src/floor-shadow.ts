import * as T from 'three/webgpu';
import {SHADOW_SLOPE} from './lighting';

const RESOLUTION=256, SPAN=4.0, PIXELS=RESOLUTION*RESOLUTION;
const BLOCKER_HEIGHTS=[0,.18,.48,.90,1.65];
const OPACITY=[.47,.34,.24,.18,.14];
const SOFTNESS=[.010,.044,.10,.19,.32];

/** 两个正交的一维滑动窗口等价于一个方形滤波核，边界以零覆盖率延拓。 */
function boxBlur(source:Float32Array,target:Float32Array,radius:number,vertical:boolean):void{
  const stride=vertical?RESOLUTION:1,divide=1/(radius*2+1);
  for(let line=0;line<RESOLUTION;line++){
    const origin=vertical?line:line*RESOLUTION;
    let sum=0;
    for(let k=0;k<=radius;k++)sum+=source[origin+k*stride];
    for(let k=0;k<RESOLUTION;k++){
      target[origin+k*stride]=sum*divide;
      if(k>=radius)sum-=source[origin+(k-radius)*stride];
      if(k+radius+1<RESOLUTION)sum+=source[origin+(k+radius+1)*stride];
    }
  }
}

/** 从真实网格到承影平面的距离决定半影宽度，双脚与躯干共用一次投影。 */
export class FloorShadow{
  private readonly pixels=new Uint8Array(PIXELS*4);
  private readonly map=new T.DataTexture(this.pixels,RESOLUTION,RESOLUTION,T.RGBAFormat);
  private readonly heights=new Float32Array(PIXELS);
  private readonly layers=BLOCKER_HEIGHTS.map(()=>new Float32Array(PIXELS));
  private readonly scratch=new Float32Array(PIXELS);
  private readonly coverage=new Float32Array(PIXELS);
  private projected=new Float32Array(0);
  readonly plane:T.Mesh;
  reversed=false;
  constructor(){
    this.pixels.fill(255);
    this.map.minFilter=T.LinearFilter;this.map.magFilter=T.LinearFilter;this.map.needsUpdate=true;
    const mat=new T.MeshBasicMaterial({color:'#504747',map:this.map,transparent:true,depthWrite:false,toneMapped:false});
    this.plane=new T.Mesh(new T.PlaneGeometry(SPAN,SPAN),mat);
    this.plane.rotation.x=-Math.PI/2;this.plane.visible=false;this.plane.position.y=-.0006;
  }
  /** 沿主光方向投影两侧三角面，并保存每个纹素离地最近的遮挡物高度。 */
  private project(mesh:T.Mesh):void{
    const p=mesh.geometry.getAttribute('position'),ids=mesh.geometry.index?.array;
    mesh.updateWorldMatrix(true,false);
    const inverse=new T.Matrix4();
    if(this.plane.parent){this.plane.parent.updateWorldMatrix(true,false);inverse.copy(this.plane.parent.matrixWorld).invert();}
    const transform=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const light=new T.Vector3(SHADOW_SLOPE[0]*(this.reversed?-1:1),1,SHADOW_SLOPE[1]).transformDirection(inverse);
    const lx=light.x/light.y,lz=light.z/light.y,k=RESOLUTION/SPAN,v=new T.Vector3();
    if(this.projected.length<p.count*3)this.projected=new Float32Array(p.count*3);
    const pts=this.projected;this.heights.fill(Infinity);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(transform);const height=Math.max(0,v.y-this.plane.position.y);
      pts[i*3]=RESOLUTION*.5+(v.x-lx*height)*k;pts[i*3+1]=RESOLUTION*.5-(v.z-lz*height)*k;pts[i*3+2]=height;
    }
    const count=ids?.length??p.count;
    for(let j=0;j<count;j+=3){
      const a=(ids?ids[j]:j)*3,b=(ids?ids[j+1]:j+1)*3,c=(ids?ids[j+2]:j+2)*3;
      const ax=pts[a],ay=pts[a+1],bx=pts[b],by=pts[b+1],cx=pts[c],cy=pts[c+1];
      const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if(Math.abs(area)<.00001)continue;
      const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(RESOLUTION-1,Math.floor(Math.max(ax,bx,cx)-.5));
      const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(RESOLUTION-1,Math.floor(Math.max(ay,by,cy)-.5));
      const du=(by-cy)/area,dv=(cy-ay)/area;
      for(let y=y0;y<=y1;y++){
        let u=((bx-x0-.5)*(cy-y-.5)-(by-y-.5)*(cx-x0-.5))/area;
        let v=((cx-x0-.5)*(ay-y-.5)-(cy-y-.5)*(ax-x0-.5))/area;
        for(let x=x0;x<=x1;x++,u+=du,v+=dv){
          const w=1-u-v;
          if(u<0||v<0||w<0)continue;
          const i=y*RESOLUTION+x,height=u*pts[a+2]+v*pts[b+2]+w*pts[c+2];
          this.heights[i]=Math.min(this.heights[i],height);
        }
      }
    }
  }
  /** 在相邻高度层之间连续分配覆盖率，接触处实，高处投影随光源尺寸渐软。 */
  update(mesh:T.Mesh):void{
    this.project(mesh);this.coverage.fill(0);
    for(const layer of this.layers)layer.fill(0);
    const last=BLOCKER_HEIGHTS.length-1;
    for(let i=0;i<PIXELS;i++){
      const h=this.heights[i];if(!Number.isFinite(h))continue;
      let lo=0;
      while(lo<last-1&&h>BLOCKER_HEIGHTS[lo+1])lo++;
      const t=Math.min(1,(h-BLOCKER_HEIGHTS[lo])/(BLOCKER_HEIGHTS[lo+1]-BLOCKER_HEIGHTS[lo]));
      this.layers[lo][i]=1-t;this.layers[lo+1][i]=t;
    }
    for(let j=0;j<=last;j++){
      const layer=this.layers[j],radius=Math.max(1,Math.round(SOFTNESS[j]*RESOLUTION/SPAN));
      for(let pass=0;pass<3;pass++){
        boxBlur(layer,this.scratch,radius,false);boxBlur(this.scratch,layer,radius,true);
      }
      for(let i=0;i<PIXELS;i++)this.coverage[i]+=layer[i]*OPACITY[j];
    }
    for(let i=0;i<PIXELS;i++)this.pixels[i*4+3]=Math.round(Math.min(.49,this.coverage[i])*255);
    this.map.needsUpdate=true;this.plane.visible=true;
  }
}
