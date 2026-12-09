import type {Kind} from './family-data';

type Gesture='serve'|'swim'|'flutter'|'listen'|'wag'|'hop'|'greet'|'breathe';
interface Action {gesture:Gesture;label:string;seconds:number}
const ACTIONS:Record<Kind,Action>={
  milk:{gesture:'serve',label:'端碗小跑',seconds:2.8},fish:{gesture:'swim',label:'摆尾游动',seconds:2.7},
  angel:{gesture:'flutter',label:'振翅',seconds:3.4},rooster:{gesture:'flutter',label:'展翅',seconds:2.9},
  lop:{gesture:'listen',label:'垂耳轻摆',seconds:3.6},bunny:{gesture:'listen',label:'竖耳',seconds:3.0},
  mouse:{gesture:'greet',label:'挥手',seconds:3.3},baby:{gesture:'greet',label:'招手踏步',seconds:2.5},
  dog:{gesture:'wag',label:'摇尾',seconds:2.4},cat:{gesture:'breathe',label:'探头',seconds:3.7},
  sigma:{gesture:'breathe',label:'沉思',seconds:4.2},plain:{gesture:'breathe',label:'抱肚呼吸',seconds:3.8},
  pink:{gesture:'breathe',label:'抬头张望',seconds:3.5},sun:{gesture:'flutter',label:'舒展漂浮',seconds:4.1},
  santa:{gesture:'breathe',label:'点头致意',seconds:3.1},deer:{gesture:'breathe',label:'轻晃鹿角',seconds:3.7},
  swirl:{gesture:'hop',label:'弹跳',seconds:2.6},egg:{gesture:'hop',label:'轻轻颠跳',seconds:2.9},
  bean:{gesture:'hop',label:'小步弹跳',seconds:2.4},hopper:{gesture:'hop',label:'起跳落地',seconds:2.0}
};
export const VERTEX_FLOATS=15;
/** 获取当前角色的动作名称，供播放控件显示。 */
export function actionName(kind:Kind):string{return ACTIONS[kind].label;}
/** 用平滑过渡连接关节，让形变跨过相邻三角面。 */
function blendWeight(x:number,lo:number,hi:number):number{
  const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));return t*t*(3-2*t);
}
/** 写入三个关节的静态蒙皮权重；高斯样本从三角形重心插值相同的权重。 */
export function bindAction(kind:Kind,x:number,y:number,z:number,finish:number,out:Float32Array,offset:number):void{
  const gesture=ACTIONS[kind].gesture;
  let a=0,b=0,c=0;
  if(gesture==='serve'){
    const front=.39*x+.92*z,lateral=.92*x-.39*z;
    const belowNeck=1-blendWeight(y,.45,.55);
    a=belowNeck*blendWeight(y,.235,.32)*Math.max(blendWeight(front,.022,.108),blendWeight(Math.abs(lateral),.12,.18)*blendWeight(front,-.045,.06));
    b=blendWeight(y,.48,.59);
    if(finish===184||(finish===82&&y<.5))a=1;
    if(finish===87||finish===219)b=1;
    c=(1-blendWeight(y,.14,.27))*blendWeight(-lateral,.025,.105);
  }else if(gesture==='swim'){
    a=1-blendWeight(y,.14,.55);
    const fin=blendWeight(Math.abs(x),.085,.17)*blendWeight(y,.26,.40)*(1-blendWeight(y,.62,.78));
    b=x>0?fin:0;c=x<0?fin:0;
  }else if(gesture==='flutter'||gesture==='listen'){
    const ears=gesture==='listen',h=ears?blendWeight(y,.55,.78):blendWeight(y,.28,.47);
    const wing=h*blendWeight(Math.abs(x),ears?.085:.13,ears?.19:.32);
    a=x<0?wing:0;b=x>0?wing:0;
    c=blendWeight(y,.65,.84)*(1-wing);
  }else if(gesture==='wag'){
    a=blendWeight(-z,.15,.36)*blendWeight(y,.30,.58);
    b=blendWeight(y,.49,.75)*(1-a);
  }else if(gesture==='greet'){
    const side=kind==='mouse'?-x:x;
    a=blendWeight(side,.11,.26)*blendWeight(y,.39,.62);b=blendWeight(y,.51,.78)*(1-a);
    c=(1-blendWeight(y,.16,.38))*blendWeight(-side,-.02,.12);
  }else{
    a=blendWeight(y,.35,.78);b=(1-a)*blendWeight(y,.17,.47);
  }
  const denominator=Math.max(1,a+b+c);
  out[offset]=a/denominator;out[offset+1]=b/denominator;out[offset+2]=c/denominator;
}
/** 将欧拉角、转轴中心和位移写入列主序蒙皮矩阵。 */
function joint(m:Float32Array,i:number,px:number,py:number,pz:number,rx:number,ry:number,rz:number,dx=0,dy=0,dz=0):void{
  const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz),o=i*16;
  const ax=cz*cy,ay=sz*cy,az=-sy,bx=cz*sy*sx-sz*cx,by=sz*sy*sx+cz*cx,bz=cy*sx;
  const ex=cz*sy*cx+sz*sx,ey=sz*sy*cx-cz*sx,ez=cy*cx;
  m.set([ax,ay,az,0,bx,by,bz,0,ex,ey,ez,0,px-ax*px-bx*py-ex*pz+dx,py-ay*px-by*py-ey*pz+dy,pz-az*px-bz*py-ez*pz+dz,1],o);
}
export interface ActionPose {bones:Float32Array;lift:number;scale:number}
/** 以关节轨迹驱动循环动作，提碗与抬头错峰，翅尖和垂耳保留跟随时间。 */
export function animateAction(kind:Kind,seconds:number,pose:ActionPose):void{
  const {gesture,seconds:period}=ACTIONS[kind],angle=(seconds%period)/period*Math.PI*2;
  const beat=Math.sin(angle),swing=(1-Math.cos(angle))*.5,step=Math.sin(2*angle),bounce=(1-Math.cos(2*angle))*.5;
  const m=pose.bones;pose.lift=0;pose.scale=1;
  for(let i=0;i<3;i++)joint(m,i,0,0,0,0,0,0);
  switch(gesture){
    case 'serve':
      joint(m,0,-.02,.47,-.065,-.13*swing,.035*beat,.05*beat,.010*beat,.039*swing,.008*swing);
      joint(m,1,-.04,.51,-.10,.105*swing,-.115*beat,-.038*beat);
      joint(m,2,-.11,.25,-.12,-.34*beat,0,.15*beat);
      pose.lift=.027*bounce;pose.scale=1-.016*bounce;break;
    case 'swim':
      joint(m,0,0,.45,0,.10*step,.52*beat,.19*beat);
      joint(m,1,.08,.48,0,.17*beat,-.18*beat,.18*swing);
      joint(m,2,-.08,.48,0,-.17*beat,-.18*beat,-.18*swing);pose.lift=.011*step;break;
    case 'flutter':case 'listen':{
      const ear=gesture==='listen',h=ear?.78:.54;
      joint(m,0,-.09,h,-.02,.09*beat,(ear?.22:.38)*beat,(ear?.23:.32)*swing);
      joint(m,1,.09,h,-.02,-.07*beat,-(ear?.19:.38)*beat,-(ear?.19:.32)*swing);
      joint(m,2,0,.55,0,.045*beat,.08*beat,0);pose.lift=(ear?.008:.035)*swing;break;
    }
    case 'wag':
      joint(m,0,0,.40,-.12,0,.53*step,.12*beat);
      joint(m,1,0,.49,.10,-.08*swing,.12*beat,.04*beat);pose.lift=.008*bounce;break;
    case 'greet':{
      const sign=kind==='mouse'?-1:1;
      joint(m,0,sign*.13,.49,0,.14*swing,.10*beat,sign*(.30*step+.16*swing));
      joint(m,1,0,.53,0,.04*swing,.1*beat,-.045*beat);joint(m,2,-sign*.1,.23,0,.19*beat,0,.11*beat);
      pose.lift=.022*bounce;break;
    }
    case 'hop':
      joint(m,0,0,.40,0,.08*beat,.10*beat,.09*beat);
      pose.lift=.105*swing;pose.scale=1+.065*beat-.036*bounce;break;
    default:
      joint(m,0,0,.49,0,.065*swing,.12*beat,.036*beat);
      joint(m,1,0,.28,0,-.02*beat,.025*beat,0,0,.006*swing,.01*swing);
      pose.scale=1+.016*swing;break;
  }
}
