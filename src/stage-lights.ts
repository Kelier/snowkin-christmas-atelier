import {Matrix4,PerspectiveCamera,Raycaster,Plane,Vector2,Vector3,type Object3D,type OrthographicCamera} from 'three';
import {makeGpuGlow} from './gpu-glow';
import {LightScore} from './light-score';

export interface LightPainter{
  canvas:HTMLCanvasElement;
  resize:(width:number,height:number)=>void;
  paint:(camera:PerspectiveCamera)=>number;
  dispose:()=>void;
}
const FAR_DISTANCE=96;
/** 在 Spark 初始化或设备仅支持二维时，以同一组高斯点绘制局部柔光。 */
function canvasPainter(score:LightScore):LightPainter{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')!;
  const stamps=new Map<string,HTMLCanvasElement>(),point=new Vector3(),matrix=new Matrix4();
  /** 按颜色复用柔光笔刷，帧内只读纹理。 */
  function stamp(color:string):HTMLCanvasElement{
    const cached=stamps.get(color);if(cached)return cached;
    const image=document.createElement('canvas');image.width=image.height=64;
    const ink=image.getContext('2d')!,g=ink.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,color);g.addColorStop(.32,color+'a8');g.addColorStop(.66,color+'32');g.addColorStop(1,color+'00');
    ink.fillStyle=g;ink.fillRect(0,0,64,64);stamps.set(color,image);return image;
  }
  return {canvas,resize(w,h){canvas.width=w;canvas.height=h;},dispose(){stamps.clear();},
    paint(camera){
      const w=canvas.width,h=canvas.height,pixels=h/(2*Math.tan(camera.fov*Math.PI/360)*FAR_DISTANCE);
      ctx.clearRect(0,0,w,h);ctx.globalCompositeOperation='lighter';score.world.updateMatrixWorld(true);
      let count=0;
      for(const c of score.clouds){
        if(!c.anchor.visible||(!score.tree.visible&&c.anchor.parent===score.tree))continue;
        matrix.multiplyMatrices(camera.matrixWorldInverse,c.anchor.matrixWorld).premultiply(camera.projectionMatrix);
        const scale=c.anchor.scale.x*(c.anchor.parent===score.tree?score.tree.scale.x:1);
        for(let i=0;i<c.dots.length;i++){
          const d=c.dots[i];point.copy(d.position).applyMatrix4(matrix);
          if(Math.abs(point.x)>1.1||Math.abs(point.y)>1.1)continue;
          const rx=Math.max(.8,d.size.x*pixels*2.7*scale),ry=Math.max(.8,d.size.y*pixels*2.7*scale);
          const x=(point.x+1)*w/2,y=(1-point.y)*h/2;
          ctx.globalAlpha=Math.min(1,d.alpha*c.opacity);
          ctx.drawImage(stamp('#'+d.color.getHexString()),x-rx,y-ry,rx*2,ry*2);count++;
        }
      }
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';return count;
    }};
}

