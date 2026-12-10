import type {Mesh,Object3D} from 'three';
import type {app} from '../vendor/memory/assets/index-BwD7J03l.js';

type SceneView=Pick<typeof app,'cameraRig'|'cinemaDirector'|'setCinemaPlaying'|'jumpToShot'>;
type Framing='scene'|'overview'|'branch';
const OVERVIEW_SHOT=4;
const BRANCH_FOV=34;
const RADIANS=Math.PI/180;

/** 沿树外围走较短的一侧，保持在枝条外面再推近挂件。 */
function shortestTurn(angle:number):number{
  return Math.atan2(Math.sin(angle),Math.cos(angle));
}

/** 在装配期间管理全景和挂件特写，使用原场景的相机、光学焦点和手动接管机制。 */
export function frameAssembly(view:SceneView,drawer:HTMLElement,overview:boolean){
  const rig=view.cameraRig,camera=rig.camera,director=view.cinemaDirector;
  const zoom=camera.zoom,priorView=camera.view?{...camera.view}:null;
  const resume=director.isPlaying||director.awaitingOpening,shot=director.currentShotIndex,elapsed=director.shotElapsed;
  let mode:Framing=overview&&(director.awaitingOpening||director.ownsCamera)?'overview':'scene';
  let frame=0,projectionMix=1,startX=0,startY=0,startZoom=zoom;
  let width=innerWidth,height=innerHeight,freeWidth=width,freeHeight=height;
  const pausedForPick=!overview&&director.isPlaying;
  if(pausedForPick)view.setCinemaPlaying(false);
  if(mode==='overview'){view.setCinemaPlaying(false);view.jumpToShot(OVERVIEW_SHOT);}

  /** 将光轴落在树景可见区域的中心，给右侧面板或手机底部面板留出空间。 */
  function project():void{
    if(mode==='scene')return;
    const x=(width-freeWidth)*(mode==='branch'?.5:.4);
    const y=(height-freeHeight)*.5-(mode==='overview'&&freeHeight<height?height*.034:0);
    const fit=mode==='branch'?freeHeight/height:freeHeight<height?Math.min(1.12,freeHeight/height*1.58):1.22;
    camera.zoom=startZoom+(zoom*fit-startZoom)*projectionMix;
    camera.setViewOffset(width,height,startX*width*(1-projectionMix)+x*projectionMix,
      startY*height*(1-projectionMix)+y*projectionMix,width,height);
  }
  /** 仅在布局变化时量取面板，不在巡航途中反复读取 DOM。 */
  function resize():void{
    width=innerWidth;height=innerHeight;
    const rect=drawer.getBoundingClientRect(),bottomSheet=width<=600&&height>width;
    freeWidth=bottomSheet?width:Math.max(90,rect.left);
    freeHeight=bottomSheet?Math.max(90,rect.top):height;
    project();
  }
  const observer=new ResizeObserver(resize);observer.observe(drawer);window.addEventListener('resize',resize);resize();

  /** 终止旧的推镜；当前画面可继续由场景原有的拖动、滚轮或电影镜头接管。 */
  function stop():void{cancelAnimationFrame(frame);frame=0;}

  /** 接到真实模型的包围盒中心，按尺寸确定距离，同时使景深跟随到新枝位。 */
  function reveal(model:Mesh,tree:Object3D):void{
    stop();
    const geometry=model.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const bounds=geometry.boundingBox!;
    const center=model.localToWorld(bounds.getCenter(model.position.clone()));
    const size=bounds.getSize(model.position.clone()).multiply(model.getWorldScale(model.position.clone()));
    const trunk=tree.getWorldPosition(center.clone());
    const from=camera.position.clone(),lookFrom=rig.currentLookTarget.clone(),focusFrom=rig.focusPoint.clone();
    const position=from.clone(),look=lookFrom.clone(),focus=focusFrom.clone();
    const initialYaw=Math.atan2(from.x-trunk.x,from.z-trunk.z);
    const initialRadius=Math.hypot(from.x-trunk.x,from.z-trunk.z);
    const outward=Math.atan2(center.x-trunk.x,center.z-trunk.z);
    const front=model.getWorldDirection(center.clone()),faceYaw=Math.atan2(front.x,front.z);
    // 背侧枝位沿树冠切线接近，把视角限制在角色正面两侧，保留脸部轮廓。
    const side=shortestTurn(outward-faceYaw)+Math.max(-.38,Math.min(.38,shortestTurn(initialYaw-outward)));
    const approach=faceYaw+Math.max(-.78,Math.min(.78,side));
    const aim=center.clone().lerp(trunk,.09);aim.y=center.y+size.y*.25;
    const aspect=freeWidth/freeHeight;
    const distance=Math.max(1.45,Math.max(size.y/.175,Math.max(size.x,size.z)/(.32*aspect))*zoom/(2*Math.tan(BRANCH_FOV*RADIANS/2)));
    // 高枝从略低处观看，顶部的水晶不会投影到脸上；低枝保留草地上方的机位。
    const rise=Math.max(-distance*.12,Math.min(distance*.65,trunk.y+.73-center.y));
    const horizontal=Math.sqrt(distance*distance-rise*rise);
    const end=center.clone();
    end.x+=Math.sin(approach)*horizontal;end.z+=Math.cos(approach)*horizontal;end.y+=rise;
    const endRadius=Math.hypot(end.x-trunk.x,end.z-trunk.z);
    const turn=shortestTurn(Math.atan2(end.x-trunk.x,end.z-trunk.z)-initialYaw);
    const fromFov=camera.fov,started=performance.now();
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:
      Math.min(2200,1050+from.distanceTo(end)*40+Math.abs(turn)*125);
    startX=camera.view?.enabled?camera.view.offsetX/camera.view.fullWidth:0;
    startY=camera.view?.enabled?camera.view.offsetY/camera.view.fullHeight:0;
    startZoom=camera.zoom;mode='branch';
    director.releaseCamera();

    /** 在同一帧同步机位、注视点和景深；绕行弧线避免从树干中穿过。 */
    function move(time:number):void{
      frame=0;
      const t=duration?Math.max(0,Math.min(1,(time-started)/duration)):1;
      const eased=t*t*t*(10+t*(6*t-15));
      const radius=initialRadius+(endRadius-initialRadius)*eased,angle=initialYaw+turn*eased;
      position.set(trunk.x+radius*Math.sin(angle),from.y+(end.y-from.y)*eased,trunk.z+radius*Math.cos(angle));
      look.lerpVectors(lookFrom,aim,eased);focus.lerpVectors(focusFrom,center,eased);
      projectionMix=eased;project();
      rig.applyCinematicFrame(position,look,fromFov+(BRANCH_FOV-fromFov)*eased,focus);
      if(t<1)frame=requestAnimationFrame(advance);
    }
    /** 原站进入其他镜头或开始手动操作时，马上交还相机。 */
    function advance(time:number):void{
      if(!rig.isCinemaFrame||director.ownsCamera){stop();return;}
      move(time);
    }
    move(started);
  }
  /** 收起面板时恢复完整视口；未挂件的全景浏览回到原先的电影进度。 */
  function close():void{
    stop();observer.disconnect();window.removeEventListener('resize',resize);
    if(mode==='scene'){
      if(pausedForPick&&director.ownsCamera&&director.currentShotIndex===shot&&!director.isPlaying)view.setCinemaPlaying(true);
      return;
    }
    camera.zoom=zoom;
    if(priorView?.enabled)camera.setViewOffset(priorView.fullWidth,priorView.fullHeight,priorView.offsetX,priorView.offsetY,priorView.width,priorView.height);
    else camera.clearViewOffset();
    if(mode==='overview'&&director.ownsCamera&&director.currentShotIndex===OVERVIEW_SHOT){
      view.jumpToShot(shot);director.shotElapsed=elapsed;if(resume)view.setCinemaPlaying(true);
    }
  }
  return {reveal,stop,close};
}
