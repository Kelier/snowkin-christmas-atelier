import type {Kind} from './state';
/** 留出离地部位向侧面投下的半影，两个灯位共用取景比例。 */
export const SHADOW_FRAME=1.92;
/** 本地图集与在线资源使用同一键名，确保下载版无需额外请求。 */
function atlasFile(name:string):string{
  const path='./toys/'+name+'.webp';
  return (globalThis as typeof globalThis & {embeddedToys?:Record<string,string>}).embeddedToys?.[path]??path+'?v=frost1';
}
/** 读取对应灯位和配色的真实模型渲染图。 */
export function toyImage(kind:Kind,color:number,reverse=false):string{
  return atlasFile(kind+'-'+color+(reverse?'-left':''));
}
/** 投影只取决于造型和灯位，同款的不同配色共享一张透明阴影。 */
export function toyShadow(kind:Kind,reverse=false):string{
  return atlasFile(kind+'-shadow'+(reverse?'-left':''));
}
