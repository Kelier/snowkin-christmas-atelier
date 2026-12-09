import {portraitAngle} from './portrait';
import {FROST} from './frost-night';
import {rendererDevice} from './gpu-device';
import {StageLights} from './stage-lights';
import {ORBIT_SHAPE} from './orbit-tree';
import {loadAtelierPortraits,atelierPortrait} from './atelier-portraits';
import {SoleContact} from './sole-contact';
import * as T from 'three/webgpu';
import {makeBase,makeTree,makeToy,positions} from './objects';
import {FloorShadow} from './floor-shadow';
import {SHADOW_FRAME} from './assets';
import {studioLights,studioRenderer} from './lighting';
import {response,deform,prepareElastic,relax,type Gesture} from './elastic';
import {type Kind,type Design,type Toy} from './state';

const START_ANGLE=.28;
const TIER_SPACING=.66;
export interface StageApi {
  travel:(position:number,toy:Toy)=>void; setLight?:(reverse:boolean)=>void; wobble:(slot?:number)=>void; draw:(design:Design)=>void; select:(index:number|null)=>void; focus:(index:number)=>void;
  zoom:(step:number)=>void; rotate:(step:number)=>void; home:()=>void; spin:(enabled:boolean)=>void; capture:()=>Promise<string>; inspect:(toy:Toy|null)=>void; backend:string;
}
/** 创建柔软的圆形接触阴影。 */
function softShadow():T.Mesh {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d')!,g=ctx.createRadialGradient(64,64,3,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,.55)');g.addColorStop(.45,'rgba(255,255,255,.20)');g.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const obj=new T.Mesh(new T.PlaneGeometry(6.8,6.8),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),color:0x191219,toneMapped:false,transparent:true,depthWrite:false}));
  obj.rotation.x=-Math.PI/2;obj.position.y=.005;return obj;
}
/** 初始化实时渲染、枝位拾取和鼠标、触摸相机控制。 */
export async function createStage(host:HTMLElement,design:Design,onPick:(index:number|null)=>void):Promise<StageApi>{
  const renderer=new T.WebGPURenderer({alpha:true,antialias:true});
  await Promise.all([renderer.init(),loadAtelierPortraits()]);renderer.autoClear=true;renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.8));
  studioRenderer(renderer);
  const canvas=renderer.domElement;canvas.setAttribute('aria-label','可旋转的奶蛙圣诞树，左右方向键旋转，加减键缩放');canvas.tabIndex=0;
  const poster=host.querySelector('.placeholder');host.append(canvas);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-4,4,4,-4,.1,60),root=new T.Group();
  const groundShadow=softShadow();root.add(groundShadow);scene.add(root);const lights=studioLights(scene,true,true);
  const device=rendererDevice(renderer.backend);canvas.dataset.renderer=device?'WebGPU':'WebGL2';
  const gl=device?null:canvas.getContext('webgl2');
  const maxUniformBytes=gl?Number(gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE)):Infinity;
  const field=new StageLights(host,true,device);
  window.addEventListener('pagehide',event=>{if(!event.persisted)field.dispose();});
  let reverseLight=false;
  const softFloor=new SoleContact();scene.add(softFloor.plane);
  let yaw=START_ANGLE,tilt=.18,magnify=1,frame=0,auto=false,previous=0,draft=design;
  let single:T.Mesh|null=null,shownKey='',progress=0,spread=0,blend=0,sourceSlot=-1,lightingClose=false;
  const sourcePoint=new T.Vector3();let sourceScale=1,sourceYaw=0;
  let selected:number|null=null,currentShape=-1,foundation:T.Object3D|null=null,tree:T.Group|null=null;
  let singleKind:Kind='plain',singleSize=1.86,singleWidth=1.25,singleY=.74;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion:{slot:number|null;kind:Kind;action:Gesture;start:number;strength:number}|null=null;
  const hint=document.createElement('button');hint.type='button';hint.className='branch-hint';hint.hidden=true;host.append(hint);
  const dot=new T.Vector3();let hintIndex=-1;
  hint.onclick=()=>{if(hintIndex>=0)onPick(hintIndex);};
  const cache=new Map<string,T.Mesh>(),pieces=new T.Group();root.add(pieces);
  const halo=new T.Mesh(new T.TorusGeometry(.49,.025,9,52),new T.MeshBasicMaterial({color:'#fbe6a4'}));halo.rotation.x=Math.PI/2;root.add(halo);
  const socket=new T.Mesh(new T.CylinderGeometry(.115,.13,.048,24),new T.MeshStandardMaterial({color:'#c7a367',roughness:.5}));
  const emptyRing=new T.Mesh(new T.TorusGeometry(.175,.013,8,44),new T.MeshBasicMaterial({color:'#ffd59c',toneMapped:false}));
  emptyRing.name='vacancy';emptyRing.rotation.x=-Math.PI/2;emptyRing.position.y=.045;socket.add(emptyRing);
  const markerDot=new T.Mesh(new T.SphereGeometry(.06,12,8),new T.MeshStandardMaterial({color:'#e9d7a4',roughness:.75}));markerDot.scale.y=.58;markerDot.position.y=.038;socket.add(markerDot);
  const ray=new T.Raycaster(),mouse=new T.Vector2();
  /** 将视口缩放、旋转角和俯视角转换为正交相机参数。 */
  function cameraPose():void {
    const width=host.clientWidth,height=host.clientHeight;
    if(!width||!height)return;
    const aspect=width/height;
    const narrow=width<680;
    const treeHeight=Math.max((narrow?8.8:7.45)+spread*2.86,(currentShape===FROST?4.67:narrow?6.1:6.55)/aspect);
    const detailHeight=Math.max(singleSize*(narrow?1.38:1.18),singleWidth/aspect);
    const h=T.MathUtils.lerp(treeHeight,detailHeight,blend)/magnify;
    const cx=.5,cy=.49;
    camera.left=-h*aspect*cx;camera.right=h*aspect*(1-cx);camera.top=h*cy;camera.bottom=-h*(1-cy);camera.updateProjectionMatrix();
    const y=T.MathUtils.lerp(2.65+spread*1.40,singleY,blend);
    const heading=yaw+1.66*spread+blend*(portraitAngle(singleKind)-START_ANGLE-1.66);
    const pitch=tilt+.075*spread*(1-blend)-(currentShape===FROST?.052*(1-spread)*(1-blend):0);
    camera.position.set(13*Math.sin(heading)*Math.cos(pitch),y+13*Math.sin(pitch),13*Math.cos(heading)*Math.cos(pitch));camera.lookAt(0,y,0);
  }
  /** 恢复上一只角色的静止形状，避免换款或中途点击后停在压扁状态。 */
  function rest():void{
    if(!motion)return;const mesh=motion.slot===null?single:pieces.children[motion.slot] as T.Mesh|undefined;
    if(mesh){relax(mesh);mesh.position.y=Number(mesh.userData.restY??0);if(mesh===single)softFloor.pose(mesh,lightingClose?1:0);lights.invalidateShadow();}
    motion=null;
  }
  /** 同一套弹性反馈适用于整树枝位、近景，以及键盘操作。 */
  function play(slot:number|null,action:Gesture,strength=1):void{
    rest();if(reduced.matches)return;
    const kind=slot===null?singleKind:draft.slots[slot]?.kind;if(!kind)return;
    motion={slot,kind,action,strength,start:performance.now()};invalidate();
  }
  /** 为本帧的身体压缩和上部惯性写入独立形态权重。 */
  function animate(now:number):boolean{
    if(!motion)return false;const mesh=motion.slot===null?single:pieces.children[motion.slot] as T.Mesh|undefined;
    if(!mesh){rest();return false;}
    const pose=response(motion.kind,motion.action,(now-motion.start)/1000,motion.strength);
    deform(mesh,pose.press,pose.sway,pose.sway*.72-pose.press*.15);mesh.position.y=Number(mesh.userData.restY??0)+pose.lift*mesh.scale.y;
    if(mesh===single)softFloor.pose(mesh,lightingClose?1:0,pose.press,pose.lift);
    lights.invalidateShadow();
    if(!pose.active&&motion.action!=='hold')rest();return pose.active;
  }
  /** 只在分层工位标出迎向镜头的一个空位，标签通过真实三维坐标投影。 */
  function positionHint():void{
    hint.hidden=true;hintIndex=-1;
    if(progress<.73||progress>1.18||selected!==null)return;
    let best=.03;
    for(let i=0;i<pieces.children.length;i++){
      if(draft.slots[i])continue;
      const piece=pieces.children[i];piece.getWorldPosition(dot);
      const front=(dot.x*camera.position.x+dot.z*camera.position.z)/(13*Math.max(.5,Math.hypot(dot.x,dot.z)));
      if(front>best){best=front;hintIndex=i;}
    }
    if(hintIndex<0)return;
    pieces.children[hintIndex].getWorldPosition(dot);dot.y+=.08;dot.project(camera);
    if(Math.abs(dot.x)>.84||Math.abs(dot.y)>.78)return;
    hint.style.left=((dot.x+1)*50).toFixed(2)+'%';hint.style.top=((1-dot.y)*50).toFixed(2)+'%';
    hint.textContent='空枝位 '+String(hintIndex+1).padStart(2,'0');hint.hidden=false;
  }
  /** 只在编辑或旋转时刷新画面，静止时停止绘制。 */
  function paint(now:number):void {
    frame=0;if(auto && previous)yaw+=Math.min(now-previous,50)*.00018;
    previous=now;const moving=animate(now);cameraPose();field.sync(camera,root,spread,root.visible&&currentShape>=ORBIT_SHAPE,currentShape);renderer.render(scene,camera);if(poster?.isConnected)poster.remove();positionHint();
    if(auto||moving)invalidate();
  }
  /** 合并同一帧内的多个重绘请求。 */
  function invalidate():void {if(!frame)frame=requestAnimationFrame(paint);}
  /** 释放整套结构独占的圆环、实例缓冲与光斑纹理。 */
  function release(object:T.Object3D|null):void{
    if(!object)return;
    root.remove(object);
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    object.traverse(child=>{
      if(child instanceof T.Mesh||child instanceof T.LineSegments){geometries.add(child.geometry);for(const m of Array.isArray(child.material)?child.material:[child.material])materials.add(m);}
      if(child instanceof T.InstancedMesh)child.dispose();
      if(child instanceof T.Sprite){child.material.map?.dispose();materials.add(child.material);}
    });
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials)material.dispose();
  }
  /** 在当前选中枝位下绘制定位环。 */
  function select(index:number|null):void {selected=index;halo.visible=index!==null;if(index!==null){const p=positions(draft.shape)[index];halo.position.set(p.x,p.y+.055,p.z);halo.scale.setScalar(p.size);}invalidate();}
  /** 小容量 WebGL2 设备使用实例顶点属性传矩阵，避免模板在着色器链接时丢失枝叶。 */
  function fitInstanceStorage(node:T.Object3D):void{
    if(!(node instanceof T.InstancedMesh))return;
    const matrix=node.instanceMatrix;
    // Three r180 对至多 1000 个矩阵默认使用 UBO。只调整存储容量，绘制数量仍取 node.count。
    const uniformLimit=1000;
    if(matrix.count>uniformLimit||matrix.array.byteLength<=maxUniformBytes)return;
    const padded=new Float32Array((uniformLimit+1)*16);padded.set(matrix.array);
    node.instanceMatrix=new T.InstancedBufferAttribute(padded,16).setUsage(matrix.usage);
  }
  /** 重建发生变化的结构并复用各款奶蛙。 */
  function draw(value:Design):void {
    if(currentShape===value.shape&&draft===value){select(selected);return;}
    rest();draft=value;groundShadow.visible=value.shape!==ORBIT_SHAPE&&value.shape!==FROST;
    if(currentShape!==value.shape){release(foundation);release(tree);foundation=makeBase(value.shape);tree=makeTree(value.shape);if(gl){tree.traverse(fitInstanceStorage);foundation.traverse(fitInstanceStorage);}root.add(foundation,tree);foundation.receiveShadow=true;tree.traverse(part=>{if(part instanceof T.Mesh){part.castShadow=!part.userData.luminous;part.receiveShadow=!part.userData.luminous&&!part.userData.foliage;}});currentShape=value.shape;}
    pieces.clear();const sites=positions(value.shape);
    value.slots.forEach((toy,i)=>{
      const p=sites[i];let mesh:T.Mesh;
      if(toy){const key=toy.kind+toy.color;if(!cache.has(key)){const model=atelierPortrait(toy);prepareElastic(model);cache.set(key,model);}mesh=cache.get(key)!.clone();mesh.castShadow=true;mesh.receiveShadow=true;}
      else mesh=socket.clone();
      mesh.userData.slot=i;mesh.position.set(p.x,p.y+.025,p.z);mesh.userData.restY=mesh.position.y;mesh.rotation.y=value.shape>=ORBIT_SHAPE?.22+.61*Math.sin(p.angle)+(i%3-1)*.12:Math.atan2(Math.sin(p.angle),Math.cos(p.angle))*.78+(i%3-1)*.105;mesh.scale.setScalar(p.size);pieces.add(mesh);
    });
    if(single)shownKey='';select(selected);setLayers();lights.invalidateShadow();invalidate();
  }
  /** 缩放时保持底座和树顶处于可返回的视野范围内。 */
  function zoom(step:number):void {magnify=T.MathUtils.clamp(magnify+step,.72,1.65);invalidate();}
  const pointers=new Map<number,{x:number;y:number}>();let travelled=0,pinch=0;
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size!==1)field.cancel();if(pointers.size===1){field.charge(e.clientX,e.clientY);travelled=0;pinch=0;if(single&&blend>.96){const rect=canvas.getBoundingClientRect();mouse.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);ray.setFromCamera(mouse,camera);if(ray.intersectObject(single,false).length)play(null,'hold');}}});
  let hoveredSlot=-1,lastHoverTime=0;
  canvas.addEventListener('pointerleave',()=>{hoveredSlot=-1;});
  canvas.addEventListener('pointermove',e=>{
    const point=pointers.get(e.pointerId);
    if(!point){
      if(currentShape!==FROST||blend>.02||e.pointerType!=='mouse'||performance.now()-lastHoverTime<40)return;
      lastHoverTime=performance.now();const box=canvas.getBoundingClientRect(),projected=new T.Vector3(),hit=new T.Vector3();
      let near=Math.max(14,Math.min(34,box.height*.033)),slot=-1;
      pieces.children.forEach((child,i)=>{
        if(!draft.slots[i])return;child.getWorldPosition(projected);projected.y+=child.scale.y*.53;
        const world=projected.clone();projected.project(camera);const distance=Math.hypot((projected.x+1)*box.width/2+box.left-e.clientX,(1-projected.y)*box.height/2+box.top-e.clientY);
        if(distance<near){near=distance;slot=i;hit.copy(world);}
      });
      if(slot>=0&&slot!==hoveredSlot)field.hover(hit);hoveredSlot=slot;return;
    }
    const dx=e.clientX-point.x,dy=e.clientY-point.y;point.x=e.clientX;point.y=e.clientY;travelled+=Math.abs(dx)+Math.abs(dy);
    if(travelled>=6)field.cancel();
    if(travelled>=6&&motion?.action==='hold')rest();
    if(pointers.size===2){const [a,b]=[...pointers.values()];const length=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)zoom((length-pinch)*.003);pinch=length;travelled=99;}
    else{field.stir(dx);yaw-=dx*.009;if(e.pointerType!=='touch')tilt=T.MathUtils.clamp(tilt+dy*.004,.045,.72);invalidate();}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);
    if(travelled<6)field.burst(e.clientX,e.clientY);
    if(single&&blend>.70){if(motion?.action==='hold'){const strength=response(singleKind,'hold',(performance.now()-motion.start)/1000).press;play(null,'release',strength);}return;}
    if(travelled>=6)return;
    const box=canvas.getBoundingClientRect();mouse.set((e.clientX-box.left)/box.width*2-1,1-(e.clientY-box.top)/box.height*2);ray.setFromCamera(mouse,camera);
    const hit=ray.intersectObjects([...pieces.children,...(tree?.children??[])],false)[0];
    const slot=hit&&Number.isInteger(hit.object.userData.slot)?Number(hit.object.userData.slot):null;onPick(slot);if(slot!==null&&draft.slots[slot])play(slot,'tap');
  });
  canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);field.cancel();rest();invalidate();});
  canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')yaw-=.15;else if(e.key==='ArrowRight')yaw+=.15;else if(e.key==='+')zoom(.12);else if(e.key==='-')zoom(-.12);else return;e.preventDefault();invalidate();});
  /** 近景适度超采样以保留瞳孔、指缝和涂色边缘，同时约束大屏像素开销。 */
  function fitCanvas():void{
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(window.devicePixelRatio,1.6,Math.sqrt(1800000/(w*h)));
    renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);field.resize(w,h);invalidate();
  }
  const observer=new ResizeObserver(fitCanvas);observer.observe(host);
  /** 每层树枝和枝位同步升起，螺旋树的长丝带沿树高连续伸展。 */
  function setLayers():void{
    if(!tree)return;
    for(const part of tree.children){
      if(!part.userData.ribbon){part.position.y=(.25+TIER_SPACING*part.userData.level)*spread;continue;}
      const mesh=part as T.Mesh,attribute=mesh.geometry.getAttribute('position'),base=part.userData.originalY as Float32Array;
      for(let i=0;i<base.length;i++)attribute.setY(i,base[i]+spread*(.25+TIER_SPACING*Math.max(0,base[i]-.5)));
      attribute.needsUpdate=true;mesh.geometry.computeBoundingSphere();
    }
    const sites=positions(draft.shape);
    pieces.children.forEach((piece,i)=>{
      const level=i<8?0:i<13?1:i<16?2:3;
      const ring=piece.getObjectByName('vacancy');if(ring)ring.visible=spread>.38;
      const restY=sites[i].y+.025+(.25+level*TIER_SPACING)*spread;
      piece.userData.restY=restY;if(motion?.slot!==i)piece.position.y=restY;
    });
    if(selected!==null)halo.position.y=pieces.children[selected].position.y+.03;
  }
  /** 从所选枝位取出角色进入检视轨道，未上树的零件从空位进入。 */
  function loadSpecimen(toy:Toy):void{
    if(single)scene.remove(single);
    if(sourceSlot>=0&&pieces.children[sourceSlot])pieces.children[sourceSlot].visible=true;
    shownKey=toy.kind+toy.color;singleKind=toy.kind;
    if(!cache.has(shownKey)){const model=atelierPortrait(toy);prepareElastic(model);cache.set(shownKey,model);}
    single=cache.get(shownKey)!.clone();scene.add(single);single.castShadow=true;single.receiveShadow=true;
    const box=new T.Box3().setFromBufferAttribute(single.geometry.getAttribute('position') as T.BufferAttribute);
    const size=box.getSize(new T.Vector3());single.userData.sole=box.min.y;softFloor.bind(single);
    singleSize=Math.max(.88,size.y*1.32);singleWidth=Math.max(size.x,size.z)*1.42;singleY=size.y*.49;
    const match=selected??draft.slots.findIndex(item=>item?.kind===toy.kind);
    const i=match>=0?match:Math.max(0,draft.slots.findIndex(item=>!item));
    const piece=pieces.children[i];sourcePoint.copy(piece.position);sourceScale=piece.scale.x;sourceYaw=piece.rotation.y;
    sourceSlot=draft.slots[i]?i:-1;
  }
  /** 从总装经爆炸图连续移镜至独立零件，倒转滚轮时沿原路径重新入座。 */
  function travel(value:number,toy:Toy):void{
    if(motion&&progress!==value)rest();
    progress=T.MathUtils.clamp(value,0,2);
    const nextSpread=T.MathUtils.smoothstep(progress,0,1);
    if(spread!==nextSpread){spread=nextSpread;setLayers();}
    blend=T.MathUtils.smoothstep(progress,1,2);
    if(progress>1&&(!single||shownKey!==toy.kind+toy.color))loadSpecimen(toy);
    if(single&&blend>0){
      if(sourceSlot>=0)pieces.children[sourceSlot].visible=false;
      const lift=.55*Math.sin(Math.PI*blend),y=T.MathUtils.lerp(sourcePoint.y,-Number(single.userData.sole),blend)+lift;
      single.position.set(sourcePoint.x*(1-blend),y,sourcePoint.z*(1-blend));
      single.userData.restY=y;single.scale.setScalar(T.MathUtils.lerp(sourceScale,1,blend)*(sourceSlot<0?T.MathUtils.smoothstep(blend,0,.18):1));single.rotation.y=sourceYaw*(1-blend);
      single.visible=true;
    }else if(single){
      scene.remove(single);single=null;shownKey='';if(sourceSlot>=0)pieces.children[sourceSlot].visible=true;sourceSlot=-1;
    }
    const heading=yaw+1.66*spread+blend*(portraitAngle(singleKind)-START_ANGLE-1.66);
    const shift=-9*blend;
    root.position.set(shift*Math.cos(heading),-2.0*blend,-shift*Math.sin(heading));
    root.scale.setScalar(1-.50*blend);root.visible=blend<.997;
    const close=blend>.94;
    if(close!==lightingClose){lightingClose=close;lights.place(close,reverseLight);}
    if(close&&single)softFloor.pose(single,T.MathUtils.smoothstep(blend,.94,1));
    else softFloor.plane.visible=false;
    lights.invalidateShadow();invalidate();
  }
  /** 直接进入两端视角供图鉴渲染和保存使用。 */
  function inspect(toy:Toy|null):void{travel(toy?2:0,toy??{kind:'plain',color:6});}
  /** 实时移动灯组，同时更新脚下软影与反射，不改变角色或镜头的姿态。 */
  function setLight(reverse:boolean):void{
    reverseLight=reverse;lights.place(lightingClose,reverse);
    
    invalidate();
  }
  draw(design);
  return {travel,setLight,draw,select,inspect,wobble(slot){if(slot!==undefined)play(slot,'land');else if(single)play(null,'tap');else if(selected!==null)play(selected,'tap');},focus(index){yaw=positions(draft.shape)[index].angle-1.66*spread;invalidate();},zoom,rotate(step){yaw+=step;invalidate();},home(){yaw=START_ANGLE;tilt=.18;magnify=1;invalidate();},spin(enabled){auto=enabled;previous=0;invalidate();},
    async capture(){cameraPose();try{await renderer.renderAsync(scene,camera);return snapshot(canvas,field.draw());}finally{cameraPose();invalidate();}},backend:'isWebGPUBackend' in renderer.backend?'WebGPU':'WebGL 2'};
}
/** 合成透明场景和相册底色，限制本机存档的尺寸。 */
export function snapshot(source:HTMLCanvasElement,field?:HTMLCanvasElement):string {
  const canvas=document.createElement('canvas');canvas.width=700;canvas.height=540;const ctx=canvas.getContext('2d')!;
  ctx.fillStyle=getComputedStyle(document.getElementById('visual')!).backgroundColor;ctx.fillRect(0,0,700,540);
  if(field){const ratio=540/field.height;ctx.globalCompositeOperation='screen';ctx.drawImage(field,(700-field.width*ratio)/2,0,field.width*ratio,540);ctx.globalCompositeOperation='source-over';}
  const fit=540/source.height;ctx.drawImage(source,(700-source.width*fit)/2,0,source.width*fit,540);return canvas.toDataURL('image/webp',.83);
}
/** 取真实模型的当前几何包围盒构图，用与工作台相同的 PBR 灯光生成图集。 */
export async function renderCatalog(toys:Toy[],width=300,height=250,yaw?:number,reverse=false,shadowsOnly=false):Promise<string[]>{
  const renderer=new T.WebGPURenderer({alpha:true,antialias:true});await renderer.init();renderer.setPixelRatio(shadowsOnly?1:1.6);renderer.setSize(width,height);renderer.setClearColor(0,0);studioRenderer(renderer);
  const scene=new T.Scene();studioLights(scene,true).place(true,reverse);const camera=new T.OrthographicCamera(-1,1,1,-1,.1,20),images:string[]=[];
  const output=document.createElement('canvas');output.width=width;output.height=height;
  const context=output.getContext('2d')!;context.imageSmoothingQuality='high';
  const shadow=shadowsOnly?new FloorShadow():null;
  if(shadow){scene.add(shadow.plane);shadow.reversed=reverse;}
  for(const toy of toys){
    const model=makeToy(toy);model.castShadow=true;model.receiveShadow=true;scene.add(model);model.geometry.computeBoundingBox();const box=model.geometry.boundingBox!,size=box.getSize(new T.Vector3());
    const center=box.getCenter(new T.Vector3()),aspect=width/height,span=Math.max(size.y*1.17,(size.x+.15*size.z)*1.19/aspect)*(shadow?SHADOW_FRAME:1);
    if(shadow){shadow.plane.position.y=box.min.y-.0006;shadow.update(model);model.visible=false;}
    camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();
    const poseYaw=yaw??portraitAngle(toy.kind);camera.position.set(center.x+7*Math.sin(poseYaw),center.y+.70,center.z+7*Math.cos(poseYaw));camera.lookAt(center);
    await renderer.renderAsync(scene,camera);
    context.clearRect(0,0,width,height);context.drawImage(renderer.domElement,0,0,width,height);
    images.push(output.toDataURL('image/png'));scene.remove(model);model.geometry.dispose();
    if(!Array.isArray(model.material))model.material.dispose();
  }
  renderer.dispose();return images;
}
