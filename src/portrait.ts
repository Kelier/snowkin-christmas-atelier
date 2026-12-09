import type {Kind} from './state';

/** 各角色采用与参考相应的展示方位；雕刻、图鉴与近观使用同一个镜头角。 */
export function portraitAngle(kind:Kind):number{
  const angles:Partial<Record<Kind,number>>={plain:1.02,baby:.20,egg:.03,mouse:.18,pink:.84,dog:-.78,bean:.29,swirl:.21,milk:-.53,rooster:-.32,sigma:.23,cat:-.37,fish:.60,lop:.43,sun:.10,angel:-.20,hopper:.66};
  return angles[kind]??-.38;
}
