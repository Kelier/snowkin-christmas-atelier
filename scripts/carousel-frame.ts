import {loadVolume} from '../src/volume';
import {createGpuPainter} from '../src/splat-gpu';
import {meshVertices} from '../src/mesh-vertices';
import {animateAction} from '../src/character-action';
import type {Kind} from '../src/family-data';

declare global {
  interface Window { renderCarouselFrame:(kind:Kind,color:number)=>Promise<string> }
}

const DEVICE=await (await navigator.gpu.requestAdapter())?.requestDevice();
if(!DEVICE)throw Error('角色封面烘焙需要 WebGPU');
const SIZE=512;
const SURFACE=document.createElement('canvas');
SURFACE.width=SURFACE.height=SIZE;

/** 以近看的中立姿态及实际色料生成透明封面，包围盒裁切留出抗锯齿边缘。 */
window.renderCarouselFrame=async function renderCarouselFrame(kind,color){
  const volume=await loadVolume(kind);
  const painter=await createGpuPainter(SURFACE,DEVICE,volume,meshVertices(volume,kind,color),kind);
  try{
    const pose={bones:new Float32Array(48),lift:0,scale:1};
    animateAction(kind,0,pose);
    painter.draw({mode:'mesh',points:0,width:SIZE,height:SIZE,scaleX:1.59,scaleY:1.59,radius:1,
      yaw:0,pitch:0,squash:pose.scale,lift:pose.lift,bones:pose.bones});
    const bitmap=document.createElement('canvas');bitmap.width=bitmap.height=SIZE;
    const context=bitmap.getContext('2d')!;
    context.drawImage(SURFACE,0,0);
    const pixels=context.getImageData(0,0,SIZE,SIZE).data;
    let left=SIZE,right=-1,top=SIZE,bottom=-1;
    for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
      if(pixels[(y*SIZE+x)*4+3]<4)continue;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(right<=left||bottom<=top)throw Error('封面为空 '+kind);
    const crop=document.createElement('canvas');crop.width=right-left+5;crop.height=bottom-top+5;
    crop.getContext('2d')!.drawImage(bitmap,2-left,2-top);
    return crop.toDataURL('image/webp',.93);
  }finally{painter.dispose();}
};
