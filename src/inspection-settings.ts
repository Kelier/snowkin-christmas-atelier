export type ViewMode='mesh'|'cloud';
export interface InspectionSettings {mode:ViewMode;points:number;pixel:number;playing:boolean}
export const MAX_POINTS=800_000;
export const POINT_STEP=10_000;
export const PIXEL_SIZES=[1,2,4,8] as const;
const SETTINGS_KEY='snowkin.inspect.v2';
/** 读取上次近看的表现方式，并将旧值收敛到渲染器实际支持的范围。 */
export function readInspectionSettings():InspectionSettings{
  const defaults:InspectionSettings={mode:'mesh',points:MAX_POINTS,pixel:1,playing:!matchMedia('(prefers-reduced-motion: reduce)').matches};
  try{
    const saved=JSON.parse(localStorage.getItem(SETTINGS_KEY)??'null') as Partial<InspectionSettings>|null;
    if(!saved)return defaults;
    const points=Number(saved.points);
    return {mode:saved.mode==='cloud'?'cloud':'mesh',points:Number.isFinite(points)?Math.max(POINT_STEP,Math.min(MAX_POINTS,Math.round(points/POINT_STEP)*POINT_STEP)):MAX_POINTS,
      playing:typeof saved.playing==='boolean'?saved.playing:defaults.playing,pixel:PIXEL_SIZES.find(value=>value===saved.pixel)??1};
  }catch{return defaults;}
}
/** 存储画质偏好，不影响角色在树上的装配存档。 */
export function saveInspectionSettings(settings:InspectionSettings):void{
  try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));}catch{/* 存储受限时仍可在本次近看中使用。 */}
}
