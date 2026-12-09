import {symbol,type AssemblySymbol} from './assembly-symbols';

export interface PickerChoice {name:string;number?:string;image?:string;icon?:AssemblySymbol}

/** 创建枝位或排列列表；焦点留在触发器上，让方向键和读屏共用同一选项。 */
export function createAssemblyPicker(field:HTMLElement,id:'slot'|'preset',label:string,onSelect:(index:number)=>void){
  const labelId='assembly-'+id+'-label',valueId='assembly-'+id+'-value',listId='assembly-'+id+'-options';
  field.innerHTML='<span class="branch-label" id="'+labelId+'">'+label+'</span><button type="button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="'+listId+'" aria-labelledby="'+labelId+' '+valueId+'"><span id="'+valueId+'" class="branch-value"></span>'+symbol('down')+'</button><div role="listbox" class="branch-options" id="'+listId+'" aria-labelledby="'+labelId+'" hidden></div>';
  const trigger=field.querySelector('button')!,value=field.querySelector<HTMLElement>('.branch-value')!,list=field.querySelector<HTMLElement>('[role=listbox]')!;
  trigger.dataset[id]='';let choices:PickerChoice[]=[],selected=0,active=0;
  /** 使键盘指向的选项可见，滚动范围限定在选项列表内。 */
  function highlight(index:number):void{
    active=Math.max(0,Math.min(choices.length-1,index));
    const next=list.children[active] as HTMLElement|undefined;if(!next)return;
    for(const opt of list.children)opt.toggleAttribute('data-active',opt===next);
    trigger.setAttribute('aria-activedescendant',next.id);
    const bounds=list.getBoundingClientRect(),rect=next.getBoundingClientRect();
    if(rect.bottom>bounds.bottom)list.scrollTop+=rect.bottom-bounds.bottom+4;
    if(rect.top<bounds.top)list.scrollTop-=bounds.top-rect.top+4;
  }
  /** 关闭当前列表，并清除临时高亮。 */
  function close():void{list.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');}
  /** 打开时以当前已提交选择作为起点。 */
  function open():void{
    field.dispatchEvent(new CustomEvent('picker-open',{bubbles:true}));list.hidden=false;
    trigger.setAttribute('aria-expanded','true');highlight(selected);
  }
  /** 刷新可见名称、占位和当前选择，以实际枝位记录为准。 */
  function update(items:PickerChoice[],index:number):void{
    choices=items;selected=index;const current=items[index];value.replaceChildren();
    if(current.number){const number=document.createElement('span');number.className='branch-number';number.textContent=current.number;value.append(number);}
    if(current.icon&&id==='preset')value.insertAdjacentHTML('beforeend',symbol(current.icon));
    value.append(document.createTextNode(current.name));list.replaceChildren();
    for(const [i,item] of items.entries()){
      const option=document.createElement('div');option.setAttribute('role','option');option.id=listId+'-'+i;
      option.dataset.index=String(i);option.setAttribute('aria-selected',String(i===index));
      if(item.image){const img=new Image();img.alt='';img.src=item.image;option.append(img);}
      else if(item.icon)option.insertAdjacentHTML('beforeend',symbol(item.icon));
      const caption=document.createElement('span');
      if(item.number){const number=document.createElement('small');number.textContent=item.number;caption.append(number,' ');}
      caption.append(item.name);option.append(caption);list.append(option);
    }
    if(!list.hidden)highlight(selected);
  }
  /** 将临时选择写回场景。 */
  function commit(index:number):void{close();onSelect(index);trigger.focus({preventScroll:true});}
  trigger.onclick=()=>{if(list.hidden)open();else close();};
  trigger.onkeydown=e=>{
    if(e.key==='Tab'){close();return;}
    if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();close();return;}
    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(e.key))return;
    e.preventDefault();if(list.hidden){open();return;}
    if(e.key==='Enter'||e.key===' '){commit(active);return;}
    const columns=id==='slot'?3:1;
    const moves:Record<string,number>={ArrowDown:active+columns,ArrowUp:active-columns,ArrowLeft:active-1,ArrowRight:active+1,Home:0,End:choices.length-1};
    highlight(moves[e.key]);
  };
  list.onpointerdown=e=>e.preventDefault();
  list.onclick=e=>{const option=(e.target as Element).closest<HTMLElement>('[role=option]');if(option)commit(Number(option.dataset.index));};
  trigger.onblur=close;
  document.addEventListener('pointerdown',e=>{if(!list.hidden&&!field.contains(e.target as Node))close();},true);
  return {trigger,close,update,isOpen:()=>!list.hidden};
}
