import '../vendor/memory/assets/index-BDsR8lVF.css';
import './memory.css';
import './assembly-glass.css';
import {coverUrl,createRoleCarousel} from './role-carousel';
import {frameAssembly} from './assembly-framing';
import {attachFrostedGlass} from './frosted-glass';
import {symbol,type AssemblySymbol} from './assembly-symbols';
import {createBranchMarker,createBranchPicker,orderCrystals} from './branch-picking';
import {createAssemblyPicker} from './assembly-picker';
import {onDeviceLost,rendererDevice} from './gpu-device';
import {createBranchMaterial,branchGeometry,readBranchBulbs} from './branch-material';
import {app,settings,Group,Mesh,Vector3} from '../vendor/memory/assets/index-BwD7J03l.js';
import type {BufferAttribute,InstancedMesh,Mesh as ThreeMesh,BufferGeometry} from 'three';
import {KINDS,COLORS,LABELS,DEFAULT_COLORS,type Kind} from './family-data';
import {loadVolume,portraitUrl} from './volume';
import {createInspectionPanel} from './inspection-panel';
import type {ViewMode} from './inspection-settings';
import {meshVertices} from './mesh-vertices';
import {showCloud,type CloudView} from './splat-view';

type Toy={kind:Kind;color:number};
const DRAFT_KEY='snowkin.orbit.draft.v1',CONFIG_KEY='snowkin.memory.branches.v1';
const PARAMS=new URLSearchParams(location.search);
const PRESET_NAMES=['环枝','向阳','螺旋'];
const PRESET_ROLES:Kind[]=['plain','cat','pink','dog','fish','milk','lop','baby','mouse','rooster','swirl','angel','egg','hopper','bean','sun','sigma'];

