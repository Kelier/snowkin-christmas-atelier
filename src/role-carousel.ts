import {KINDS,DEFAULT_COLORS,LABELS,type Kind} from './family-data';
import {actionName} from './character-action';
import {portraitUrl} from './volume';
import {symbol} from './assembly-symbols';

/** 使用与近看同一套网格、色料和初始姿态的封面。 */
export function coverUrl(kind:Kind,color:number):string{
  return portraitUrl(kind+'-'+color+'-cover.webp');
}

/** 让鼠标、触摸、滚轮和键盘共用同一个循环角色序列。 */
export function createRoleCarousel(host:HTMLElement,onSelect:(kind:Kind)=>void,onPlay:()=>void){
  host.innerHTML=`<button class="role-step" type="button" data-prev aria-label="上一个角色">${symbol('back')}</button>
    <button class="role-cover" type="button" data-look>
      <span class="role-window"><span class="role-track" aria-hidden="true"><img alt="" draggable="false"><img alt="" draggable="false"><img alt="" draggable="false"></span></span>
      <span class="role-caption"><span class="role-name"></span><span class="role-clip"><i aria-hidden="true"></i><span data-clip></span></span></span>
    </button>
    <button class="role-step" type="button" data-next aria-label="下一个角色">${symbol('forward')}</button>`;
  const cover=host.querySelector<HTMLButtonElement>('[data-look]')!;
  const track=host.querySelector<HTMLElement>('.role-track')!;
  const slides=Array.from(track.querySelectorAll('img'));
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const name=host.querySelector<HTMLElement>('.role-name')!;
  const clip=host.querySelector<HTMLElement>('[data-clip]')!;
  const count=host.closest('section')!.querySelector<HTMLElement>('[data-count]')!;
  const announcement=host.querySelector<HTMLElement>('.role-caption')!;
  announcement.setAttribute('aria-live','polite');announcement.setAttribute('aria-atomic','true');
  let index=0,ink=-1,offset=0,animation:Animation|undefined;
  let pointer:{id:number;x:number;y:number;horizontal:boolean}|undefined,blockClick=false;

  /** 三张相邻封面循环挪位，切换时只更新变化的资源。 */
  function update(kind:Kind,color:number):void{
    const next=KINDS.indexOf(kind);
    if(next===index&&ink===color)return;
    index=next;ink=color;
    for(const [i,image] of slides.entries()){
      const neighbor=KINDS[(index+i-1+KINDS.length)%KINDS.length];
      const pigment=i===1?color:DEFAULT_COLORS[neighbor];
      const key=neighbor+'-'+pigment;
      if(image.dataset.cover!==key){image.dataset.cover=key;image.src=coverUrl(neighbor,pigment);}
    }
    cover.dataset.kind=kind;
    name.textContent=LABELS[kind];clip.textContent=actionName(kind);
    cover.setAttribute('aria-label',(reduced.matches?'近看':'播放')+LABELS[kind]+'的动作：'+actionName(kind));
    count.textContent=String(index+1).padStart(2,'0');
  }

  /** 从松手的位置接到新角色，系统减弱动效时直接落位。 */
  function settle(from:number):void{
    animation?.cancel();offset=0;track.style.removeProperty('transform');
    if(from&&!reduced.matches){
      animation=track.animate([
        {transform:'translateX(calc(-100% + '+from+'px))'},
        {transform:'translateX(-100%)'}
      ],{duration:270,easing:'cubic-bezier(.19,.75,.25,1)'});
    }
  }

  /** 连续输入可打断上一段滑行，首尾两个角色也保持同一翻页方向。 */
  function step(direction:number):void{
    const width=track.clientWidth;
    const from=animation?.playState==='running'
      ?new DOMMatrixReadOnly(getComputedStyle(track).transform).m41+width:offset;
    onSelect(KINDS[(index+direction+KINDS.length)%KINDS.length]);
    settle(Math.max(-width,Math.min(width,from+direction*width)));
  }

  host.querySelector<HTMLButtonElement>('[data-prev]')!.onclick=()=>step(-1);
  host.querySelector<HTMLButtonElement>('[data-next]')!.onclick=()=>step(1);
  cover.onclick=e=>{if(e.detail===0||!blockClick)onPlay();blockClick=false;};
  cover.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    settle(0);blockClick=false;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,horizontal:false};
    cover.setPointerCapture(e.pointerId);
  };
  cover.onpointermove=e=>{
    if(!pointer||pointer.id!==e.pointerId)return;
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    if(!pointer.horizontal){
      if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
      blockClick=true;
      if(Math.abs(dy)>Math.abs(dx)){pointer=undefined;return;}
      pointer.horizontal=true;
    }
    offset=Math.max(-track.clientWidth,Math.min(track.clientWidth,dx));
    if(!reduced.matches)track.style.transform='translateX(calc(-100% + '+offset+'px))';
  };
  cover.onpointerup=e=>{
    if(pointer?.id!==e.pointerId)return;
    const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;
    pointer=undefined;
    if(Math.max(Math.abs(dx),Math.abs(dy))>=7)blockClick=true;
    if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>=Math.min(46,track.clientWidth*.16))step(dx<0?1:-1);
    else settle(offset);
  };
  cover.onlostpointercapture=cover.onpointercancel=()=>{
    if(pointer){pointer=undefined;blockClick=true;settle(offset);}
  };
  let lastWheel=-Infinity,travel=0,latched=false;
  host.addEventListener('wheel',e=>{
    if(e.ctrlKey||!e.deltaX&&!e.deltaY)return;
    e.preventDefault();e.stopPropagation();
    const now=performance.now(),delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    if(now-lastWheel>155||Math.sign(delta)!==Math.sign(travel)){travel=0;latched=false;}
    lastWheel=now;travel+=delta*(e.deltaMode===1?16:e.deltaMode===2?track.clientWidth:1);
    if(!latched&&Math.abs(travel)>=30){latched=true;step(Math.sign(travel));}
  },{passive:false});
  /** 焦点在封面或换页箭头时提供与手势等价的键盘操作。 */
  function keydown(e:KeyboardEvent):void{
    if(e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();step(e.key==='ArrowLeft'?-1:1);
    }
  }
  host.addEventListener('keydown',keydown);
  return {update,keydown};
}
