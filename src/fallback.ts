import {FROST} from './frost-night';
import {HOLLY,PAPER,MOBILE,MUSIC} from './atelier-trees';
import {Group,OrthographicCamera} from 'three';
import {StageLights} from './stage-lights';
import {ORBIT_SHAPE,orbitPoint} from './orbit-tree';
import {response,type Gesture} from './elastic';
import { type Kind,type Design,type Toy } from './state';
import {positions} from './objects';
import {snapshot,type StageApi} from './scene';
import {toyImage} from './assets';
/** 用本地模型图集绘制简化预览，让禁用硬件加速的设备也能拼装。 */
export function createFallback(host:HTMLElement,initial:Design,onPick:(index:number|null)=>void):StageApi{
  const canvas=document.createElement('canvas');host.replaceChildren(canvas);canvas.tabIndex=0;canvas.setAttribute('aria-label','奶蛙树简化预览，左右方向键旋转');
  const ctx=canvas.getContext('2d')!,images=new Map<string,HTMLImageElement>();
  const field=new StageLights(host,false),lightCamera=new OrthographicCamera(),lightRoot=new Group();
  window.addEventListener('pagehide',event=>{if(!event.persisted)field.dispose();});
  let draft=initial,yaw=.04,scale=1,sel:number|null=null,anim=0,last=0,spinning=false;
  let progress=0;
  let closeToy:Toy|null=null,closeKind:Kind='plain',reverseLight=false;
  let bounce:{start:number;slot:number|null;kind:Kind;action:Gesture;strength:number}|null=null;const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let hits:{x:number;y:number;w:number;h:number;index:number}[]=[];
  /** 缓存两个方向的实拍式渲染图，兼容预览也能看到同一只角色的受光变化。 */
  function photo(url:string):HTMLImageElement{
    const known=images.get(url);
    if(known)return known;
    const image=new Image();image.onload=paint;images.set(url,image);image.src=url;return image;
  }
  const footprints=new WeakMap<HTMLImageElement,{image:HTMLCanvasElement;foot:number}>();
  /** 读取图集的不透明足底，压成扁平接触影并缓存。 */
  function footprint(image:HTMLImageElement):{image:HTMLCanvasElement;foot:number}{
    const known=footprints.get(image);if(known)return known;
    const w=image.naturalWidth,h=image.naturalHeight;
    const mask=document.createElement('canvas');mask.width=w;mask.height=h;
    const ink=mask.getContext('2d')!;ink.drawImage(image,0,0);
    const pixels=ink.getImageData(0,0,w,h).data;let end=w*h-1;
    while(end>0&&pixels[end*4+3]<110)end--;
    const row=Math.floor(end/w),band=Math.max(4,Math.round(h*.045));
    const out=document.createElement('canvas');out.width=w;out.height=band+8;
    const ctx=out.getContext('2d')!;ctx.filter='blur(2px)';ctx.drawImage(mask,0,Math.max(0,row-band+1),w,band,0,4,w,band);
    ctx.filter='none';ctx.globalCompositeOperation='source-in';ctx.fillStyle='#1b1117';ctx.fillRect(0,0,out.width,out.height);
    const result={image:out,foot:(row+1)/h};footprints.set(image,result);return result;
  }
  /** 将排序后的枝叶和奶蛙投影到画布。 */
  function paint():void{
    const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
    const dpr=Math.min(window.devicePixelRatio,1.6,Math.sqrt(1800000/(w*h)));
    const width=Math.round(w*dpr),height=Math.round(h*dpr);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;field.resize(w,h);}
    ctx.setTransform(width/w,0,0,height/h,0,0);ctx.clearRect(0,0,w,h);
    const center=w*.5;
    const spread=Math.min(1,progress),t=Math.max(0,progress-1),blend=t*t*(3-2*t);
    const unit=Math.min(h/((w<680?8.8:7.45)+spread*2.8),w/(w<680?6.1:6.55))*scale*(1-.48*blend);
    const ox=center-w*.91*blend,oy=h*.53+(2.64+spread*1.38+blend*2)*unit;
    const aim=(oy-h/2)/unit;
    lightCamera.left=-w/(2*unit);lightCamera.right=-lightCamera.left;lightCamera.top=h/(2*unit);lightCamera.bottom=-lightCamera.top;
    lightCamera.position.set(13*Math.sin(yaw),aim+2.03,13*Math.cos(yaw));lightCamera.lookAt(0,aim,0);
    lightCamera.updateProjectionMatrix();lightRoot.position.set((ox-center)/unit*Math.cos(yaw),0,-(ox-center)/unit*Math.sin(yaw));
    field.sync(lightCamera,lightRoot,spread,draft.shape>=ORBIT_SHAPE&&blend<.997,draft.shape);
    const pts=positions(draft.shape);hits=[];
    const motion=bounce?response(bounce.kind,bounce.action,(performance.now()-bounce.start)/1000,bounce.strength):null;
    const match=sel??draft.slots.findIndex(item=>item?.kind===closeToy?.kind);
    const sourceIndex=match>=0?match:Math.max(0,draft.slots.findIndex(item=>!item));
    /** 从枝位沿连续轨迹提起一只角色，始终只绘制一次。 */
    function specimen():void{
      if(!closeToy||blend<=0)return;
      const image=photo(toyImage(closeToy.kind,closeToy.color,reverseLight));
      if(!image.complete||!image.naturalWidth)return;
      const site=pts[sourceIndex],tier=sourceIndex<8?0:sourceIndex<13?1:sourceIndex<16?2:3;
      const z=site.z*Math.cos(yaw)+site.x*Math.sin(yaw);
      const originX=center+(site.x*Math.cos(yaw)-site.z*Math.sin(yaw))*unit;
      const originY=h*.53+(2.64+spread*1.38-site.y-(.25+tier*.66)*spread+z*.115+.1)*unit;
      const treeFit=1.5*site.size*unit,closeFit=Math.min(h*(w<680?.58:.72),w*.90*220/260)*scale;
      const fit=(treeFit+(closeFit-treeFit)*blend)*(draft.slots[sourceIndex]?1:Math.min(1,blend/.18));
      const foot=originY*(1-blend)+(h*.5+closeFit/2)*blend,centerX=originX*(1-blend)+center*blend;
      const press=bounce?.slot===null?(motion?.press??0):0,hh=fit*(1-.235*press),ww=fit*260/220*(1+.15*press);
      if(blend>.94){
        const stamp=footprint(image),shadowHeight=fit*.026;
        ctx.save();ctx.globalAlpha=.35*(blend-.94)/.06;
        ctx.drawImage(stamp.image,centerX-ww/2,foot-hh+hh*stamp.foot-shadowHeight*.53,ww,shadowHeight);ctx.restore();
      }
      ctx.drawImage(image,centerX-ww/2,foot-hh,ww,hh);
    }
    if(blend>=.999){specimen();return;}
    const ellipse=(x:number,y:number,rx:number,ry:number,color:string):void=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();};
    const orbit=draft.shape===ORBIT_SHAPE;
    const wide=draft.shape===2?1.19:1;
    if(orbit){
      ctx.strokeStyle='#d6b995';ctx.lineWidth=Math.max(1,.018*unit);
      for(const radius of [2.18,2.38]){ctx.beginPath();ctx.ellipse(ox,oy,radius*unit,.16*radius*unit,0,0,Math.PI*2);ctx.stroke();}
    }else if(draft.shape===FROST){
      ctx.fillStyle='#11243a';ctx.fillRect(0,oy-.14*unit,w,h);
      for(let j=0;j<540;j++){
        const x=(j*.61803398875%1)*w,fr=j*.75487766%1,y=oy+fr*unit*.95-.12*unit;
        ctx.strokeStyle=j%4?'#385267':'#62849b';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+2+fr*4,y-2-fr*9);ctx.stroke();
      }
    }else if(draft.shape===MUSIC){
      ctx.fillStyle='#793d45';ctx.beginPath();ctx.ellipse(ox,oy-.14*unit,1.65*unit,.225*unit,0,0,Math.PI);ctx.lineTo(ox-1.65*unit,oy-.48*unit);ctx.ellipse(ox,oy-.48*unit,1.65*unit,.225*unit,0,Math.PI,2*Math.PI);ctx.closePath();ctx.fill();
      for(const h of [.14,.25,.48]){ctx.strokeStyle='#c7a679';ctx.lineWidth=.018*unit;ctx.beginPath();ctx.ellipse(ox,oy-h*unit,1.65*unit,.225*unit,0,0,Math.PI);ctx.stroke();}
      ellipse(ox,oy-.50*unit,1.65*unit,.222*unit,'#5b3d3b');
    }else{
      const radius=draft.shape>=HOLLY?.83:2.40*wide;
      ellipse(ox,oy+.12*unit,radius*unit,.20*radius*unit,'#5b3937');ellipse(ox,oy+.03*unit,radius*unit,.18*radius*unit,'#ae8760');
    }
    /** 依据视线深度分前后两次画灯带，角色可以遮住背后的星光。 */
    function orbitLayer(level:number,front:boolean):void{
      const tones=['#ffe7bb','#b8d7d0','#e8b8c2','#b8cad3','#e0bc90'];
      const steps=94,shift=(.25+level*.66)*spread;
      let prior=orbitPoint(level/4);
      for(let i=1;i<=steps;i++){
        const t=(level+i/steps)/4,next=orbitPoint(t),z=next.z*Math.cos(yaw)+next.x*Math.sin(yaw);
        if((z>=0)===front){
          const zz=prior.z*Math.cos(yaw)+prior.x*Math.sin(yaw);
          const x=ox+(next.x*Math.cos(yaw)-next.z*Math.sin(yaw))*unit,y=oy-(next.y+shift-z*.16)*unit;
          ctx.beginPath();ctx.moveTo(ox+(prior.x*Math.cos(yaw)-prior.z*Math.sin(yaw))*unit,oy-(prior.y+shift-zz*.16)*unit);
          ctx.lineTo(x,y);ctx.lineWidth=Math.max(.85,(.014+.016*Math.abs(Math.sin(t*26)))*unit);ctx.strokeStyle=tones[Math.floor(t*16)%5];ctx.stroke();
          if(i%11===3){const size=(.06-.027*t)*unit;ellipse(x,y+size,size,size,tones[(i+level)%5]);}
          if(i%2===0){const a=i*2.4+level;ellipse(x+Math.sin(a*2.1)*unit*.075,y+Math.cos(a)*unit*.063,unit*.008,unit*.008,'#ead3af');}
        }
        prior=next;
      }
    }
    for(let level=0;level<4;level++){
      const start=[0,8,13,16][level],end=[8,13,16,17][level],r=[1.98,1.53,1.06,.58][level]*wide;
      const shift=(.25+level*.66)*spread,y=pts[start].y+shift,by=oy-y*unit;
      if(draft.shape===FROST){
        for(let j=0;j<1100;j++){
          const t=(j*.618033989%1),a=(j*2.39996+level*.69)-yaw,h=.42+(level+t)*1.13,rad=(1-(h-.30)/4.8)*2.06;
          const rr=rad*(.31+.68*(j*.75487766%1)),x=ox+Math.sin(a)*rr*unit,y=oy-(h+shift-Math.cos(a)*rr*.15)*unit;
          ctx.fillStyle=j%19===0?'#efcb8a':['#27695d','#5a9f88','#7ac1a7','#397e72'][j%4];ctx.fillRect(x,y,j%19===0?1.65:1.02,j%19===0?1.65:1.02);
        }
      }else if(draft.shape===MUSIC){
        ctx.strokeStyle='#b79c72';ctx.lineWidth=.03*unit;ctx.beginPath();ctx.moveTo(ox,by+.10*unit);ctx.lineTo(ox,by-.97*unit);ctx.stroke();
        for(const p of pts.slice(start,end)){
          const z=p.z*Math.cos(yaw)+p.x*Math.sin(yaw),x=ox+(p.x*Math.cos(yaw)-p.z*Math.sin(yaw))*unit,foot=by+.115*z*unit;
          ctx.beginPath();ctx.moveTo(ox,by+.43*unit);ctx.quadraticCurveTo((x+ox)/2,by+.4*unit,x,foot);ctx.stroke();
          ellipse(x,foot,.31*unit,.061*unit,'#b39c71');
        }
      }else if(draft.shape===HOLLY){
        for(let row=2;row>=0;row--)for(let j=0;j<24;j++){
          const a=j*2.39996+level*.62-yaw,z=Math.cos(a),reach=r*(1.06-.15*row)*unit,x=ox+Math.sin(a)*reach,tip=by-row*.25*unit+z*.145*unit;
          ctx.strokeStyle=['#3e6051','#547660','#69826b'][(row+j)%3];ctx.lineWidth=.02*unit;
          ctx.beginPath();ctx.moveTo(ox,tip-.39*unit);ctx.quadraticCurveTo((ox+x)/2,tip+.13*unit,x,tip);ctx.stroke();
          for(let k=2;k<=10;k++){const f=k/11,px=ox+(x-ox)*f,py=tip-.4*unit*(1-f)**2;ctx.beginPath();ctx.moveTo(px-.06*unit,py-.06*unit);ctx.lineTo(px+.05*unit,py+.013*unit);ctx.lineTo(px+.12*unit,py-.07*unit);ctx.stroke();}
        }
      }else if(draft.shape===PAPER){
        const tip=by-(level===3?1.12:1.47)*unit;
        for(let i=0;i<25;i++){
          const a=Math.PI*i/25,b=Math.PI*(i+1)/25;
          ctx.fillStyle=['#dfceb6','#f8edd6','#ccbaa4','#ede0cc'][i%4];ctx.beginPath();ctx.moveTo(ox,tip);
          ctx.lineTo(ox+Math.cos(a)*r*unit,by+Math.sin(a)*r*unit*.12);ctx.lineTo(ox+Math.cos(b)*r*unit,by+Math.sin(b)*r*unit*.12);ctx.fill();
        }
      }else if(draft.shape===MOBILE){
        const n=[8,5,3,4][level];const nodes=Array.from({length:n},(_,i)=>{const a=i*2*Math.PI/n-yaw+.22;return [ox+Math.sin(a)*r*unit,by+Math.cos(a)*r*.16*unit];});
        ctx.strokeStyle='#d8b77f';ctx.lineWidth=Math.max(1,.02*unit);
        nodes.forEach(([x,y],i)=>{ctx.beginPath();ctx.moveTo(ox,by-unit);ctx.lineTo(x,y);ctx.lineTo(ox,by+.40*unit);ctx.moveTo(x,y);ctx.lineTo(nodes[(i+1)%n][0],nodes[(i+1)%n][1]);ctx.stroke();});
      }else if(orbit)orbitLayer(level,false);else{
      const light=ctx.createLinearGradient(ox+(reverseLight?1:-1)*r*unit,by,ox+(reverseLight?-1:1)*r*unit,by-.43*unit);light.addColorStop(0,'#142c23');light.addColorStop(.58,['#284934','#31513b','#3b5942','#426648'][level]);light.addColorStop(1,'#587257');ctx.fillStyle=light;ctx.beginPath();ctx.moveTo(ox,by-unit*1.02);
      ctx.quadraticCurveTo(ox+r*.44*unit,by-.22*unit,ox+r*unit,by);ctx.quadraticCurveTo(ox,by+.43*unit,ox-r*unit,by);ctx.quadraticCurveTo(ox-r*.44*unit,by-.22*unit,ox,by-unit*1.02);ctx.fill();
      for(let i=0;i<9;i++){const a=i/8*Math.PI;ellipse(ox+r*Math.cos(a)*unit,by+Math.sin(a)*unit*.1,.035*unit,.041*unit,i%3?'#dec180':'#c05b49');}
      }
      const seats=pts.slice(start,end).map((p,j)=>({i:j+start,p,z:p.z*Math.cos(yaw)+p.x*Math.sin(yaw)})).sort((a,b)=>a.z-b.z);
      for(const {i,p,z} of seats){
        if((!orbit&&draft.shape!==MOBILE&&draft.shape!==MUSIC&&z<-.10&&seats.length>1)||(blend>0&&sourceIndex===i&&closeToy))continue;
        const x=ox+(p.x*Math.cos(yaw)-p.z*Math.sin(yaw))*unit,bottom=oy-(p.y+shift-z*.115)*unit,toy=draft.slots[i];
        if(!toy){ellipse(x,bottom,.12*unit,.05*unit,'#e9cf92');hits.push({x:x-.15*unit,y:bottom-.1*unit,w:.3*unit,h:.2*unit,index:i});continue;}
        const image=photo(toyImage(toy.kind,toy.color,reverseLight));
        const size=1.5*p.size*unit,squash=bounce?.slot===i?(motion?.press??0):0,hh=size*(1-.235*squash),ww=size*260/220*(1+.15*squash);
        if(sel===i)ellipse(x,bottom,.47*unit,.09*unit,'#f8cc7d');
        if(image.complete&&image.naturalWidth)ctx.drawImage(image,x-ww/2,bottom-hh+.1*unit,ww,hh);
        hits.push({x:x-ww*.29,y:bottom-hh+.1*unit,w:ww*.58,h:hh,index:i});
      }
      if(orbit)orbitLayer(level,true);
    }
    const sy=oy-((orbit?5.49:draft.shape===2?5.04:5.36)+spread*2.89)*unit;ctx.fillStyle='#efc168';ctx.beginPath();
    if(draft.shape===HOLLY){
      ctx.fillStyle='#aa3546';for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(ox,sy);ctx.bezierCurveTo(ox+side*.75*unit,sy-.58*unit,ox+side*.75*unit,sy+.30*unit,ox,sy);ctx.fill();ctx.beginPath();ctx.moveTo(ox,sy);ctx.lineTo(ox+side*.38*unit,sy+.66*unit);ctx.lineTo(ox+side*.48*unit,sy+.57*unit);ctx.fill();}
      specimen();return;
    }
    if(draft.shape===MOBILE){ctx.strokeStyle='#f5d197';ctx.beginPath();ctx.moveTo(ox,sy-.36*unit);ctx.lineTo(ox+.24*unit,sy);ctx.lineTo(ox,sy+.34*unit);ctx.lineTo(ox-.24*unit,sy);ctx.closePath();ctx.stroke();specimen();return;}
    if(draft.shape===PAPER)ctx.fillStyle='#ce5d4c';
    for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,rr=(i%2?.20:.41)*unit;if(!i)ctx.moveTo(ox+Math.cos(a)*rr,sy+Math.sin(a)*rr);else ctx.lineTo(ox+Math.cos(a)*rr,sy+Math.sin(a)*rr);}ctx.closePath();ctx.fill();specimen();
  }
  /** 仅在用户启动自动旋转时循环重绘。 */
  function tick(now:number):void{
    anim=0;if(!spinning&&!bounce)return;
    if(last&&spinning)yaw+=Math.min(now-last,50)*.00018;
    last=now;let moving=false;
    if(bounce){
      moving=response(bounce.kind,bounce.action,(now-bounce.start)/1000,bounce.strength).active;
      if(!moving&&bounce.action!=='hold')bounce=null;
    }
    paint();if(spinning||moving)anim=requestAnimationFrame(tick);
  }
  /** 兼容模式与三维模式使用相同的按压时间和释放曲线。 */
  function wobble(slot?:number,action:Gesture=slot===undefined?'tap':'land',strength=1):void{
    if(reduced.matches)return;const k=slot===undefined?closeKind:draft.slots[slot]?.kind;if(!k)return;
    bounce={slot:slot??null,kind:k,start:performance.now(),action,strength};
    if(!anim)anim=requestAnimationFrame(tick);
  }
  let point:number|null=null,startY=0,travel=0;
  canvas.addEventListener('pointerdown',e=>{point=e.clientX;startY=e.clientY;travel=0;field.charge(e.clientX,e.clientY);canvas.setPointerCapture(e.pointerId);
    if(closeToy&&progress>1.96){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
      if(Math.abs(x-r.width/2)<Math.min(r.width*.28,r.height*.21)&&Math.abs(y-r.height/2)<Math.min(r.height*.29,r.width*.41))wobble(undefined,'hold');
    }});
  canvas.addEventListener('pointermove',e=>{if(point===null)return;const dx=e.clientX-point;travel+=Math.abs(dx);field.stir(dx);if(travel>5||Math.abs(e.clientY-startY)>5)field.cancel();if((travel>5||Math.abs(e.clientY-startY)>5)&&bounce?.action==='hold')bounce=null;yaw-=dx*.009;point=e.clientX;paint();});
  canvas.addEventListener('pointercancel',()=>{point=null;field.cancel();bounce=null;paint();});canvas.addEventListener('pointerup',e=>{point=null;if(travel>5||Math.abs(e.clientY-startY)>5)return;field.burst(e.clientX,e.clientY);if(closeToy&&progress>1.5){if(bounce?.action==='hold'){const strength=response(closeKind,'hold',(performance.now()-bounce.start)/1000).press;wobble(undefined,'release',strength);}return;}const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;const match=[...hits].reverse().find(v=>x>v.x&&x<v.x+v.w&&y>v.y&&y<v.y+v.h);onPick(match?.index??null);if(match)wobble(match.index);});
  /** 约束简化预览的放大倍数。 */
  function zoom(step:number):void{scale=Math.min(1.65,Math.max(.72,scale+step));paint();}
  canvas.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')yaw-=.15;else if(e.key==='ArrowRight')yaw+=.15;else if(e.key==='+')zoom(.12);else if(e.key==='-')zoom(-.12);else return;e.preventDefault();paint();});
  new ResizeObserver(paint).observe(host);paint();
  return {travel(value,toy){if(progress!==value)bounce=null;progress=value;closeToy=value>1?toy:null;closeKind=toy.kind;paint();},wobble,setLight(reverse){reverseLight=reverse;paint();},inspect(toy){progress=toy?2:0;closeToy=toy;if(toy)closeKind=toy.kind;bounce=null;paint();},draw(value){draft=value;paint();},select(i){sel=i;paint();},focus(i){yaw=positions(draft.shape)[i].angle;paint();},rotate(step){yaw+=step;paint();},zoom,home(){yaw=.04;scale=1;paint();},spin(on){spinning=on;last=0;cancelAnimationFrame(anim);if(on)anim=requestAnimationFrame(tick);},async capture(){paint();return snapshot(canvas,field.draw());},backend:'2D 预览'};
}