/** 同步正交树和透视高斯场，背景自行刷新，模型可以按需渲染。 */
export class StageLights{
  private readonly score=new LightScore();
  private readonly camera=new PerspectiveCamera(6,1,.1,240);
  private readonly direction=new Vector3();
  private readonly target=new Vector3();
  private readonly pointer=new Vector2();
  private readonly ray=new Raycaster();
  private readonly plane=new Plane();
  private readonly host:HTMLElement;
  private painter:LightPainter;
  private native:LightPainter|null=null;
  private engine='spark';
  private raf=0;
  private last=-1;
  private until=0;
  private charging=false;
  private readonly up=new Vector3();
  private width=1;
  private height=1;
  private present=true;
  private ready=false;
  private stopped=false;
  private still=matchMedia('(prefers-reduced-motion: reduce)');
  private observer:IntersectionObserver;
  /** 先显示轻量光场，所选 GPU 管线绘出首帧后再接管。 */
  constructor(host:HTMLElement,useGpu:boolean,device?:GPUDevice){
    this.host=host;this.painter=canvasPainter(this.score);this.show(this.painter,'canvas');
    this.observer=new IntersectionObserver(([entry])=>{this.present=entry.isIntersecting;if(this.present)this.wake();});
    this.observer.observe(host);document.addEventListener('visibilitychange',this.wake);
    this.still.addEventListener('change',this.wake);
    if(useGpu)void this.load(device);
  }
  /** 在后台编译，避免着色器加载挡住滚轮和拼装入口。 */
  private async load(device?:GPUDevice):Promise<void>{
    try{
      let next:LightPainter;
      if(device){
        next=await makeGpuGlow(this.score,device,()=>this.recover());
        this.engine='webgpu';
      }else{
        const {makeSparkPainter}=await import('./spark-layer');
        if(this.stopped)return;
        next=await makeSparkPainter(this.score,this.wake);this.engine='spark';
      }
      if(this.stopped){next.dispose();return;}
      this.native=next;next.resize(this.width,this.height);
      if(!device)next.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.recover();},{once:true});
      this.wake();
    }catch(error){
      if(device&&!this.stopped){await this.load();return;}
      console.warn('光场使用兼容画布',error);
    }
  }
  /** 同步前后台画布的位置和透明混色。 */
  private show(p:LightPainter,backend:string):void{
    p.canvas.className='spark-field';p.canvas.setAttribute('aria-hidden','true');p.canvas.dataset.engine=backend;
    this.host.before(p.canvas);
  }
  /** 保留退化路径，排序器或上下文失效时也能点燃星尘。 */
  private recover():void{
    if(this.stopped)return;
    const failed=this.native;this.native=null;
    if(failed===this.painter){
      this.painter=canvasPainter(this.score);this.painter.resize(this.width,this.height);this.show(this.painter,'canvas');
    }
    if(failed){failed.canvas.remove();failed.dispose();if(this.engine==='webgpu')void this.load();}this.wake();
  }
  /** 按实际视口限制柔光缓冲的总像素。 */
  resize(width:number,height:number):void{
    const ratio=Math.min(1,window.devicePixelRatio,Math.sqrt(720000/(width*height)));
    this.width=Math.max(1,Math.round(width*ratio));this.height=Math.max(1,Math.round(height*ratio));
    this.painter.resize(this.width,this.height);
    if(this.native&&this.native!==this.painter)this.native.resize(this.width,this.height);
    this.wake();
  }
  /** 用远距离小视角匹配主相机的正交构图。 */
  sync(camera:OrthographicCamera,root:Object3D,spread:number,visible:boolean,shape:number):void{
    camera.updateMatrixWorld();camera.getWorldDirection(this.direction);
    this.target.copy(camera.position).addScaledVector(this.direction,13);
    this.camera.quaternion.copy(camera.quaternion);
    this.target.addScaledVector(this.up.set(0,1,0).applyQuaternion(camera.quaternion),(camera.top+camera.bottom)/2);
    this.camera.position.copy(this.target).addScaledVector(this.direction,-FAR_DISTANCE);
    const h=camera.top-camera.bottom;this.camera.aspect=(camera.right-camera.left)/h;
    this.camera.fov=2*Math.atan(h/(2*FAR_DISTANCE))*180/Math.PI;
    this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
    this.score.tree.position.copy(root.position);this.score.tree.scale.copy(root.scale);
    this.score.tree.quaternion.copy(root.quaternion);this.score.layout(spread,visible,shape);
    this.ready=true;this.wake();
  }
  /** 使用主场景中挂件的世界坐标同步柔光，不再进行第二次拾取。 */
  hover(point:Vector3):void{this.score.hover(point,performance.now()/1000);this.wake();}
  /** 将屏幕触点投到树所在的焦平面。 */
  private position(x:number,y:number):Vector3|null{
    const rect=this.host.getBoundingClientRect();
    this.pointer.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    this.ray.setFromCamera(this.pointer,this.camera);this.plane.setFromNormalAndCoplanarPoint(this.direction,this.target);
    return this.ray.ray.intersectPlane(this.plane,new Vector3());
  }
  /** 在按下的位置蓄光，按住更久会释放更大的星花。 */
  charge(x:number,y:number):void{
    if(!this.ready||this.still.matches)return;
    const at=this.position(x,y);if(!at)return;
    this.score.charge(at,performance.now()/1000);this.charging=true;this.wake();
  }
  /** 手势转为旋转或缩放时立即撤销蓄光。 */
  cancel():void{if(this.charging){this.charging=false;this.score.cancel();this.wake();}}
  /** 从触点发射一团星尘，并启动逐层向上的亮度波。 */
  burst(x:number,y:number):void{
    if(!this.ready||this.still.matches){this.cancel();return;}
    const at=this.position(x,y);if(!at)return;
    const now=performance.now()/1000;this.score.burst(at,now);this.charging=false;this.until=now+1.3;this.wake();
  }
  /** 将横向拖动速度传递到外围星尘。 */
  stir(dx:number):void{if(!this.still.matches){this.score.stir(dx);this.wake();}}
  /** 合并相机、排序完成和交互产生的刷新请求。 */
  private wake=():void=>{if(!this.stopped&&!this.raf&&!document.hidden&&this.present&&this.ready)this.raf=requestAnimationFrame(this.frame);};
  /** 低频光效独立运行，进入后台或静止近观时停止调度。 */
  private frame=(ms:number):void=>{
    this.raf=0;if(this.stopped||document.hidden||!this.present)return;
    const running=!this.still.matches&&(this.score.tree.visible||this.charging||ms/1000<this.until);
    if(this.last<0||!running||ms-this.last>=1000/30-1){
      this.score.update(ms/1000,this.last<0?0:Math.min(.08,(ms-this.last)/1000),this.still.matches);this.last=ms;
      this.draw();
    }
    if(running)this.wake();
  };
  /** 在切换后端或作品截图时绘制当前完整光场。 */
  draw():HTMLCanvasElement{
    if(this.native){
      try{
        const count=this.native.paint(this.camera);
        if(this.native!==this.painter&&count>0){
          this.painter.canvas.remove();this.painter.dispose();this.painter=this.native;this.show(this.painter,this.engine);
        }
      }catch(error){console.warn('光场已切换至兼容绘制',error);this.recover();}
    }
    if(this.painter!==this.native)this.painter.paint(this.camera);
    return this.painter.canvas;
  }
  /** 释放画布、事件及排序资源。 */
  dispose():void{
    this.stopped=true;cancelAnimationFrame(this.raf);this.observer.disconnect();
    document.removeEventListener('visibilitychange',this.wake);this.still.removeEventListener('change',this.wake);
    if(this.native&&this.native!==this.painter)this.native.dispose();
    this.painter.canvas.remove();this.painter.dispose();
  }
}
