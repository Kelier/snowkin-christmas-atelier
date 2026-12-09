import {animateAction,VERTEX_FLOATS,type ActionPose} from './character-action';
import type {Kind} from './family-data';
import {MAX_POINTS,type InspectionSettings} from './inspection-settings';
import Sampler from './sample.worker?worker&inline';
import type {Volume} from './volume';
import {createGpuPainter} from './splat-gpu';
import {createGlPainter} from './splat-gl';
import type {CloudPainter} from './cloud-painter';
import {onDeviceLost} from './gpu-device';

export interface ViewStats {backend:CloudPainter['backend'];mode:InspectionSettings['mode'];points:number;triangles:number}
export interface CloudView {configure(value:InspectionSettings):void;dispose():void}
const STARTUP_LIMIT_MS=6500;
/** 让两套管线共用一份曲面采样、镜头和回弹状态，优先使用主场景的 WebGPU 设备。 */
export function showCloud(initial:HTMLCanvasElement,volume:Volume,vertices:Float32Array,
  role:Kind,initialSettings:InspectionSettings,onReady:(stats:ViewStats)=>void,onFail:(message:string)=>void,sharedDevice?:GPUDevice):CloudView{
  const host=initial.parentElement!,abort=new AbortController(),signals={signal:abort.signal};
  let options={...initialSettings},worker:Worker|undefined,sampleTimer=0,pendingCount=0,lastStats='';
  let surface=initial,painter:CloudPainter|undefined,device:GPUDevice|undefined,owned:GPUDevice|undefined;
  let unsubscribe:(()=>void)|undefined,samples:Float32Array|undefined,area=0,epoch=0,active=true;
  let frame=0,primed=false,checking=false,yaw=0,pitch=0,zoom=1,squash=1,velocity=0,last=0;
  const pose:ActionPose={bones:new Float32Array(48),lift:0,scale:1};
  let elapsed=0,previousDraw=0;
  const pointers=new Map<number,{x:number;y:number}>();
  let travel=0,pinchDistance=0,multiTouch=false;
  /** 限制缩放，滚轮、双指和键盘共享相机范围。 */
  function setZoom(value:number):void{zoom=Math.max(.55,Math.min(2.15,value));schedule();}
  /** 读取两根手指间的距离，避免指尖重叠导致除零。 */
  function distance():number{
    const [a,b]=pointers.values();return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
  }

  /** 在资源及视口就绪后合并刷新，只在相机或形变改变时提交。 */
  function schedule():void{if(active&&!document.hidden&&painter&&(options.mode==='mesh'||samples)&&!frame)frame=requestAnimationFrame(draw);}
  /** 分别处理独占设备与借用的主场景设备。 */
  function release():void{
    unsubscribe?.();unsubscribe=undefined;painter?.dispose();painter=undefined;owned?.destroy();owned=undefined;device=undefined;
    checking=false;primed=false;lastStats='';
  }
  /** 已绑定一种上下文的 canvas 需要更换，保留焦点、观察角度和已有样本。 */
  function useCompatibility():void{
    if(!active)return;epoch++;release();
    const focused=document.activeElement===surface;
    const next=initial.cloneNode(false) as HTMLCanvasElement;
    delete next.dataset.renderer;delete next.dataset.submittedPoints;
    surface.replaceWith(next);surface=next;pointers.clear();if(focused)next.focus();
    try{painter=createGlPainter(surface,volume,vertices,role);if(samples)painter.upload(samples);schedule();}
    catch(error){fail(error);}
  }
  /** 无法继续绘制时显示调用方保留的角色图像。 */
  function fail(reason:unknown):void{
    if(!active)return;
    const message=reason instanceof Error?reason.message:String(reason);
    dispose();onFail(message);
  }
  /** 设备选择、编译和采样并行，关闭面板或超时后销毁迟到的资源。 */
  async function start():Promise<void>{
    if(!navigator.gpu||new URLSearchParams(location.search).has('webgl')){useCompatibility();return;}
    const ticket=epoch,canvas=surface;
    const timeout=window.setTimeout(()=>{if(active&&epoch===ticket)useCompatibility();},STARTUP_LIMIT_MS);
    try{
      let gpu=sharedDevice;
      if(!gpu){
        const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
        if(!active||epoch!==ticket)return;
        if(!adapter)throw Error('没有可用的 WebGPU 适配器');
        gpu=await adapter.requestDevice();
        if(!active||epoch!==ticket){gpu.destroy();return;}
        owned=gpu;
      }
      device=gpu;unsubscribe=onDeviceLost(gpu,useCompatibility);
      const ready=await createGpuPainter(canvas,gpu,volume,vertices,role);
      if(!active||epoch!==ticket){ready.dispose();return;}
      painter=ready;if(samples)ready.upload(samples);schedule();
    }catch{if(active&&epoch===ticket)useCompatibility();}
    finally{clearTimeout(timeout);}
  }
  /** 等到首帧被设备接收再标记显示后端，避免误报仅初始化成功的管线。 */
  function reportReady(stats:ViewStats):void{
    primed=true;surface.dataset.renderer=stats.backend;surface.dataset.viewMode=stats.mode;
    surface.dataset.submittedPoints=String(stats.points);surface.dataset.submittedTriangles=String(stats.triangles);
    const key=[stats.backend,stats.mode,stats.points,stats.triangles].join('/');
    if(key!==lastStats){lastStats=key;onReady(stats);}
  }
  /** 验证首帧的 WebGPU 命令，验证失败时在新画布上重试 WebGL2。 */
  async function verifyFirst(gpu:GPUDevice,error:Promise<GPUError|null>,ticket:number,stats:ViewStats):Promise<void>{
    try{
      const [issue]=await Promise.all([error,gpu.queue.onSubmittedWorkDone()]);
      if(!active||ticket!==epoch)return;
      if(issue){useCompatibility();return;}checking=false;reportReady(stats);schedule();
    }catch{if(active&&ticket===epoch)useCompatibility();}
  }
  /** 按物理像素和材质朝向生成同一帧参数，驱动选定的后端。 */
  function draw(time:number):void{
    frame=0;if(!active||!painter||(options.mode==='cloud'&&!samples))return;
    const h=surface.clientHeight,w=surface.clientWidth;if(!w||!h)return;
    const solid=options.mode==='mesh';
    // 稠密点云限制动画提交频率，暂停和镜头交互仍可即时刷新。
    if(!solid&&options.playing&&previousDraw&&time-previousDraw<30){schedule();return;}
    const step=previousDraw?Math.max(0,Math.min(.10,(time-previousDraw)/1000)):0;
    previousDraw=time;if(options.playing)elapsed+=step;
    animateAction(role,elapsed,pose);
    const ratio=options.pixel===1?Math.min(devicePixelRatio,solid?2:1.45,(solid?1600:1100)/Math.max(w,h)):1/options.pixel;
    surface.dataset.pixelSize=String(options.pixel);
    surface.style.imageRendering=options.pixel===1?'auto':'pixelated';
    const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
    if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
    const dt=Math.min(.028,Math.max(.008,(time-last)/1000));last=time;
    velocity+=((1-squash)*200-velocity*18)*dt;squash+=velocity*dt;
    const factor=Math.min(1.63,1.74*width/height)*zoom,count=options.mode==='cloud'?Math.min(options.points,(samples?.length??0)/VERTEX_FLOATS):0;
    const stats:ViewStats={backend:painter.backend,mode:options.mode,points:count,triangles:options.mode==='mesh'?volume.indices.length/3:0};
    const validating=!primed&&!checking&&device&&painter.backend==='WebGPU'?device:undefined;
    validating?.pushErrorScope('validation');
    try{
      painter.draw({mode:options.mode,points:count,width,height,scaleX:factor*height/width,scaleY:factor,radius:Math.max(.66,Math.sqrt(area/Math.max(1,count))*height*factor*.59*Math.pow(Math.max(1,count)/MAX_POINTS,.18)),yaw,pitch,squash:squash*pose.scale,lift:pose.lift,bones:pose.bones});
    }catch(error){
      if(validating)void validating.popErrorScope();if(painter.backend==='WebGPU')useCompatibility();else fail(error);return;
    }
    if(validating){checking=true;void verifyFirst(validating,validating.popErrorScope(),epoch,stats);}
    else if(!checking)reportReady(stats);
    if(options.playing||Math.abs(velocity)>.002||Math.abs(1-squash)>.0003)schedule();
  }
  host.addEventListener('pointerdown',e=>{
    if(e.target!==surface||pointers.size>=2)return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});surface.setPointerCapture(e.pointerId);
    if(pointers.size===1){travel=0;multiTouch=false;}else{multiTouch=true;pinchDistance=distance();}
  },signals);
  host.addEventListener('pointermove',e=>{
    const previous=pointers.get(e.pointerId);if(!previous)return;
    const dx=e.clientX-previous.x,dy=e.clientY-previous.y;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){const next=distance();setZoom(zoom*next/pinchDistance);pinchDistance=next;return;}
    travel+=Math.abs(dx)+Math.abs(dy);yaw+=dx*.009;pitch=Math.max(-1.2,Math.min(1.2,pitch+dy*.007));schedule();
  },signals);
  host.addEventListener('pointerup',e=>{
    if(!pointers.delete(e.pointerId))return;
    if(!multiTouch&&travel<5){velocity=-1.25;schedule();}
  },signals);
  host.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);},signals);
  host.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);},signals);
  host.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home',' '].includes(e.key))return;e.preventDefault();
    switch(e.key){case 'Home':yaw=pitch=0;zoom=1;break;case 'ArrowLeft':yaw-=.12;break;case 'ArrowRight':yaw+=.12;break;case 'ArrowUp':pitch-=.08;break;case 'ArrowDown':pitch+=.08;break;case ' ':velocity=-1.2;break;}
    schedule();
  },signals);
  host.addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.0012));},{...signals,passive:false});
  document.addEventListener('visibilitychange',()=>{
    previousDraw=0;if(document.hidden){cancelAnimationFrame(frame);frame=0;}else schedule();
  },signals);
  const observer=new ResizeObserver(schedule);observer.observe(host);
  /** 根据实际需要扩大采样池，拖动期间先使用已就绪的样本，减少点数无需重新采样。 */
  function requestSamples():void{
    clearTimeout(sampleTimer);
    const available=(samples?.length??0)/VERTEX_FLOATS;
    if(options.mode==='mesh'||options.points<=available){
      worker?.terminate();worker=undefined;pendingCount=0;return;
    }
    if(worker&&pendingCount>=options.points)return;
    sampleTimer=window.setTimeout(()=>{
      worker?.terminate();const job=new Sampler();worker=job;
      pendingCount=Math.min(MAX_POINTS,Math.max(options.points,available*2));
      job.onmessage=(e:MessageEvent<{samples:Float32Array;area:number}>)=>{
        if(!active||worker!==job)return;
        samples=e.data.samples;area=e.data.area;job.terminate();worker=undefined;pendingCount=0;
        try{painter?.upload(samples);schedule();}catch(error){if(painter?.backend==='WebGPU')useCompatibility();else fail(error);}
      };
      job.onerror=e=>{if(active&&worker===job)fail(e.message||'点云采样失败');};
      job.postMessage({vertices,indices:volume.indices,count:pendingCount});
    },65);
  }
  /** 切换观察媒介时只改变绘制参数，相机、缩放和回弹始终连续。 */
  function configure(value:InspectionSettings):void{
    if(options.playing!==value.playing)previousDraw=0;
    options={...value};requestSamples();schedule();
  }
  requestSamples();void start();
  /** 中止输入监听、采样和待完成的异步初始化。 */
  function dispose():void{if(!active)return;active=false;epoch++;cancelAnimationFrame(frame);abort.abort();clearTimeout(sampleTimer);worker?.terminate();observer.disconnect();release();samples=undefined;}
  return {dispose,configure};
}
