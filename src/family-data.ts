export const FAMILY = ['plain','baby','egg','mouse','pink','dog','bean','swirl','milk','rooster','sigma','cat','fish','lop','sun','angel','hopper'] as const;
export const FESTIVE = ['santa','deer','bunny'] as const;
export const KINDS = [...FAMILY,...FESTIVE] as const;
export type FamilyKind = typeof FAMILY[number];
export type Kind = typeof KINDS[number];
export const LABELS: Record<Kind,string> = {
  plain:'奶蛙',baby:'小奶蛙',egg:'奶蛋',mouse:'奶鼠',pink:'奶粉',dog:'奶狗',bean:'奶豆',swirl:'奶屎',milk:'豆奶',
  rooster:'奶鸡',sigma:'奶格玛',cat:'奶猫',fish:'奶鱼',lop:'大耳奶兜',sun:'奶神',angel:'奶天使',hopper:'奶跳蛙',
  santa:'圣诞小蛙',deer:'麋鹿小蛙',bunny:'雪兔小蛙'
};
export const COLORS = [
  {name:'莓果红',hex:'#C44C45'}, {name:'松针绿',hex:'#528A69'}, {name:'奶油白',hex:'#F5E7CA'},
  {name:'焦糖棕',hex:'#BB8862'}, {name:'蜜桃粉',hex:'#E8A3A8'}, {name:'冰川蓝',hex:'#88B8C8'}, {name:'奶油黄',hex:'#F0C253'}
] as const;
export const DEFAULT_COLORS: Record<Kind,number> = {
  plain:6,baby:6,egg:6,mouse:6,pink:4,dog:6,bean:6,swirl:6,milk:6,rooster:6,sigma:6,cat:6,fish:6,lop:2,sun:6,angel:6,hopper:6,santa:0,deer:3,bunny:2
};