let sceneLost=false;
/** 主场景设备中断后在新画布上恢复，保留已保存的枝位和当前入口。 */
function recoverScene():void{
  const url=new URL(location.href);
  url.searchParams.set('webgl','1');url.searchParams.set('gpuRecovery','1');location.replace(url.href);
}
/** 验证来自浏览器存档的单个枝位，包括用户主动留下的空枝。 */
function isStoredSlot(value:unknown):value is Toy|null{
  if(value===null)return true;
  if(typeof value!=='object')return false;
  const toy=value as Partial<Toy>;
  return toy.kind!==undefined&&KINDS.includes(toy.kind)&&typeof toy.color==='number'&&Number.isInteger(toy.color)&&Boolean(COLORS[toy.color]);
}
/** 读取之前保存的拼装状态，并验证枝位、角色与印色。 */
function restore(capacity:number):{shape:number;slots:(Toy|null)[];arrangement:number;visible:boolean}{
  const fallback={shape:0,slots:Array.from({length:capacity},(_,i):Toy|null=>i<PRESET_ROLES.length?{kind:PRESET_ROLES[i],color:DEFAULT_COLORS[PRESET_ROLES[i]]}:null),arrangement:0,visible:true};
  try{
    const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)??'null'),cfg=JSON.parse(localStorage.getItem(CONFIG_KEY)??'{}');
    if(draft&&Array.isArray(draft.slots)&&[16,17].includes(draft.slots.length)&&draft.slots.every(isStoredSlot)){
      const slots=draft.slots.slice();if(slots.length===16)slots.splice(7,0,null);
      // 前十七个位置继续和旧工作室共享，其余水晶保存在原景的配置里。
      if(Array.isArray(cfg.extraSlots)&&cfg.extraSlots.length===capacity-slots.length&&
        cfg.extraSlots.every(isStoredSlot)){
        slots.push(...cfg.extraSlots);
      }
      while(slots.length<capacity)slots.push(null);
      Object.assign(fallback,{slots,shape:Number.isInteger(draft.shape)?draft.shape:0});
    }
    fallback.arrangement=PRESET_NAMES[cfg.arrangement]?cfg.arrangement:0;fallback.visible=cfg.visible!==false;
  }catch{/* 隐私模式或失效存档使用默认枝位。 */}return fallback;
}
/** 把拼装入口放进原站的氛围面板，首页保留原有交互和镜头。 */
async function mountAssembly():Promise<void>{
  const canvas=document.querySelector<HTMLCanvasElement>('#scene-canvas')!;
  const group=new Group();group.name='MilkFamily';app.pineTree.group.add(group);
  const branch=app.pineTree.group.getObjectByName('CrystalOrnaments') as InstancedMesh;
  const attr=branch.geometry.getAttribute('aOrnamentAnchor') as BufferAttribute;
  const tints=branch.geometry.getAttribute('aOrnamentTint') as BufferAttribute;
  const bulbAt=readBranchBulbs(app.pineTree.group.getObjectByName('MemoryRibbons') as InstancedMesh);
  const anchors=Array.from({length:attr.count},(_,i)=>({x:attr.getX(i),y:attr.getY(i),z:attr.getZ(i),r:attr.getW(i),tint:new Vector3().fromBufferAttribute(tints,i),bulb:bulbAt(attr.getX(i),attr.getY(i),attr.getZ(i))}));
  const draft=restore(anchors.length);group.visible=draft.visible;
  let branchSlots=orderCrystals(anchors,draft.arrangement,PRESET_ROLES.length);
  const geometry=new Map<string,BufferGeometry>(),material=createBranchMaterial();
  const models:(ThreeMesh|null)[]=Array(branchSlots.length).fill(null),epochs:number[]=Array(branchSlots.length).fill(0);
  let slot=0,kind:Kind='plain',color:number=DEFAULT_COLORS.plain,inspection:CloudView|null=null,version=0,previous:HTMLElement|null=null;
  const markBranch=createBranchMarker(canvas,app.cameraRig.camera,branch,()=>branchSlots[slot]);
  const root=document.querySelector<HTMLElement>('#app')!;
  const entry=document.createElement('button');
  entry.type='button';entry.className='memory-entry';entry.setAttribute('aria-controls','assembly-drawer');entry.setAttribute('aria-expanded','false');
  entry.innerHTML=symbol('ornament')+'<span>奶娃装配</span>'+symbol('forward');
  settings.panel.querySelector('header')!.after(entry);
  const launcher=document.createElement('button');
  launcher.type='button';launcher.className='icon-btn assembly-launcher';
  launcher.setAttribute('aria-controls','assembly-drawer');launcher.setAttribute('aria-expanded','false');
  launcher.setAttribute('aria-label','奶娃装配');launcher.innerHTML=symbol('hang')+'<span>装配</span>';
  settings.toggleButton.before(launcher);

  const drawer=document.createElement('section');drawer.id='assembly-drawer';drawer.className='memory-drawer';drawer.hidden=true;drawer.tabIndex=-1;drawer.setAttribute('aria-labelledby','assembly-title');
  drawer.innerHTML=`<h2 id="assembly-title" class="visually-hidden">奶娃装配</h2>
    <header class="deck-head"><div class="deck-position" aria-label="角色序号"><span data-count></span><span aria-hidden="true">/</span><span>${String(KINDS.length)}</span></div>
      <button type="button" data-settings aria-expanded="false" aria-controls="branch-settings"><span data-slot-label></span>${symbol('adjust')}</button>
      <button class="assembly-close" type="button" data-close aria-label="收起装配">${symbol('close')}</button></header>
    <div class="deck-gallery"><div class="role-carousel" role="region" aria-roledescription="轮播" aria-label="角色选择"></div>
      <div class="deck-tools"><div class="assembly-ink"><span data-color-name></span><div class="memory-colors" role="group" aria-label="挂件颜色"></div></div>
      <button type="button" data-install class="primary">${symbol('hang')}<span>挂上</span></button></div></div>
    <div id="branch-settings" hidden><h3>枝位与排列</h3>
      <div class="memory-branch"><div class="branch-field"></div><div class="branch-field"></div></div>
      <div class="branch-removals"><button type="button" data-remove>取下当前挂件</button><button type="button" data-clear>全部卸下</button></div>
      <div class="memory-foot"><label><input type="checkbox" data-pure><span class="assembly-switch" aria-hidden="true"></span>只看原景</label></div>
      <button class="branch-done" type="button" data-done>返回角色${symbol('forward')}</button></div>
    <p class="memory-status" role="status" aria-live="polite"></p>`;
  const inspector=createInspectionPanel(value=>inspection?.configure(value)),cloud=inspector.panel;
  document.body.append(drawer,cloud);
  attachFrostedGlass([entry,cloud.querySelector<HTMLElement>('.inspect-rail')!]);
  const q=<T extends HTMLElement>(s:string)=>drawer.querySelector<T>(s)!;
  const fields=drawer.querySelectorAll<HTMLElement>('.branch-field');
  const selector=createAssemblyPicker(fields[0],'slot','枝位',i=>{
    cancelCruise();slot=i;const toy=draft.slots[slot];if(toy){kind=toy.kind;color=toy.color;}paintUi();
  });
  const preset=createAssemblyPicker(fields[1],'preset','排列',i=>{cancelCruise();draft.arrangement=i;branchSlots=orderCrystals(anchors,i,PRESET_ROLES.length);arrange();persist();paintUi();});
  drawer.addEventListener('picker-open',()=>{selector.close();preset.close();});
  const arrangementIcons:AssemblySymbol[]=['ring','sun','spiral'];
  const arrangements=PRESET_NAMES.map((name,i)=>({name,icon:arrangementIcons[i]}));
  const pure=q<HTMLInputElement>('[data-pure]');
  const palette=q<HTMLDivElement>('.memory-colors'),status=q('.memory-status');
  let beforeClear:(Toy|null)[]|null=null;
  const pendingInstalls=new Map<number,Toy>();
  let statusTimer=0,returnToStudio=false,cruiseRequest=0;
  let framing:ReturnType<typeof frameAssembly>|undefined;
  /** 用户改枝位、接管镜头或离开装配后，迟到的模型仍可保存，但不得再拉动相机。 */
  function cancelCruise():void{cruiseRequest++;framing?.stop();}
  /** 提示覆盖在面板底部，自动退场后空出原有操作空间。 */
  function notify(message:string):void{
    clearTimeout(statusTimer);status.textContent=message;
    statusTimer=window.setTimeout(()=>{status.textContent='';},2400);
  }
  pure.checked=!draft.visible;
  const carousel=createRoleCarousel(q('.role-carousel'),id=>{
    kind=id;color=DEFAULT_COLORS[id];paintRole();
  },()=>void look(undefined,true));
  for(const [i,c] of COLORS.entries()){const b=document.createElement('button');b.type='button';b.title=c.name;b.setAttribute('aria-label',c.name);b.style.setProperty('--swatch',c.hex);palette.append(b);b.onclick=()=>{color=i;paintRole();};}
  /** 浏览和换色只更新三张相邻封面，枝位列表在装配更改时另行刷新。 */
  function paintRole():void{
    carousel.update(kind,color);
    const current=draft.slots[slot];
    q('[data-install] span').textContent=current&&(current.kind!==kind||current.color!==color)?'替换':'挂上';
    [...palette.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===color)));
    q('[data-color-name]').textContent=COLORS[color].name;status.textContent='';
  }
  /** 展开枝位编辑时替换展示区域，让单个角色始终占据主视图。 */
  function setBranchSettings(expanded:boolean,focus=true):void{
    selector.close();preset.close();
    q('#branch-settings').hidden=!expanded;q('.deck-gallery').hidden=expanded;
    q('[data-settings]').setAttribute('aria-expanded',String(expanded));
    if(focus)(expanded?selector.trigger:q('[data-settings]')).focus({preventScroll:true});
  }
  q('[data-settings]').onclick=()=>setBranchSettings(q('#branch-settings').hidden);
  q('[data-done]').onclick=()=>setBranchSettings(false);
  /** 更新选择和树上真实内容，保留当前枝位。 */
  function paintUi():void{
    selector.update(draft.slots.map((toy,i)=>({name:toy?LABELS[toy.kind]:'空枝',number:String(i+1).padStart(2,'0'),image:toy?portraitUrl(toy.kind+'-thumb.webp'):undefined,icon:toy?undefined:'vacant'})),slot);
    preset.update(arrangements,draft.arrangement);
    q('[data-slot-label]').textContent='枝位 '+String(slot+1).padStart(2,'0');
    q<HTMLButtonElement>('[data-remove]').disabled=!draft.slots[slot];
    syncClear();paintRole();
  }
  /** 空树仍允许取消进行中的装配，同一次清空可在下一次编辑前撤销。 */
  function syncClear():void{
    const button=q<HTMLButtonElement>('[data-clear]');
    button.textContent=beforeClear?'撤销全部卸下':'全部卸下';
    button.disabled=!beforeClear&&!draft.slots.some(Boolean)&&pendingInstalls.size===0;
  }
  /** 原树的水晶锚点按高度、朝向或螺旋相位取样，挂件随同原树移动。 */
  function arrange():void{
    for(const [i,a] of branchSlots.entries()){const m=models[i];if(!m)continue;
      const size=.205+(1-Math.min(a.y/5,1))*.12;
      // 头顶贴近水晶下沿，避免特写时水晶和脸相交；最低枝沿径向错开以留出地面。
      const hangingY=a.y-a.r-size,ground=.025;
      const shift=Math.max(0,ground-hangingY)/Math.max(.1,Math.hypot(a.x,a.z));
      m.position.set(a.x*(1.075+shift),Math.max(ground,hangingY),a.z*(1.075+shift));
      m.scale.setScalar(size);m.rotation.y=.34*Math.atan2(a.x,Math.max(.32,a.z));
      // 转为挂件自身坐标，父树移动或挂件转向时仍以原水晶为光源。
      const lamp=m.userData.branchLamp as InstanceType<typeof Vector3>;
      group.localToWorld(lamp.set(a.x,a.y,a.z));m.worldToLocal(lamp);
      m.userData.crystalTint.copy(a.tint);
      const bulb=m.userData.bulbPosition as InstanceType<typeof Vector3>;
      group.localToWorld(bulb.copy(a.bulb.position));m.worldToLocal(bulb);
      m.userData.bulbPhase=a.bulb.phase;m.userData.bulbChain=a.bulb.chain;
    }
  }
  /** 换件时只请求对应角色的低模，防止快速切换时旧请求覆盖新选择。 */
  async function updateSlot(i:number,t:Toy|null=draft.slots[i]):Promise<ThreeMesh|null>{
    const gen=++epochs[i];
    if(!t){
      if(models[i])group.remove(models[i]!);
      models[i]=null;
      if(canvas.hasAttribute('data-ornaments'))canvas.dataset.ornaments=String(group.children.length);
      return null;
    }
    const vol=await loadVolume(t.kind,true);if(gen!==epochs[i])return null;
    const key=t.kind+t.color;let geo=geometry.get(key);
    if(!geo){geo=branchGeometry(vol,t.kind,t.color);geometry.set(key,geo);}
    const m=new Mesh(geo,material);m.name=LABELS[t.kind];m.userData.slot=i;m.userData.branchLamp=new Vector3();m.userData.crystalTint=new Vector3();m.userData.bulbPosition=new Vector3();m.renderOrder=3;
    if(models[i])group.remove(models[i]!);
    models[i]=m;group.add(m);arrange();
    if(canvas.hasAttribute('data-ornaments'))canvas.dataset.ornaments=String(group.children.length);
    return m;
  }
  /** 两套装配共用角色存档，原场景排列另行保存。 */
  function persist():void{try{localStorage.setItem(DRAFT_KEY,JSON.stringify({shape:draft.shape,slots:draft.slots.slice(0,PRESET_ROLES.length)}));localStorage.setItem(CONFIG_KEY,JSON.stringify({arrangement:draft.arrangement,visible:draft.visible,extraSlots:draft.slots.slice(PRESET_ROLES.length)}));}catch{notify('本次修改仅保存在当前页面');}}
  /** 打开所点枝位，其余原站操作照常保留。 */
  function open(i:number,overview=false):void{
    if(drawer.hidden){previous=document.activeElement as HTMLElement;returnToStudio=settings.toggleButton.getAttribute('aria-expanded')==='true';}
    cancelCruise();slot=i;const toy=draft.slots[i];if(toy){kind=toy.kind;color=toy.color;}
    if(settings.toggleButton.getAttribute('aria-expanded')==='true')settings.toggleButton.click();
    entry.setAttribute('aria-expanded','true');launcher.setAttribute('aria-expanded','true');drawer.hidden=false;document.body.classList.add('assembly-open');
    setBranchSettings(false,false);
    framing??=frameAssembly(app,drawer,overview);markBranch(true);
    selector.close();preset.close();paintUi();drawer.focus({preventScroll:true});
  }
  /** 结束当前装配，将焦点送回打开它的工作室或场景。 */
  function closeAssembly():void{
    cancelCruise();markBranch(false);framing?.close();framing=undefined;selector.close();preset.close();drawer.hidden=true;entry.setAttribute('aria-expanded','false');launcher.setAttribute('aria-expanded','false');document.body.classList.remove('assembly-open');
    if(returnToStudio){
      if(settings.toggleButton.getAttribute('aria-expanded')!=='true')settings.toggleButton.click();
      entry.focus({preventScroll:true});
    }else (previous?.isConnected&&previous.offsetParent&&previous!==document.body?previous:canvas).focus({preventScroll:true});
  }
  /** 关闭近看时释放独占显存并恢复原站镜头。 */
  function closeCloud():void{version++;inspection?.dispose();inspection=null;inspector.close();root.inert=false;drawer.inert=false;markBranch(!drawer.hidden);if(sceneLost){recoverScene();return;}app.renderer.setAnimationLoop(app.tick);(drawer.hidden?launcher:q('[data-look]')).focus({preventScroll:true});}
  /** 进入高密度独立观察视图，初始化期间以同一只角色的透明图反馈。 */
  async function look(requested?:ViewMode,fromCover=false):Promise<void>{
    cancelCruise();markBranch(false);const id=++version,role=kind,ink=color;inspector.open(role,LABELS[role],COLORS[ink].name,COLORS[ink].hex,requested,fromCover);
    cloud.querySelector<HTMLElement>('[data-back-label]')!.textContent=drawer.hidden?'返回树景':'返回装配';
    const surface=document.createElement('canvas');surface.tabIndex=0;surface.setAttribute('aria-label','拖动旋转，方向键调整，空格回弹，Home 复位');
    const thumb=new Image();thumb.src=coverUrl(role,ink);thumb.alt=LABELS[role];const main=inspector.viewport;main.replaceChildren(surface,thumb);
    app.renderer.setAnimationLoop(null);root.inert=true;drawer.inert=true;cloud.focus({preventScroll:true});
    // 从当前封面的实际位置移向舞台；模型就绪时沿用正在进行的舞台变换。
    if(fromCover&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const start=q('.role-window').getBoundingClientRect(),end=main.getBoundingClientRect();
      const dx=start.x+start.width/2-end.x-end.width/2,dy=start.y+start.height/2-end.y-end.height/2;
      const scale=start.height/Math.max(1,end.height);
      main.animate([{transform:`translate(${dx}px,${dy}px) scale(${scale})`},{transform:'none'}],
        {duration:360,easing:'cubic-bezier(.22,.75,.22,1)'});
    }
    try{
      const vol=await loadVolume(role);if(id!==version)return;
      inspection=showCloud(surface,vol,meshVertices(vol,role,ink),role,inspector.settings(),
        stats=>{thumb.remove();inspector.ready(stats);},
        msg=>{main.append(thumb);inspector.error(msg);},rendererDevice(app.renderer.backend));
    }catch(error){if(id===version)inspector.error(error instanceof Error?error.message:String(error));}
  }
  launcher.onclick=()=>{if(drawer.hidden)open(slot,true);else closeAssembly();};
  entry.onclick=()=>open(slot,true);q('[data-close]').onclick=closeAssembly;
  q('[data-install]').onclick=async()=>{
    const target=slot,toy={kind,color},request=++cruiseRequest;
    pendingInstalls.set(target,toy);beforeClear=null;syncClear();
    try{
      const model=await updateSlot(target,toy);
      if(!model||models[target]!==model)return;
      draft.slots[target]=toy;
      if(request===cruiseRequest){draft.visible=true;group.visible=true;pure.checked=false;}
      persist();paintUi();
      if(request===cruiseRequest){
        framing?.reveal(model,app.pineTree.group);
        notify('已将'+LABELS[toy.kind]+'挂在 '+String(target+1).padStart(2,'0')+' 号枝位');
      }
    }catch{if(request===cruiseRequest)notify('加载失败，请再次挂上');}
    finally{if(pendingInstalls.get(target)===toy)pendingInstalls.delete(target);syncClear();}
  };
  q('[data-remove]').onclick=()=>{cancelCruise();pendingInstalls.delete(slot);beforeClear=null;draft.slots[slot]=null;void updateSlot(slot);persist();paintUi();notify('已取下挂件');};
  q('[data-clear]').onclick=async()=>{
    cancelCruise();pendingInstalls.clear();
    const restoreSlots=beforeClear;
    beforeClear=!restoreSlots&&draft.slots.some(Boolean)?draft.slots.slice():null;
    draft.slots=restoreSlots??draft.slots.map(()=>null);
    // 每个枝位都递增版本，包括仍在加载首个挂件的空枝。
    const changes=draft.slots.map((toy,i)=>updateSlot(i,toy));
    persist();paintUi();
    notify(restoreSlots?'已恢复原来的挂件':'挂件已全部卸下，点树上的光团重新挂上');
    await Promise.all(changes).catch(()=>notify('部分挂件未能载入，请重新选择'));
  };
  cloud.querySelector<HTMLButtonElement>('[data-back]')!.onclick=closeCloud;
  pure.onchange=()=>{cancelCruise();draft.visible=!pure.checked;group.visible=draft.visible;persist();};
  window.addEventListener('keydown',e=>{if(cloud.hidden&&drawer.hidden)return;if(e.key==='Escape'){e.preventDefault();if(!cloud.hidden)closeCloud();else if(selector.isOpen()||preset.isOpen()){selector.close();preset.close();}else if(!q('#branch-settings').hidden)setBranchSettings(false);else closeAssembly();}if(e.key==='Escape')e.stopImmediatePropagation();},true);
  for(const panel of [cloud,drawer])panel.addEventListener('keydown',e=>{
    if(e.target===drawer)carousel.keydown(e);
    e.stopPropagation();if(panel!==cloud||e.key!=='Tab')return;
    const controls=[...cloud.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),canvas[tabindex]')].filter(el=>el.getClientRects().length);
    const current=controls.indexOf(document.activeElement as HTMLElement);
    if((e.shiftKey&&current<=0)||(!e.shiftKey&&current===controls.length-1)){e.preventDefault();controls[e.shiftKey?controls.length-1:0].focus();}
  });
  settings.toggleButton.addEventListener('click',()=>{
    if(!drawer.hidden&&settings.toggleButton.getAttribute('aria-expanded')==='true'){returnToStudio=false;closeAssembly();settings.toggleButton.focus({preventScroll:true});}
  });
  canvas.addEventListener('wheel',cancelCruise,{passive:true});
  const pickBranch=createBranchPicker(canvas,app.cameraRig.camera,branch,group);
  let tap:{pointer:number;slot:number|null;x:number;y:number}|undefined;
  canvas.addEventListener('pointerdown',e=>{
    cancelCruise();delete canvas.dataset.branchHover;
    if(e.button!==0||!e.isPrimary||!cloud.hidden){tap=undefined;return;}
    tap={pointer:e.pointerId,slot:pickBranch(e.clientX,e.clientY,branchSlots,e.pointerType==='touch',true),x:e.clientX,y:e.clientY};
  });
  canvas.addEventListener('pointermove',e=>{
    if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap=undefined;
    if(!e.buttons&&e.pointerType==='mouse'){
      canvas.toggleAttribute('data-branch-hover',pickBranch(e.clientX,e.clientY,branchSlots,false,false)!==null);
    }
  });
  canvas.addEventListener('pointerleave',()=>{delete canvas.dataset.branchHover;tap=undefined;});
  canvas.addEventListener('pointercancel',()=>{tap=undefined;});
  canvas.addEventListener('pointerup',e=>{
    const start=tap;tap=undefined;
    if(!start||e.pointerId!==start.pointer||start.slot===null||!cloud.hidden||
       app.gestureMode!=='pending'||Math.hypot(e.clientX-start.x,e.clientY-start.y)>6)return;
    app.cancelGesture();open(start.slot);
  });
  paintUi();
  await Promise.all(draft.slots.map((_,i)=>updateSlot(i)));
  canvas.dataset.ornaments=String(group.children.length);
  const role=PARAMS.get('inspect') as Kind|null;
  if(role&&KINDS.includes(role)){kind=role;color=DEFAULT_COLORS[role];paintUi();
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    const mode=PARAMS.get('view');await look(mode==='cloud'||mode==='mesh'?mode:undefined);
  }
}
await app.start();
const sceneCanvas=document.querySelector<HTMLCanvasElement>('#scene-canvas')!;
const sceneDevice=rendererDevice(app.renderer.backend);
sceneCanvas.dataset.renderer=sceneDevice?'WebGPU':'WebGL2';sceneCanvas.dataset.ready='true';
if(sceneDevice)onDeviceLost(sceneDevice,()=>{
  sceneLost=true;
  // 近看正在使用独立画布，可先完成转面，在返回时再重新创建主场景。
  if(!document.querySelector('.memory-cloud:not([hidden])'))recoverScene();
});
if(PARAMS.has('gpuRecovery')){
  const url=new URL(location.href);url.searchParams.delete('gpuRecovery');url.searchParams.delete('webgl');history.replaceState(history.state,'',url.href);
}
if(PARAMS.get('original')!=='1')await mountAssembly();
