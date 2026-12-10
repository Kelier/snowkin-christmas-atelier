import type {Group,InstancedMesh,PerspectiveCamera} from 'three';
import {Raycaster,Vector2,Vector3} from '../vendor/memory/assets/index-BwD7J03l.js';

interface Crystal {x:number;y:number;z:number;r:number}

/** 保留旧存档的枝位次序，再把旧排列跳过的水晶依次开放为可装配位置。 */
export function orderCrystals<T extends Crystal>(anchors:T[],arrangement:number,legacySlots:number):T[]{
  const ordered=[...anchors].sort((a,b)=>a.y-b.y);
  if(arrangement===1)ordered.sort((a,b)=>b.z-a.z);
  if(arrangement===2)ordered.sort((a,b)=>(Math.atan2(a.x,a.z)+a.y*2.7)-(Math.atan2(b.x,b.z)+b.y*2.7));
  const kept=Array.from({length:legacySlots},(_,i)=>ordered[arrangement===1?i:Math.round(i*(ordered.length-1)/(legacySlots-1))]);
  const used=new Set(kept);
  return [...kept,...ordered.filter(anchor=>!used.has(anchor))];
}

/** 水晶顶点的摆动由着色器完成，使用其枝位中心、真实半径和屏幕容差拾取光团。 */
export function createBranchPicker(canvas:HTMLCanvasElement,camera:PerspectiveCamera,crystals:InstancedMesh,models:Group){
  const ray=new Raycaster(),pointer=new Vector2(),world=new Vector3(),projected=new Vector3(),offset=new Vector3();
  /** 先取最前方实体表面，没有直接命中时才使用最近光晕的触摸容差。 */
  return function pick(x:number,y:number,anchors:Crystal[],touch:boolean,includeModels:boolean):number|null{
    const rect=canvas.getBoundingClientRect();
    pointer.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    camera.updateWorldMatrix(true,false);crystals.updateWorldMatrix(true,false);
    ray.setFromCamera(pointer,camera);
    let direct:number|null=null,depth=Infinity,halo:number|null=null,gap=Infinity,haloDepth=Infinity;
    if(includeModels&&models.visible){
      const hit=ray.intersectObjects(models.children,false)[0];
      if(hit){direct=hit.object.userData.slot;depth=hit.distance;}
    }
    const worldScale=crystals.matrixWorld.getMaxScaleOnAxis();
    for(const [slot,anchor] of anchors.entries()){
      world.set(anchor.x,anchor.y,anchor.z).applyMatrix4(crystals.matrixWorld);
      projected.copy(world).project(camera);
      if(projected.z< -1||projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1)continue;
      const radius=anchor.r*worldScale;
      const distance=offset.copy(world).sub(ray.ray.origin).dot(ray.ray.direction);
      const radial=ray.ray.distanceSqToPoint(world);
      if(radial<=radius*radius){
        const front=distance-Math.sqrt(radius*radius-radial);
        if(front<depth){depth=front;direct=slot;}
        continue;
      }
      const px=Math.hypot((projected.x-pointer.x)*rect.width/2,(projected.y-pointer.y)*rect.height/2);
      const viewDepth=-offset.copy(world).applyMatrix4(camera.matrixWorldInverse).z;
      const radiusPx=radius*camera.projectionMatrix.elements[5]*rect.height/(2*viewDepth);
      const edge=px-radiusPx;
      if(px<=Math.max(touch?22:10,radiusPx+(touch?7:4))&&(edge<gap||(edge===gap&&distance<haloDepth))){
        gap=edge;haloDepth=distance;halo=slot;
      }
    }
    return direct??halo;
  };
}

/** 用单个透景细环标出正在编辑的水晶，关闭装配或进入角色动作时停止追踪。 */
export function createBranchMarker(canvas:HTMLCanvasElement,camera:PerspectiveCamera,crystals:InstancedMesh,selected:()=>Crystal){
  const ring=document.createElement('span'),position=new Vector3();
  ring.className='branch-focus';ring.hidden=true;ring.setAttribute('aria-hidden','true');document.body.append(ring);
  let frame=0;
  /** 原画布铺满视口，相机的偏移已包含在投影矩阵中。 */
  function draw():void{
    const anchor=selected();
    position.set(anchor.x,anchor.y,anchor.z).applyMatrix4(crystals.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    const depth=-position.z;
    position.applyMatrix4(camera.projectionMatrix);
    ring.hidden=Math.abs(position.x)>1||Math.abs(position.y)>1||Math.abs(position.z)>1;
    if(!ring.hidden){
      const width=canvas.clientWidth,height=canvas.clientHeight;
      const diameter=Math.max(18,anchor.r*crystals.matrixWorld.getMaxScaleOnAxis()*height*camera.projectionMatrix.elements[5]/depth+9);
      ring.style.width=ring.style.height=diameter+'px';
      ring.style.transform='translate('+((1+position.x)*width/2)+'px,'+((1-position.y)*height/2)+'px) translate(-50%,-50%)';
    }
    frame=requestAnimationFrame(draw);
  }
  return (active:boolean):void=>{
    cancelAnimationFrame(frame);ring.hidden=true;if(active)draw();
  };
}
