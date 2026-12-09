import {FROST} from './frost-night';
import {HOLLY,MOBILE,MUSIC,PAPER,TREE_BACKDROPS} from './atelier-trees';
import {createJourney,type Journey} from './journey';
import {icon} from './icons';
import {KINDS,FAMILY,FESTIVE,LABELS,COLORS,DEFAULT_COLORS,SHAPES,CAPACITY,initialDesign,restoreDesign,familyPortrait,type Design,type Keepsake,type Kind} from './state';
import {toyImage} from './assets';
import {createStage,type StageApi} from './scene';
import {createFallback} from './fallback';

const DRAFT_KEY='snowkin.orbit.draft.v1',SHELF_KEY='snowkin.orbit.collection.v1';
/** 根据固定的界面标识取得对应控件。 */
function el<T extends HTMLElement=HTMLElement>(id:string):T {return document.getElementById(id) as T;}
/** 独立处理本机存储被禁用或旧数据失效的情况。 */
function read(key:string):unknown{try{return JSON.parse(localStorage.getItem(key)??'null');}catch{return null;}}
/** 筛选有效的本机收藏并校验缩略图地址。 */
function getShelf():Keepsake[]{
  const data=read(SHELF_KEY);if(!Array.isArray(data))return [];
  return data.flatMap(v=>{
    if(!v||typeof v.id!=='string'||typeof v.name!=='string'||typeof v.date!=='number'||typeof v.image!=='string'||!/^data:image\/(webp|png);base64,/.test(v.image))return [];
    const restored=restoreDesign(v.design);return restored?[{...v,design:restored}]:[];
  });
}
let design:Design=restoreDesign(read(DRAFT_KEY))??initialDesign();
const TEMPLATE_LINKS:Record<string,number>={frost:FROST,music:MUSIC,holly:HOLLY,paper:PAPER,mobile:MOBILE,orbit:3};
const entryUrl=new URL(location.href),entryShape=TEMPLATE_LINKS[entryUrl.searchParams.get('template')??''];
if(typeof entryShape==='number'){
  design={...design,shape:entryShape};
  if(location.protocol!=='file:'){entryUrl.searchParams.delete('template');history.replaceState(history.state,'',entryUrl);}
}
let kind:Kind='plain',color=DEFAULT_COLORS.plain,selected:number|null=null,stage:StageApi|null=null,spinning=false,inspecting=false,showShelf=false,saving=false;
let pageIndex=0,travelPosition=0,currentStation=-1;
let journey:Journey;
const PAGES:Kind[][]=[FAMILY.slice(0,4),FAMILY.slice(4,8),FAMILY.slice(8,12),FAMILY.slice(12,16),[FAMILY[16],...FESTIVE]];
let toastTimer=0;const past:Design[]=[],future:Design[]=[];
const dialog=el<HTMLDialogElement>('dialog');
/** 发布短暂的操作反馈，同时供屏幕阅读器播报。 */
function toast(text:string):void {clearTimeout(toastTimer);el('toast').textContent=text;el('toast').classList.add('show');toastTimer=window.setTimeout(()=>el('toast').classList.remove('show'),2200);}
/** 克隆草稿与撤销历史以避免引用共享。 */
function copy(draft:Design):Design{return {shape:draft.shape,slots:draft.slots.map(toy=>toy?{...toy}:null)};}
/** 将草稿即时写入当前浏览器的本地存储。 */
function storeDraft():void{try{localStorage.setItem(DRAFT_KEY,JSON.stringify(design));}catch{toast('浏览器存储空间不足，本次修改暂留在页面中');}}
/** 更新画面、枝位选中态和剩余容量。 */
function refresh():void {
  el('visual').dataset.frost=String(design.shape===FROST);el('visual').style.backgroundColor=TREE_BACKDROPS[design.shape];el('allTemplates').textContent=SHAPES[design.shape]+' · 更换';
  el('treeName').textContent=SHAPES[design.shape];el('toyCount').textContent=String(design.slots.filter(Boolean).length);
  const toy=selected!==null?design.slots[selected]:null;
  el('picked').hidden=selected===null||inspecting;el('pickedText').textContent=toy?LABELS[toy.kind]:'空枝位';el('remove').hidden=!toy;
  el('place').querySelector('span')!.textContent=toy?'替换这只小蛙':selected!==null?'放到这个枝位':'放上奶蛙';
  el<HTMLButtonElement>('place').disabled=selected===null&&design.slots.every(Boolean);
  if(el<HTMLButtonElement>('place').disabled)el('place').querySelector('span')!.textContent='已满枝 · 点击小蛙可换装';
  el<HTMLButtonElement>('undo').disabled=!past.length;el<HTMLButtonElement>('redo').disabled=!future.length;
  el<HTMLButtonElement>('clear').disabled=!design.slots.some(Boolean);
  document.querySelectorAll<HTMLButtonElement>('[data-shape]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.shape)===design.shape)));
  stage?.draw(design);stage?.select(selected);picker();
}
/** 更新色卡、款式图和对应的无障碍选中状态。 */
function picker():void{
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-kind]')){
    const item=button.dataset.kind as Kind;button.setAttribute('aria-pressed',String(item===kind));
    const image=button.querySelector('img')!;image.src=toyImage(item,item===kind?color:DEFAULT_COLORS[item]);
  }
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-color]')){
    const active=Number(button.dataset.color)===color;button.setAttribute('aria-pressed',String(active));button.innerHTML=active?icon('check',16):'';
  }
  el('colorName').textContent=COLORS[color].name;el('colorLabel').textContent=FESTIVE.some(k=>k===kind)?'服饰配色':'角色配色';
  el('selectedRole').textContent=LABELS[kind];el('treeName').textContent=inspecting?LABELS[kind]:SHAPES[design.shape];
  if(travelPosition>1)stage?.travel(travelPosition,{kind,color});
}
/** 记录一步可撤销的编辑，然后写入草稿。 */
function commit(next:Design):void{past.push(copy(design));if(past.length>60)past.shift();future.length=0;design=next;storeDraft();refresh();}
/** 同步枝位与右侧编辑面板。 */
function pick(index:number|null):void{
  if(index!==null)journey.go(1);selected=index;if(index!==null){const toy=design.slots[index];if(toy){kind=toy.kind;color=toy.color;openPageFor(kind);}}
  refresh();
}
/** 每张卡片使用对应的实际模型渲染，保持小图与近景一致。 */
function roleButton(item:Kind,attr='data-kind'):string{
  const number=String(KINDS.indexOf(item)+1).padStart(2,'0');
  return '<button class="kind" '+attr+'="'+item+'" aria-pressed="'+(item===kind)+'"><samp class="spec-no">'+number+'</samp><img src="'+toyImage(item,item===kind?color:DEFAULT_COLORS[item])+'" alt=""><span>'+LABELS[item]+'</span></button>';
}
/** 用固定高度的缩略图托盘浏览全部家族和冬日特别款。 */
function tray():void{
  el('kinds').innerHTML=PAGES[pageIndex].map(item=>roleButton(item)).join('');
  el('pageLabel').textContent=String(pageIndex+1).padStart(2,'0')+' / 05';
  el<HTMLButtonElement>('prevKinds').disabled=pageIndex===0;el<HTMLButtonElement>('nextKinds').disabled=pageIndex===PAGES.length-1;
}
/** 始终让当前编辑的角色出现在托盘中。 */
function openPageFor(id:Kind):void{pageIndex=PAGES.findIndex(page=>page.includes(id));tray();}
/** 在单只模式下可以立即比较轮廓、材质和回弹。 */
function choose(id:Kind):void{
  kind=id;color=DEFAULT_COLORS[id];openPageFor(id);picker();
  mode(true);
}
/** 在同一张图鉴中展示全部成员，特别款沿用早期存档的款式。 */
function book():void{
  const fromParts=el<HTMLDialogElement>('partsDrawer').open;
  modal('奶蛙家族图鉴','<div class="book-title"><strong>家族成员</strong><span>17 款</span></div><div class="book-grid">'+FAMILY.map(k=>roleButton(k,'data-book-kind')).join('')+'</div><div class="book-title"><strong>圣诞特别款</strong><span>3 款</span></div><div class="book-grid">'+FESTIVE.map(k=>roleButton(k,'data-book-kind')).join('')+'</div>');
  dialog.classList.add('catalog-dialog');
  el('modalBody').querySelectorAll<HTMLButtonElement>('[data-book-kind]').forEach(btn=>btn.onclick=()=>{dialog.close();choose(btn.dataset.bookKind as Kind);if(fromParts)el<HTMLDialogElement>('partsDrawer').showModal();});
}
/** 在线和离线版使用同一张实景模板缩略图。 */
function templateImage(shape:number):string{
  const path='./templates/'+shape+'.webp';
  return (globalThis as typeof globalThis & {embeddedTemplates?:Record<string,string>}).embeddedTemplates?.[path]??path;
}
/** 建立可点击的款式、配色和结构控件。 */
function setupParts():void{
  tray();el('familyBook').onclick=book;
  el('prevKinds').onclick=()=>{if(pageIndex>0){pageIndex--;tray();}};el('nextKinds').onclick=()=>{if(pageIndex<PAGES.length-1){pageIndex++;tray();}};
  el('colors').innerHTML=COLORS.map((item,i)=>'<button class="swatch" data-color="'+i+'" aria-label="'+item.name+'" title="'+item.name+'" style="--swatch:'+item.hex+'"></button>').join('');
  const cards=[FROST,MUSIC,HOLLY,PAPER,MOBILE,3],materials=['晶点针叶 · 星光雪原','烤漆木座 · 上弦钥匙','冷杉 · 酒红织带','象牙纸 · 朱砂折星','拉丝黄铜 · 悬挂棱饰','珠光灯带 · 环绕星尘'];
  el('templates').innerHTML=cards.map((id,i)=>'<button class="template-card" data-shape="'+id+'" aria-pressed="false"><img src="'+templateImage(id)+'" alt=""><span><b>'+SHAPES[id]+'</b><small>'+materials[i]+'</small></span><i aria-hidden="true">'+icon('check')+'</i></button>').join('');
  /** 指针和键盘均可浏览大样；点击行才更换树的结构。 */
  function preview(shape:number):void{
    const id=cards.includes(shape)?shape:HOLLY,image=el<HTMLImageElement>('templatePreview');
    image.src=templateImage(id);image.style.backgroundColor=TREE_BACKDROPS[id];
    el('templates').querySelectorAll<HTMLElement>('[data-shape]').forEach(row=>row.classList.toggle('previewed',Number(row.dataset.shape)===id));
  }
  for(const event of ['pointerover','focusin'])el('templates').addEventListener(event,e=>{
    const row=(e.target as Element).closest<HTMLElement>('[data-shape]');if(row)preview(Number(row.dataset.shape));
  });
  for(const id of ['templateEntry','allTemplates'])el(id).addEventListener('click',()=>preview(design.shape));
  preview(design.shape);
  el('classicTemplates').innerHTML=[0,1,2].map(i=>'<button class="shape" data-shape="'+i+'">'+SHAPES[i]+'</button>').join('');
  el('kinds').addEventListener('click',e=>{const btn=(e.target as Element).closest<HTMLButtonElement>('[data-kind]');if(!btn)return;choose(btn.dataset.kind as Kind);});
  el('colors').addEventListener('click',e=>{const btn=(e.target as Element).closest<HTMLButtonElement>('[data-color]');if(!btn)return;color=Number(btn.dataset.color);picker();});
  el('templatesDialog').addEventListener('click',event=>{
    const button=(event.target as Element).closest<HTMLButtonElement>('[data-shape]');if(!button)return;
    const shape=Number(button.dataset.shape);el<HTMLDialogElement>('templatesDialog').close();
    selected=null;journey.go(0,true);if(shape!==design.shape)commit({...copy(design),shape});else refresh();stage?.home();
  });
}
/** 用统一的对话框呈现保存表单、指南或确认操作。 */
function modal(title:string,html:string):void{el<HTMLDialogElement>('toolDialog').close();el<HTMLDialogElement>('partsDrawer').close();dialog.classList.remove('catalog-dialog');dialog.setAttribute('aria-label',title);el('modalBody').innerHTML=html;if(!dialog.open)dialog.showModal();}
/** 替换和新增使用相同的颜色、类型数据。 */
function place():void{
  journey.go(1,true);
  const i=selected??design.slots.findIndex(toy=>!toy);if(i<0)return;
  const next=copy(design),replaced=Boolean(next.slots[i]);next.slots[i]={kind,color};selected=null;commit(next);stage?.focus(i);stage?.wobble(i);
  toast(replaced?'已换好新装':'已放上'+LABELS[kind]);
}
/** 枝位列表支持逐位拼装，也支持键盘选择背面的奶蛙。 */
function seats():void{
  modal('选择枝位','<p class="dialog-note">点选要编辑的位置，树会转到相应一面。</p><div class="seat-list">'+design.slots.map((toy,i)=>'<button data-slot="'+i+'"><b>'+String(i+1).padStart(2,'0')+'</b><span>'+(toy?LABELS[toy.kind]:'空枝位')+'</span></button>').join('')+'</div>');
  el('modalBody').querySelectorAll<HTMLButtonElement>('[data-slot]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.slot);dialog.close();pick(i);stage?.focus(i);});
}
/** 切换工作台和本机收藏。 */
function tab(shelf:boolean):void{
  showShelf=shelf;el('studioTab').hidden=!shelf;el('shelfTab').hidden=shelf;el('shelf').hidden=!shelf;el('studio').hidden=shelf;el('save').hidden=shelf;el('studioTab').classList.toggle('active',!shelf);el('shelfTab').classList.toggle('active',shelf);
  for(const [id,current] of [['studioTab',!shelf],['shelfTab',shelf]] as const){if(current)el(id).setAttribute('aria-current','page');else el(id).removeAttribute('aria-current');}
  stage?.spin(spinning&&!shelf);if(shelf)gallery();
}
/** 构造相册卡片，用户命名只通过纯文本写入。 */
function gallery():void{
  const list=getShelf();const root=el('gallery');root.replaceChildren();
  if(!list.length){root.innerHTML='<div class="empty">'+icon('tree',36)+'<p>在工作台保存一棵树，它就会出现在这里。</p><button id="start" class="outline">去拼一棵树</button></div>';el('start').onclick=()=>tab(false);return;}
  for(const item of list){
    const card=document.createElement('article');card.className='saved-card';card.innerHTML='<img alt="圣诞树作品预览"><div class="saved-copy"><strong class="work-name"></strong><p></p><div class="saved-actions"><button class="outline">继续拼装</button><button class="danger" aria-label="删除作品">'+icon('bin',16)+'</button></div></div>';
    card.querySelector('img')!.src=item.image;card.querySelector('.work-name')!.textContent=item.name;card.querySelector('p')!.textContent=SHAPES[item.design.shape]+' · '+item.design.slots.filter(Boolean).length+' 只奶蛙';
    card.querySelector<HTMLButtonElement>('.outline')!.onclick=()=>{selected=null;journey.go(0,true);commit(copy(item.design));tab(false);stage?.home();toast('已打开作品');};
    card.querySelector<HTMLButtonElement>('.danger')!.onclick=()=>{modal('删除这件作品？','<p class="dialog-note">从这台设备的作品架中删除，当前工作台仍可继续编辑。</p><div class="dialog-buttons"><button id="keep" class="outline">保留</button><button id="deleteWork" class="danger">删除作品</button></div>');el('keep').onclick=()=>dialog.close();el('deleteWork').onclick=()=>{try{localStorage.setItem(SHELF_KEY,JSON.stringify(getShelf().filter(v=>v.id!==item.id)));dialog.close();gallery();}catch{toast('未能写入本机存储');}};};root.append(card);
  }
}
/** 在点击保存时冻结当前拼装状态，并生成对应视角的缩略图。 */
async function save():Promise<void>{
  if(!stage||saving)return;journey.go(0,true);saving=true;const snapshotDesign=copy(design);
  try{
    const image=await stage.capture();
    modal('保存作品','<img id="saveImage" class="dialog-image" alt="本次保存的圣诞树预览"><form id="saveForm"><label class="fieldlabel">作品名称<input id="name" required maxlength="40" autocomplete="off"></label><button class="place" type="submit">'+icon('save',17)+'保存到我的作品</button></form>');
    el<HTMLImageElement>('saveImage').src=image;const name=el<HTMLInputElement>('name');name.value='我的'+SHAPES[design.shape];name.select();
    el('saveForm').onsubmit=e=>{e.preventDefault();const title=name.value.trim();if(!title){name.setCustomValidity('给这棵树取个名字吧');name.reportValidity();name.oninput=()=>name.setCustomValidity('');return;}
      try{const item:Keepsake={id:crypto.randomUUID(),name:title,date:Date.now(),design:snapshotDesign,image};localStorage.setItem(SHELF_KEY,JSON.stringify([item,...getShelf()]));dialog.close();toast('作品已保存到「我的作品」');}catch{toast('未能保存，可以先释放浏览器存储空间');}};
  }catch{toast('预览图生成失败，请重新保存');}finally{saving=false;}
}
/** 将轨道位置同步到三维场景、键盘可用的工位导航。 */
function travel(position:number,index:number):void{
  travelPosition=position;
  if(currentStation!==index){
    currentStation=index;inspecting=index===2;el('studio').dataset.station=String(index);
    el('squeeze').hidden=!inspecting;el('picked').hidden=selected===null||inspecting;
    el('treeName').textContent=inspecting?LABELS[kind]:SHAPES[design.shape];
    for(const [i,id] of ['treeMode','layerMode','singleMode'].entries())el(id).setAttribute('aria-pressed',String(i===index));
  }
  stage?.travel(position,{kind,color});
}
/** 从角色索引进入近观，或返回完整装配图。 */
function mode(single:boolean):void{journey.go(single?2:0);}
/** 设置历史、相机、作品和全屏预览的所有操作。 */
function actions():void {
  const tools=el<HTMLDialogElement>('toolDialog');
  const menu=el<HTMLDialogElement>('menuDialog'),parts=el<HTMLDialogElement>('partsDrawer');
  const active=():boolean=>!showShelf&&!document.querySelector('dialog[open]');
  /** 保留当前镜头，在抽屉里比较款式、颜色和树形。 */
  function editParts():void{if(showShelf)tab(false);if(travelPosition<.5)journey.go(1);parts.showModal();}
  const templates=el<HTMLDialogElement>('templatesDialog');
  el('templateEntry').onclick=()=>templates.showModal();el('allTemplates').onclick=()=>{parts.close();templates.showModal();};
  el('menuTrigger').onclick=()=>menu.showModal();
  el('editEntry').onclick=editParts;el('menuParts').onclick=editParts;
  document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(button=>{
    button.onclick=()=>el<HTMLDialogElement>(button.dataset.close!).close();
  });
  menu.addEventListener('click',event=>{if((event.target as Element).closest('button'))menu.close();},true);
  for(const panel of [menu,tools,parts,templates]){
    panel.addEventListener('click',event=>{
      if(event.target!==panel)return;
      const box=panel.getBoundingClientRect();
      if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)panel.close();
    });
  }
  journey=createJourney(el('visual'),active,travel);
  
  el('layerMode').onclick=()=>{if(showShelf)tab(false);journey.go(1);};
  el('more').onclick=()=>tools.showModal();el('closeTools').onclick=()=>tools.close();
  tools.addEventListener('click',event=>{if((event.target as Element).closest('.tool-list button'))tools.close();},true);
  el('lamp').onclick=()=>{
    const button=el<HTMLButtonElement>('lamp'),reversed=button.getAttribute('aria-pressed')!=='true';
    button.setAttribute('aria-pressed',String(reversed));stage?.setLight?.(reversed);
  };
  el('squeeze').onclick=()=>stage?.wobble();
  el('portrait').onclick=()=>{mode(false);selected=null;commit(familyPortrait(design.shape));stage?.home();toast('17 位家族成员已全部上树');};
  el('treeMode').onclick=()=>{if(showShelf)tab(false);journey.go(0);};el('singleMode').onclick=()=>{if(showShelf)tab(false);mode(true);};
  el('place').onclick=()=>{parts.close();place();};el('seats').onclick=seats;el('deselect').onclick=()=>pick(null);el('remove').onclick=()=>{if(selected===null)return;const next=copy(design);next.slots[selected]=null;selected=null;commit(next);toast('已取下奶蛙');};
  el('undo').onclick=()=>{if(!past.length)return;future.push(copy(design));design=past.pop()!;selected=null;storeDraft();refresh();};el('redo').onclick=()=>{if(!future.length)return;past.push(copy(design));design=future.pop()!;selected=null;storeDraft();refresh();};
  el('clear').onclick=()=>{modal('从空树开始？','<p class="dialog-note">取下树上的所有奶蛙，保留当前树形。可以用「撤销」找回。</p><div class="dialog-buttons"><button id="keepTree" class="outline">保留当前树</button><button class="danger" id="emptyTree">取下全部</button></div>');el('keepTree').onclick=()=>dialog.close();el('emptyTree').onclick=()=>{selected=null;commit({shape:design.shape,slots:Array.from({length:CAPACITY},()=>null)});dialog.close();toast('枝位已清空');};};
  el('shuffle').onclick=()=>{const indexes=Array.from({length:CAPACITY},(_,i)=>i);for(let i=indexes.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[indexes[i],indexes[j]]=[indexes[j],indexes[i]];}
    const blanks=new Set(indexes.slice(0,3));mode(false);selected=null;commit({shape:Math.floor(Math.random()*SHAPES.length),slots:indexes.map((_,i)=>{if(blanks.has(i))return null;const k=KINDS[Math.floor(Math.random()*KINDS.length)];return {kind:k,color:Math.random()>.46?DEFAULT_COLORS[k]:Math.floor(Math.random()*COLORS.length)};})});stage?.home();toast('已拼好一组冬日搭配');};
  el('spin').onclick=()=>{spinning=!spinning;stage?.spin(spinning);el('spin').setAttribute('aria-pressed',String(spinning));el('spin').textContent=spinning?'暂停旋转':'自动旋转';el('spin').title=spinning?'暂停旋转':'自动旋转';el('spin').setAttribute('aria-label',el('spin').title);};
  el('zoomIn').onclick=()=>stage?.zoom(.12);el('zoomOut').onclick=()=>stage?.zoom(-.12);el('home').onclick=()=>stage?.home();
  document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return;if(e.key==='Escape')pick(null);
    if(!showShelf&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();el(e.shiftKey?'redo':'undo').click();}});
  el('studioTab').onclick=()=>tab(false);el('shelfTab').onclick=()=>tab(true);el('back').onclick=()=>tab(false);el('save').onclick=save;el('close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
  el('guide').onclick=()=>{modal('操作指南','<ol class="guide-steps"><li>滚动鼠标或上下滑动，依次经过总览、分层和近观。左右拖动可以环视并拨动星尘。轻点画面会绽开星花；按住聚光，松手能放出更大一朵。</li><li>在分层图点选枝位，打开「装配」选款、换色，再放上奶蛙。也可以从菜单指定背面的枝位。</li><li>点零件缩略图可单独近观。按住身体再松手看回弹。</li><li>在菜单中保存作品。下次可从「我的作品」继续拼装。</li></ol><button class="place" id="gotIt">回到现场</button>');el('gotIt').onclick=()=>{dialog.close();tab(false);};};
}
/** 加载默认草稿，按真实渲染能力显示引擎状态。 */
async function start():Promise<void>{
  const poster=document.querySelector<HTMLImageElement>('.placeholder');
  if(poster&&design.shape===FROST&&innerWidth<650&&poster.dataset.mobile)poster.src=poster.dataset.mobile;
  if(poster&&design.shape!==FROST){if(design.shape>=3)poster.src=templateImage(design.shape);else poster.remove();}

  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node=>node.innerHTML=icon(node.dataset.icon!));setupParts();actions();refresh();el<HTMLButtonElement>('save').disabled=true;
  try{stage=await createStage(el('scene'),design,pick);}catch(error){console.warn('切换至图集预览',error);stage=createFallback(el('scene'),design,pick);}
  stage.draw(design);stage.select(selected);journey.sync();stage.spin(spinning&&!showShelf);el('backend').textContent=stage.backend;el<HTMLButtonElement>('save').disabled=false;
  // 预热图鉴中的默认角度，第一次展开时也能快速看到所有成员。
  void Promise.allSettled(KINDS.map(id=>{const image=new Image();image.src=toyImage(id,DEFAULT_COLORS[id]);return image.decode();}));
}
void start();
