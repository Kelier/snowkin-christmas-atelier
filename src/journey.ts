/** 三个观察工位共用同一条连续的相机轨道。 */
export interface Journey {
  go:(station:number,immediate?:boolean)=>void;
  sync:()=>void;
}

/** 把滚轮、触屏和键盘输入变成与帧率无关的观察位置。 */
export function createJourney(
  surface:HTMLElement,
  isActive:()=>boolean,
  onMove:(position:number,station:number)=>void
):Journey{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let current=0,target=0,frame=0,previous=0;
  let finger:{id:number;x:number;y:number;origin:number}|null=null;

  /** 按实际帧间隔平滑追随目标，屏幕静止后停止调度。 */
  function advance(now:number):void{
    frame=0;
    const elapsed=previous?Math.min(now-previous,60):16;
    previous=now;
    current+=(target-current)*(1-Math.exp(-elapsed/85));
    if(Math.abs(target-current)<.0015)current=target;
    onMove(current,Math.round(current));
    if(current!==target)frame=requestAnimationFrame(advance);
    else previous=0;
  }

  /** 直接跳转用于复位、保存预览及减少动态效果偏好。 */
  function go(value:number,immediate=false):void{
    target=Math.max(0,Math.min(2,value));
    if(immediate||reduced.matches){
      if(frame)cancelAnimationFrame(frame);
      frame=0;previous=0;current=target;onMove(current,Math.round(current));return;
    }
    if(!frame)frame=requestAnimationFrame(advance);
  }

  window.addEventListener('wheel',event=>{
    if(!isActive()||event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
    const unit=event.deltaMode===1?16:event.deltaMode===2?surface.clientHeight:1;
    event.preventDefault();
    go(target+Math.max(-220,Math.min(220,event.deltaY*unit))/575);
  },{passive:false});

  surface.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch'||(event.target as Element).closest('button,input'))return;
    if(!event.isPrimary){finger=null;return;}
    finger={id:event.pointerId,x:event.clientX,y:event.clientY,origin:target};
  });
  surface.addEventListener('pointermove',event=>{
    if(!isActive()||!finger||finger.id!==event.pointerId)return;
    const dx=event.clientX-finger.x,dy=finger.y-event.clientY;
    if(Math.abs(dy)>6&&Math.abs(dy)>Math.abs(dx)*1.25)go(finger.origin+dy/Math.max(175,surface.clientHeight*.47));
  });
  surface.addEventListener('pointerup',()=>{finger=null;});
  surface.addEventListener('pointercancel',()=>{finger=null;});
  window.addEventListener('keydown',event=>{
    if(!isActive()||event.altKey||event.ctrlKey||event.metaKey)return;
    const forward=['ArrowDown','PageDown'].includes(event.key),back=['ArrowUp','PageUp'].includes(event.key);
    if(forward||back){event.preventDefault();go(Math.round(target)+(forward?1:-1));}
    else if(event.key==='Home'||event.key==='End'){event.preventDefault();go(event.key==='Home'?0:2);}
  });
  return {go,sync:()=>onMove(current,Math.round(current))};
}
