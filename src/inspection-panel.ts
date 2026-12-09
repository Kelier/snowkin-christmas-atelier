import {PIXEL_SIZES,readInspectionSettings,saveInspectionSettings,type InspectionSettings,type ViewMode} from './inspection-settings';
import type {ViewStats} from './splat-view';
import {symbol} from './assembly-symbols';
import {actionName} from './character-action';
import type {Kind} from './family-data';
import './inspection.css';

const FORMAT=new Intl.NumberFormat('zh-CN');
/** 创建角色观察面板；只有当前模式可用的设置才进入键盘顺序。 */
export function createInspectionPanel(onChange:(settings:InspectionSettings)=>void){
  const panel=document.createElement('section');
  panel.className='memory-cloud inspect';panel.tabIndex=-1;panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','inspect-name');
  panel.innerHTML=`<div class="inspect-layout">
    <div class="inspect-top"><button class="inspect-back" data-back type="button"><span aria-hidden="true">${symbol('back')}</span><b data-back-label>返回装配</b></button><span class="motion-name"></span><button type="button" class="inspect-options" data-view-options aria-controls="inspect-controls" aria-expanded="true">${symbol('adjust')}画质</button></div>
    <div class="inspect-viewport"></div>
    <div class="inspect-rail" id="inspect-controls"><div class="inspect-identity"><div class="inspect-nameplate">${symbol('ornament')}<h2 id="inspect-name"></h2></div><p class="inspect-ink"></p></div>
      <fieldset class="inspect-field"><legend>渲染方式</legend><div class="inspect-modes"><button type="button" data-mode="mesh">实体模型</button><button type="button" data-mode="cloud">高斯点云</button></div></fieldset>
      <div class="inspect-density" hidden><div class="inspect-range-head"><label for="inspect-points">点云数量</label><output for="inspect-points"></output></div>
        <input id="inspect-points" type="range" min="1" max="80" step="1"><div class="inspect-limits" aria-hidden="true"><span>1 万</span><span>80 万</span></div></div>
      <fieldset class="inspect-field"><legend>像素颗粒</legend><div class="inspect-pixels"></div></fieldset>
      <p class="inspect-readout" data-cloud-state role="status" aria-live="polite"></p>
    </div>
    <div class="inspect-transport"><button class="inspect-play" type="button" data-action></button><p class="inspect-gesture">拖动旋转，<span class="gesture-wheel">滚轮缩放</span><span class="gesture-touch">双指缩放</span>，轻点回弹</p></div>
  </div>`;
  const viewport=panel.querySelector<HTMLDivElement>('.inspect-viewport')!;
  const density=panel.querySelector<HTMLDivElement>('.inspect-density')!;
  const slider=panel.querySelector<HTMLInputElement>('#inspect-points')!;
  const value=panel.querySelector<HTMLOutputElement>('output')!;
  const pixels=panel.querySelector<HTMLDivElement>('.inspect-pixels')!;
  const feedback=panel.querySelector<HTMLElement>('[data-cloud-state]')!;
  const player=panel.querySelector<HTMLButtonElement>('[data-action]')!;
  let clip='',settings=readInspectionSettings(),lastStats:ViewStats|undefined;
  for(const size of PIXEL_SIZES){
    const button=document.createElement('button');button.type='button';button.dataset.pixel=String(size);
    button.textContent=size===1?'原画':size+' px';button.setAttribute('aria-label',size===1?'关闭像素化':size+' 像素颗粒');pixels.append(button);
  }
  const rail=panel.querySelector<HTMLElement>('.inspect-rail')!;
  const toggle=panel.querySelector<HTMLButtonElement>('[data-view-options]')!;
  /** 动作入口先留出完整舞台，画质按钮可随时调出原来的渲染控件。 */
  function showControls(expanded:boolean):void{
    rail.hidden=!expanded;
    panel.classList.toggle('motion-stage',!expanded);
    toggle.setAttribute('aria-expanded',String(expanded));
  }
  toggle.onclick=()=>showControls(rail.hidden);
  /** 更新控件选择态和点数读数。 */
  function sync():void{
    const text=(settings.playing?'暂停':'播放')+' · '+clip;
    player.replaceChildren();const icon=document.createElement('span');icon.className='transport-icon';icon.setAttribute('aria-hidden','true');
    player.dataset.playing=String(settings.playing);player.setAttribute('aria-label',text);player.append(icon,document.createTextNode(text));
    panel.dataset.mode=settings.mode;density.hidden=settings.mode!=='cloud';
    for(const b of panel.querySelectorAll<HTMLButtonElement>('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===settings.mode));
    for(const b of pixels.querySelectorAll<HTMLButtonElement>('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.pixel)===settings.pixel));
    const units=settings.points/10_000;slider.value=String(units);slider.setAttribute('aria-valuetext',units+' 万点');value.value=units+' 万';
    slider.style.setProperty('--inspect-fill',((units-1)/79*100)+'%');
  }
  /** 将选中参数立即传给观察视图，并记住下次打开时的偏好。 */
  function change(next:InspectionSettings,persist=true):void{
    settings=next;sync();if(persist)saveInspectionSettings(settings);
    if(!lastStats||lastStats.mode!==next.mode||(next.mode==='cloud'&&next.points!==lastStats.points))feedback.textContent='正在更新…';
    else ready(lastStats);
    onChange(settings);
  }
  panel.addEventListener('click',e=>{
    const b=(e.target as Element).closest<HTMLButtonElement>('button');if(!b)return;
    if(b===player){change({...settings,playing:!settings.playing});return;}
    if(b.dataset.mode&&b.dataset.mode!==settings.mode)change({...settings,mode:b.dataset.mode as ViewMode});
    if(b.dataset.pixel)change({...settings,pixel:Number(b.dataset.pixel)});
  });
  slider.oninput=()=>change({...settings,points:slider.valueAsNumber*10_000},false);
  slider.onchange=()=>saveInspectionSettings(settings);
  /** 报告实际提交完成的绘制数量，避免参数调节时提前显示新数量。 */
  function ready(stats:ViewStats):void{
    player.disabled=false;lastStats=stats;
    const amount=stats.mode==='mesh'?FORMAT.format(stats.triangles)+' 个三角面':FORMAT.format(stats.points)+' 个点';
    feedback.replaceChildren();const count=document.createElement('span');count.textContent=amount;
    const backend=document.createElement('span');backend.textContent=stats.backend;feedback.append(count,backend);
  }
  /** 每次进入近看时更新角色标识与加载状态。 */
  function open(kind:Kind,name:string,ink:string,hex:string,requested?:ViewMode,fromCover=false):InspectionSettings{
    for(const input of panel.querySelectorAll<HTMLInputElement|HTMLButtonElement>('fieldset button,input'))input.disabled=false;
    clip=actionName(kind);player.disabled=true;
    if(fromCover)settings={...settings,playing:!matchMedia('(prefers-reduced-motion: reduce)').matches};
    showControls(!fromCover);
    panel.querySelector<HTMLElement>('.motion-name')!.textContent=name;
    if(requested)settings={...settings,mode:requested};lastStats=undefined;
    panel.querySelector('h2')!.textContent=name;panel.querySelector('.inspect-ink')!.textContent=ink;
    panel.style.setProperty('--inspect-ink',hex);feedback.textContent='正在读取模型…';panel.hidden=false;document.body.classList.add('inspect-open');sync();return {...settings};
  }
  /** 释放模态布局，让树景恢复原有色彩和清晰度。 */
  function close():void{panel.hidden=true;document.body.classList.remove('inspect-open');viewport.replaceChildren();}
  /** 兼容图像模式保留返回操作，并让不可用的渲染控件退出交互。 */
  function error(message:string):void{
    player.disabled=true;feedback.textContent='图像预览：'+message;
    for(const input of panel.querySelectorAll<HTMLInputElement|HTMLButtonElement>('fieldset button,input'))input.disabled=true;
  }
  return {panel,viewport,open,close,ready,error,settings:()=>({...settings})};
}
