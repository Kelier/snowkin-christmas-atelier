import '../vendor/memory/assets/index-BDsR8lVF.css';
import './memory.css';
import './assembly-glass.css';
import {coverUrl,createRoleCarousel} from './role-carousel';
import {frameAssembly} from './assembly-framing';
import {attachFrostedGlass} from './frosted-glass';
import {symbol,type AssemblySymbol} from './assembly-symbols';
import {createAssemblyPicker} from './assembly-picker';
import {onDeviceLost,rendererDevice} from './gpu-device';
import {app,settings,Group,Geometry,Attribute,Mesh,Material,Vector2,Raycaster} from '../vendor/memory/assets/index-BwD7J03l.js';
import type {BufferAttribute,InstancedMesh,Mesh as ThreeMesh,BufferGeometry,MeshBasicMaterial} from 'three';
import {KINDS,COLORS,LABELS,DEFAULT_COLORS,type Kind} from './family-data';
import {loadVolume,sculptColors,portraitUrl} from './volume';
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
/** 读取之前保存的拼装状态，并验证枝位、角色与印色。 */
function restore():{shape:number;slots:(Toy|null)[];arrangement:number;visible:boolean}{
  const fallback={shape:0,slots:PRESET_ROLES.map(kind=>({kind,color:DEFAULT_COLORS[kind]})),arrangement:0,visible:true};
  try{
    const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)??'null'),cfg=JSON.parse(localStorage.getItem(CONFIG_KEY)??'{}');
    if(draft&&Array.isArray(draft.slots)&&[16,17].includes(draft.slots.length)&&draft.slots.every((t:Toy|null)=>t===null||(KINDS.includes(t.kind)&&Number.isInteger(t.color)&&Boolean(COLORS[t.color])))){
      const slots=draft.slots.slice();if(slots.length===16)slots.splice(7,0,null);
      Object.assign(fallback,{slots,shape:Number.isInteger(draft.shape)?draft.shape:0});
    }
    fallback.arrangement=PRESET_NAMES[cfg.arrangement]?cfg.arrangement:0;fallback.visible=cfg.visible!==false;
  }catch{/* 隐私模式或失效存档使用默认枝位。 */}return fallback;
}
/** 把拼装入口放进原站的氛围面板，首页保留原有交互和镜头。 */
async function mountAssembly():Promise<void>{
  const draft=restore(),canvas=document.querySelector<HTMLCanvasElement>('#scene-canvas')!;
  const group=new Group();group.name='MilkFamily';app.pineTree.group.add(group);group.visible=draft.visible;
  const branch=app.pineTree.group.getObjectByName('CrystalOrnaments') as InstancedMesh;
  const attr=branch.geometry.getAttribute('aOrnamentAnchor') as BufferAttribute;
  const anchors=Array.from({length:attr.count},(_,i)=>({x:attr.getX(i),y:attr.getY(i),z:attr.getZ(i),r:attr.getW(i)}));
  const geometry=new Map<string,BufferGeometry>(),material:MeshBasicMaterial=new Material({vertexColors:true,side:2,toneMapped:true,fog:true});
  const models:(ThreeMesh|null)[]=Array(17).fill(null),epochs:number[]=Array(17).fill(0);
  let slot=0,kind:Kind='plain',color:number=DEFAULT_COLORS.plain,inspection:CloudView|null=null,version=0,previous:HTMLElement|null=null;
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
    <div id="branch-settings" hidden><h3>枝位与树形</h3>
      <div class="memory-branch"><div class="branch-field"></div><div class="branch-field"></div></div>
      <button type="button" data-remove>取下当前挂件</button>
      <div class="memory-foot"><label><input type="checkbox" data-pure><span class="assembly-switch" aria-hidden="true"></span>只看原景</label><a data-atelier>更多树形${symbol('forward')}</a></div>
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
  const preset=createAssemblyPicker(fields[1],'preset','排列',i=>{cancelCruise();draft.arrangement=i;arrange();persist();paintUi();});
  drawer.addEventListener('picker-open',()=>{selector.close();preset.close();});
  const arrangementIcons:AssemblySymbol[]=['ring','sun','spiral'];
  const arrangements=PRESET_NAMES.map((name,i)=>({name,icon:arrangementIcons[i]}));
  const pure=q<HTMLInputElement>('[data-pure]');
  const palette=q<HTMLDivElement>('.memory-colors'),status=q('.memory-status');
  let statusTimer=0,returnToStudio=false,cruiseRequest=0;
  let framing:ReturnType<typeof frameAssembly>|undefined;
  /** 用户改枝位、接管镜头或离开装配后，迟到的模型仍可保存，但不得再拉动相机。 */
  function cancelCruise():void{cruiseRequest++;framing?.stop();}
  /** 提示覆盖在面板底部，自动退场后空出原有操作空间。 */
  function notify(message:string):void{
    clearTimeout(statusTimer);status.textContent=message;
    statusTimer=window.setTimeout(()=>{status.textContent='';},2400);
  }
  const atelier=q<HTMLAnchorElement>('[data-atelier]');atelier.href='./atelier.html';
  const embedded=(globalThis as typeof globalThis & {memoryAtelier?:string}).memoryAtelier;
  if(embedded)atelier.onclick=e=>{e.preventDefault();const layer=document.createElement('div');layer.className='memory-other';
    const frame=document.createElement('iframe');frame.title='树形工作室';frame.srcdoc=embedded;const back=document.createElement('button');back.textContent='返回原景';layer.append(frame,back);document.body.append(layer);
    app.renderer.setAnimationLoop(null);back.onclick=()=>{layer.remove();app.renderer.setAnimationLoop(app.tick);location.reload();};};
  pure.checked=!draft.visible;
  const carousel=createRoleCarousel(q('.role-carousel'),id=>{
    kind=id;color=DEFAULT_COLORS[id];paintRole();
  },()=>void look(undefined,true));
  for(const [i,c] of COLORS.entries()){const b=document.createElement('button');b.type='button';b.title=c.name;b.setAttribute('aria-label',c.name);b.style.setProperty('--swatch',c.hex);palette.append(b);b.onclick=()=>{color=i;paintRole();};}
  /** 浏览和换色只更新三张相邻封面，枝位列表在装配更改时另行刷新。 */
  function paintRole():void{
    carousel.update(kind,color);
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
    paintRole();
  }
  /** 原树的水晶锚点按高度、朝向或螺旋相位取样，挂件随同原树移动。 */
  function arrange():void{
    const ordered=anchors.map((a,i)=>({a,i})).sort((u,v)=>u.a.y-v.a.y);
    if(draft.arrangement===1)ordered.sort((u,v)=>v.a.z-u.a.z);
    if(draft.arrangement===2)ordered.sort((u,v)=>(Math.atan2(u.a.x,u.a.z)+u.a.y*2.7)-(Math.atan2(v.a.x,v.a.z)+v.a.y*2.7));
    for(let i=0;i<17;i++){const m=models[i];if(!m)continue;const n=draft.arrangement===1?i:Math.round(i*(ordered.length-1)/16),a=ordered[n].a;
      const size=.205+(1-Math.min(a.y/5,1))*.12;
      // 头顶贴近水晶下沿，避免特写时水晶和脸相交；最低枝沿径向错开以留出地面。
      const hangingY=a.y-a.r-size,ground=.025;
      const shift=Math.max(0,ground-hangingY)/Math.max(.1,Math.hypot(a.x,a.z));
      m.position.set(a.x*(1.075+shift),Math.max(ground,hangingY),a.z*(1.075+shift));
      m.scale.setScalar(size);m.rotation.y=.34*Math.atan2(a.x,Math.max(.32,a.z));
    }
  }
  /** 换件时只请求对应角色的低模，防止快速切换时旧请求覆盖新选择。 */
  async function updateSlot(i:number,t:Toy|null=draft.slots[i]):Promise<ThreeMesh|null>{
    const gen=++epochs[i];
    if(!t){if(models[i])group.remove(models[i]!);models[i]=null;return null;}
    const vol=await loadVolume(t.kind,true);if(gen!==epochs[i])return null;
    const key=t.kind+t.color;let geo=geometry.get(key);
    if(!geo){geo=new Geometry();geo.setAttribute('position',new Attribute(vol.positions,3));geo.setAttribute('color',new Attribute(sculptColors(vol,t.kind,t.color,true),3));
      geo.setIndex(new Attribute(vol.indices,1));geometry.set(key,geo);}
    const m=new Mesh(geo,material);m.name=LABELS[t.kind];m.userData.slot=i;m.renderOrder=3;
    if(models[i])group.remove(models[i]!);
    models[i]=m;group.add(m);arrange();return m;
  }
  /** 两套装配共用角色存档，原场景排列另行保存。 */
  function persist():void{try{localStorage.setItem(DRAFT_KEY,JSON.stringify({shape:draft.shape,slots:draft.slots}));localStorage.setItem(CONFIG_KEY,JSON.stringify({arrangement:draft.arrangement,visible:draft.visible}));}catch{notify('本次修改仅保存在当前页面');}}
  /** 打开所点枝位，其余原站操作照常保留。 */
  function open(i:number,overview=false):void{
    if(drawer.hidden){previous=document.activeElement as HTMLElement;returnToStudio=settings.toggleButton.getAttribute('aria-expanded')==='true';}
    cancelCruise();slot=i;const toy=draft.slots[i];if(toy){kind=toy.kind;color=toy.color;}
    if(settings.toggleButton.getAttribute('aria-expanded')==='true')settings.toggleButton.click();
    entry.setAttribute('aria-expanded','true');launcher.setAttribute('aria-expanded','true');drawer.hidden=false;document.body.classList.add('assembly-open');
    setBranchSettings(false,false);
    framing??=frameAssembly(app,drawer,overview);
    selector.close();preset.close();paintUi();drawer.focus({preventScroll:true});
  }
  /** 结束当前装配，将焦点送回打开它的工作室或场景。 */
  function closeAssembly():void{
    cancelCruise();framing?.close();framing=undefined;selector.close();preset.close();drawer.hidden=true;entry.setAttribute('aria-expanded','false');launcher.setAttribute('aria-expanded','false');document.body.classList.remove('assembly-open');
    if(returnToStudio){
      if(settings.toggleButton.getAttribute('aria-expanded')!=='true')settings.toggleButton.click();
      entry.focus({preventScroll:true});
    }else (previous?.isConnected&&previous.offsetParent&&previous!==document.body?previous:canvas).focus({preventScroll:true});
  }
  /** 关闭近看时释放独占显存并恢复原站镜头。 */
  function closeCloud():void{version++;inspection?.dispose();inspection=null;inspector.close();root.inert=false;drawer.inert=false;if(sceneLost){recoverScene();return;}app.renderer.setAnimationLoop(app.tick);(drawer.hidden?launcher:q('[data-look]')).focus({preventScroll:true});}
  /** 进入高密度独立观察视图，初始化期间以同一只角色的透明图反馈。 */
  async function look(requested?:ViewMode,fromCover=false):Promise<void>{
    cancelCruise();const id=++version,role=kind,ink=color;inspector.open(role,LABELS[role],COLORS[ink].name,COLORS[ink].hex,requested,fromCover);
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
  };
  q('[data-remove]').onclick=()=>{cancelCruise();draft.slots[slot]=null;void updateSlot(slot);persist();paintUi();notify('已取下挂件');};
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
  let startX=0,startY=0;canvas.addEventListener('pointerdown',e=>{cancelCruise();startX=e.clientX;startY=e.clientY;});
  const ray=new Raycaster(),ndc=new Vector2();
  canvas.addEventListener('pointerup',e=>{if(!group.visible||Math.hypot(e.clientX-startX,e.clientY-startY)>5||!cloud.hidden)return;const r=canvas.getBoundingClientRect();
    ndc.set((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);ray.setFromCamera(ndc,app.cameraRig.camera);const hit=ray.intersectObjects(group.children,false)[0];if(hit)open(hit.object.userData.slot);});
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
