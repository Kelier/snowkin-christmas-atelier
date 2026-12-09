import type {BufferAttribute,InterleavedBufferAttribute} from 'three/webgpu';
import samples from './chef-pigments.json';

type Attribute=BufferAttribute|InterleavedBufferAttribute;
interface Patch {x:number;y:number;width:number;height:number;data:Buffer;step:number;channels:number}
/** 展开离线采样的颜料表，近看和树景不再读取参考图片。 */
function patch(source:typeof samples.lip,channels=3,step=1):Patch{
  return {...source,data:Buffer.from(source.bytes,'hex'),step,channels};
}
const EYES=samples.eyes.map(region=>patch(region)),LIPS=patch(samples.lip),SKIN=patch(samples.undertone,5,samples.undertone.step);
/** 在登记到曲面的小块颜料内进行双线性取样。 */
function sample(region:Patch,x:number,y:number,c:number):number{
  const u=Math.max(0,Math.min(region.width-1,(x-region.x)/region.step)),v=Math.max(0,Math.min(region.height-1,(y-region.y)/region.step));
  const i=Math.floor(u),j=Math.floor(v),k=Math.min(region.width-1,i+1),l=Math.min(region.height-1,j+1);
  const channel=(row:number,col:number):number=>region.data[(row*region.width+col)*region.channels+c];
  return (1-v+j)*((1-u+i)*channel(j,i)+(u-i)*channel(j,k))+(v-j)*((1-u+i)*channel(l,i)+(u-i)*channel(l,k));
}
/** 将独立眼釉和唇彩写入真正的五官几何，只在可见肤面低频校准腮红与暖反光。 */
export function refineChefPigment(p:Attribute,n:Attribute,finish:Uint8Array,colors:Uint8Array,metrics:Float32Array):void{
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<p.count;i++){minX=Math.min(minX,p.getX(i));maxX=Math.max(maxX,p.getX(i));minY=Math.min(minY,p.getY(i));maxY=Math.max(maxY,p.getY(i));}
  const scale=480/(maxY-minY),center=(maxX+minX)*.5;
  for(let i=0;i<p.count;i++){
    const x=209.5+(p.getX(i)-center)*scale,y=(maxY-p.getY(i))*scale-.5,mat=finish[i],o=i*4;
    const feature=mat===219?EYES[x<210?0:1]:mat===82&&y>189&&y<221?LIPS:null;
    if(feature){
      // 角膜仅承载自己的虹膜色与眼白，位于面壳后方的顶点不接收其他部位的颜料。
      for(let c=0;c<3;c++)colors[o+c]=Math.round(Math.min(255,sample(feature,x,y,c)*1.02));
    }else if(mat===15&&x>=SKIN.x&&x<325&&y>=SKIN.y&&n.getZ(i)>.06){
      const depth=sample(SKIN,x,y,4)/255-.5,diff=Math.abs(depth-p.getZ(i));
      const confidence=sample(SKIN,x,y,3)/255*Math.max(0,1-diff/.055)*Math.min(1,n.getZ(i)*3)*.88;
      for(let c=0;c<3;c++){
        const ratio=.72+.60*sample(SKIN,x,y,c)/255;
        colors[o+c]=Math.round(Math.min(255,colors[o+c]*(1+(ratio-1)*confidence)));
      }
    }
    for(let c=0;c<3;c++)metrics[i*7+3+c]=colors[o+c]/255;
  }
}
