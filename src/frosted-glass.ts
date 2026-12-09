const SVG_NS='http://www.w3.org/2000/svg';
const MAP_LIMIT=448;

/** 按圆角距边缘的距离绘制玻璃法线贴图，中部为中性色，只弯折边缘的背景。 */
function makeBezelMap(width:number,height:number,radius:number,bevel:number):string{
  const scale=Math.min(1,MAP_LIMIT/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.ceil(width*scale));canvas.height=Math.max(1,Math.ceil(height*scale));
  const ctx=canvas.getContext('2d')!;
  const pixels=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++){
    const py=(y+.5)*height/canvas.height-height/2;
    for(let x=0;x<canvas.width;x++){
      const px=(x+.5)*width/canvas.width-width/2,index=(y*canvas.width+x)*4;
      const qx=Math.abs(px)-width/2+radius,qy=Math.abs(py)-height/2+radius;
      const ax=Math.max(0,qx),ay=Math.max(0,qy),length=Math.hypot(ax,ay);
      const inside=radius-length-Math.min(Math.max(qx,qy),0);
      // 圆弧接近外沿时法线最陡，过了倒角则回到平坦面。
      const t=Math.max(0,Math.min(1,inside/bevel)),strength=(1-t)*(1-t);
      const nx=length?ax/length:Number(qx>qy),ny=length?ay/length:Number(qy>=qx);
      pixels.data[index]=Math.round(127.5-127.5*Math.sign(px)*nx*strength);
      pixels.data[index+1]=Math.round(127.5-127.5*Math.sign(py)*ny*strength);
      pixels.data[index+2]=128;pixels.data[index+3]=255;
    }
  }
  ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/png');
}

/** 让系统合成器采样 WebGPU 树景；玻璃位移图仅在面板尺寸改变时生成。 */
export function attachFrostedGlass(elements:HTMLElement[]):void{
  if(!CSS.supports('backdrop-filter','blur(1px)'))return;
  const svg=document.createElementNS(SVG_NS,'svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','glass-definitions');
  const defs=document.createElementNS(SVG_NS,'defs');svg.append(defs);document.body.append(svg);
  for(const [index,host] of elements.entries()){
    const glass=document.createElement('span');glass.className='frost-layer';glass.setAttribute('aria-hidden','true');host.prepend(glass);
    const filter=document.createElementNS(SVG_NS,'filter'),image=document.createElementNS(SVG_NS,'feImage'),bend=document.createElementNS(SVG_NS,'feDisplacementMap');
    filter.id='frost-bezel-'+index;filter.setAttribute('color-interpolation-filters','sRGB');
    filter.setAttribute('x','0%');filter.setAttribute('y','0%');filter.setAttribute('width','100%');filter.setAttribute('height','100%');
    image.setAttribute('preserveAspectRatio','none');image.setAttribute('width','100%');image.setAttribute('height','100%');image.setAttribute('result','bezel');
    bend.setAttribute('in','SourceGraphic');bend.setAttribute('in2','bezel');bend.setAttribute('xChannelSelector','R');bend.setAttribute('yChannelSelector','G');
    filter.append(image,bend);defs.append(filter);
    let previous='';
    const observer=new ResizeObserver(()=>{
      const width=glass.clientWidth,height=glass.clientHeight;if(!width||!height)return;
      const radius=Math.min(parseFloat(getComputedStyle(host).borderTopLeftRadius)||0,width/2,height/2);
      const key=[width,height,radius].join('/');if(key===previous)return;previous=key;
      const bevel=Math.min(10,height*.16);bend.setAttribute('scale',String(bevel*1.8));
      image.setAttribute('href',makeBezelMap(width,height,radius,bevel));
      glass.style.setProperty('--bezel-filter','url(#'+filter.id+')');
    });
    observer.observe(glass);
  }
}
