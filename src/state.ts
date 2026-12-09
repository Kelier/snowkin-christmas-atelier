import {FROST} from './frost-night';
import {TREE_NAMES} from './atelier-trees';
import {KINDS,COLORS,DEFAULT_COLORS,type Kind} from './family-data';
export * from './family-data';
export const SHAPES=TREE_NAMES;
export const CAPACITY = 17;
export interface Toy { kind: Kind; color: number }
export interface Design { shape: number; slots: (Toy|null)[] }
export interface Keepsake {id:string; name:string; date:number; design:Design; image:string}
/** 从实际枝位读取当前样树，每款角色使用自己的默认色。 */
function layout(slots:(Kind|null)[],shape:number):Design {
  return {shape,slots:slots.map(kind=>kind?{kind,color:DEFAULT_COLORS[kind]}:null)};
}
/** 准备展示不同轮廓的默认树，并留出可以自行装配的枝位。 */
export function initialDesign():Design {
  const design=layout(['plain','cat','pink',null,'dog','fish','milk','lop','baby','mouse',null,'rooster','swirl','angel','egg','hopper','bean'],FROST);
  // 两处低饱和印色穿插在奶油黄之间；三处前景拼件保留原味肤色。
  design.slots[9]!.color=1;design.slots[15]!.color=2;return design;
}
/** 将十七个家族成员各装一只，保留使用者选择的树形。 */
export function familyPortrait(shape:number):Design {
  return layout(['plain','dog','sigma','fish','swirl','bean','cat','pink','mouse','lop','hopper','milk','rooster','baby','egg','sun','angel'],shape);
}
/** 读取新旧版本的存档，在旧树底层末尾补上第八个枝位。 */
export function restoreDesign(value:unknown):Design|null {
  if(!value||typeof value!=='object')return null;
  const draft=value as Partial<Design>;
  if(!Number.isInteger(draft.shape)||SHAPES[draft.shape!]===undefined||!Array.isArray(draft.slots)||![16,17].includes(draft.slots.length))return null;
  if(!draft.slots.every(toy=>toy===null||(toy&&KINDS.includes(toy.kind)&&Number.isInteger(toy.color)&&Boolean(COLORS[toy.color]))))return null;
  const slots=draft.slots.map(toy=>toy?{...toy}:null);
  if(slots.length===16)slots.splice(7,0,null);
  return {shape:draft.shape!,slots};
}
