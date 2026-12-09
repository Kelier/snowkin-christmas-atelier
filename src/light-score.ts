import {FROST} from './frost-night';
import {HOLLY,MOBILE,MUSIC,PAPER} from './atelier-trees';
import {ORBIT_SHAPE} from './orbit-tree';
import {Color,Group,Quaternion,Vector3} from 'three';
import {orbitPoint} from './orbit-tree';

export interface LightDot {position:Vector3;size:Vector3;color:Color;alpha:number;rotation:Quaternion}
export interface Cloud {dots:LightDot[];anchor:Group;opacity:number}
const GOLD='#ffd481',CREAM='#fff4cd',ROSE='#fb9b95',ICE='#a2e7dc';
const COLORS=[GOLD,CREAM,ICE,ROSE];
const FULL_TURN=Math.PI*2;

/** 固定分布保证切换树形和兼容渲染时亮星不会跳位。 */
function random(i:number,salt:number):number{
  const n=Math.sin(i*127.1+salt*311.7)*43758.5453;return n-Math.floor(n);
}
/** 一颗粒子的三轴标准差决定它是光雾、针芒还是亮芯。 */
function dot(p:Vector3,x:number,y:number,z:number,hex:string,alpha:number):LightDot{
  return {position:p.clone(),size:new Vector3(x,y,z),rotation:new Quaternion(),color:new Color(hex),alpha};
}
/** 复用同一批粒子的位置和颜色，运行时只改变整批的变换。 */
function cloud(parent:Group,dots:LightDot[]):Cloud{
  const anchor=new Group();parent.add(anchor);return {dots,anchor,opacity:1};
}
/** 亮芯与柔光独立定宽，使小屏上也能读出光晕。 */
function bulb(dots:LightDot[],p:Vector3,r:number,c:string,alpha=1):void{
  dots.push(dot(p,r*3.4,r*3.4,r*3.4,c,.22*alpha),dot(p,r,r,r,c,.84*alpha),dot(p,r*.36,r*.36,r*.36,CREAM,alpha));
}

export class LightScore{
  readonly world=new Group();
  readonly tree=new Group();
  readonly clouds:Cloud[]=[];
  private readonly rails:Cloud[]=[];
  private readonly dust:Cloud[]=[];
  private readonly comets:Cloud[]=[];
  private readonly bursts:Cloud[]=[];
  private readonly flurries:Cloud[]=[];
  private readonly glimmer:Cloud;
  private hoveredAt=-10;
  private readonly crown:Cloud;
  private readonly base:Cloud;
  private readonly starts=[-10,-10,-10];
  private nextBurst=0;
  private readonly strengths=[1,1,1];
  private readonly gathering:Cloud;
  private heldAt:number|null=null;
  private spread=0;
  private style=ORBIT_SHAPE;
  private energy=0;
  private wind=0;
  private phase=0;
  private wave=-10;
  /** 建立螺旋灯串、树顶光雾、流星和三组可重复触发的烟花。 */
  constructor(){
    this.world.add(this.tree);
    for(let tier=0;tier<4;tier++){
      const dots:LightDot[]=[];
      for(let i=0;i<160;i++){
        const t=(tier+i/160)/4,p=orbitPoint(t),c=COLORS[(Math.floor(i/20)+tier)%4];
        const r=.032+.013*Math.sin(i*.17)**2;
        dots.push(dot(p,r*1.9,r*1.9,r*1.9,c,.29),dot(p,r*.56,r*.56,r*.56,CREAM,.87));
        if(i%13===4)bulb(dots,p,.052,c);
      }
      this.rails.push(cloud(this.tree,dots));
    }
    const star:LightDot[]=[];const o=new Vector3();
    star.push(dot(o,.63,.48,.36,GOLD,.20),dot(o,.34,.28,.24,GOLD,.41),dot(o,.99,.019,.032,CREAM,.67),dot(o,.027,.64,.036,GOLD,.71));
    bulb(star,o,.12,CREAM);this.crown=cloud(this.tree,star);
    const foot:LightDot[]=[];
    for(let i=0;i<140;i++){const a=i/140*FULL_TURN,p=new Vector3(2.31*Math.cos(a),0,2.31*Math.sin(a));foot.push(dot(p,.066,.018,.066,i%23<6?ICE:GOLD,.46));}
    this.base=cloud(this.tree,foot);
    for(let j=0;j<3;j++){
      const dots:LightDot[]=[];
      for(let i=0;i<118;i++){
        const n=i+123*j,a=random(n,1)*FULL_TURN,height=random(n,2)*6.3-.4;
        const r=.35+2.4*Math.max(0,1-height/6)+random(n,3)**1.65*1.75;
        const p=new Vector3(r*Math.cos(a),height,r*Math.sin(a)),c=COLORS[n%4];
        const radius=.012+.025*random(n,4)**2;
        if(i%31===7){
          dots.push(dot(p,.094,.009,.015,CREAM,.94),dot(p,.011,.102,.014,CREAM,.90));
        }
        if(i%10===0)bulb(dots,p,radius*1.8,c,.82);else dots.push(dot(p,radius,radius*1.35,radius,c,.68+.29*random(n,8)));
      }
      this.dust.push(cloud(this.tree,dots));
    }
    for(let i=0;i<6;i++){
      const dots:LightDot[]=[];bulb(dots,o,.064,i%2?ICE:GOLD);
      for(let j=1;j<13;j++){const r=.023*(1-j/16);dots.push(dot(new Vector3(-j*.037,-j*.006,0),r*2,r,r,i%2?ICE:CREAM,1-j/15));}
      this.comets.push(cloud(this.tree,dots));
    }
    for(let j=0;j<3;j++){
      const dots:LightDot[]=[];
      for(let i=0;i<78;i++){
        const a=random(i,j+12)*FULL_TURN,lat=2*random(i,j+7)-1,r=.18+.73*random(i,j+32),ring=Math.sqrt(1-lat*lat);
        const p=new Vector3(Math.cos(a)*ring,lat,Math.sin(a)*ring).multiplyScalar(r);
        bulb(dots,p,.018+.025*random(i,4),COLORS[(i+j)%4]);
      }
      const burst=cloud(this.world,dots);burst.anchor.visible=false;this.bursts.push(burst);
    }
    const gathered:LightDot[]=[];
    for(let i=0;i<54;i++){
      const a=i*2.39996,r=.32+.59*random(i,21);
      const p=new Vector3(Math.cos(a)*r,(random(i,22)-.5)*.72,Math.sin(a)*r);
      bulb(gathered,p,.019+.013*random(i,17),i%3?GOLD:ICE);
    }
    bulb(gathered,new Vector3(),.08,CREAM);
    this.gathering=cloud(this.world,gathered);this.gathering.anchor.visible=false;
    for(let layer=0;layer<3;layer++){
      const snow:LightDot[]=[];
      for(let i=0;i<110;i++){
        const n=i+layer*199,p=new Vector3((random(n,5)-.5)*18,random(n,8)*10-.6,(random(n,17)-.5)*13);
        const r=.009+.029*random(n,9)**4;
        snow.push(dot(p,r*.88,r,r*.88,i%8?'#bcdae4':'#eee2c8',.38+.46*random(n,19)));
      }
      this.flurries.push(cloud(this.tree,snow));
    }
    const sparks:LightDot[]=[];
    for(let i=0;i<19;i++){
      const a=i*2.39996,rad=.10+.23*random(i,12),p=new Vector3(rad*Math.cos(a),rad*Math.sin(a),.065*random(i,29));
      bulb(sparks,p,.012+.012*random(i,16),i%4?GOLD:CREAM,.90);
    }
    this.glimmer=cloud(this.world,sparks);this.glimmer.anchor.visible=false;
    this.clouds.push(this.glimmer,...this.flurries,...this.rails,this.base,this.crown,...this.dust,...this.comets,...this.bursts,this.gathering);
  }
  /** 同步三维树根与拆解层距，特写时收起整棵树的灯。 */
  layout(spread:number,visible:boolean,shape:number):void{
    this.style=shape;const orbit=shape===ORBIT_SHAPE;
    this.spread=spread;this.tree.visible=visible;
    this.flurries.forEach(c=>{c.anchor.visible=shape===FROST;});
    if(shape!==FROST||!visible)this.hoveredAt=-10;
    this.rails.forEach((c,i)=>{c.anchor.visible=orbit;c.anchor.position.y=(.25+.66*i)*spread;});
    this.base.anchor.visible=orbit;this.comets.forEach(c=>c.anchor.visible=orbit);
    this.dust.forEach((c,i)=>{
      c.anchor.visible=orbit||i===(shape===MOBILE?1:0);if(shape===FROST)c.anchor.visible=false;
      c.opacity=orbit?1:.34;c.anchor.scale.setScalar(orbit?1:.90);
    });
    this.crown.anchor.visible=shape!==FROST;
    this.crown.anchor.scale.setScalar(orbit?1:shape===HOLLY?.34:.49);
    this.crown.anchor.position.y=(shape===HOLLY||shape===MUSIC||shape===PAPER?5.27:shape===MOBILE?5.29:5.49)+2.89*spread;
  }
  /** 从被指针掠过的实际挂件位置点亮短促星光。 */
  hover(p:Vector3,seconds:number):void{this.hoveredAt=seconds;this.glimmer.anchor.position.copy(p);}
  /** 按住时星尘从周围聚到指尖，拖动或取消触摸会收起。 */
  charge(at:Vector3,now:number):void{
    this.gathering.anchor.position.copy(at);this.heldAt=now;
  }
  /** 中断蓄光而不会触发星花。 */
  cancel():void{this.heldAt=null;this.gathering.anchor.visible=false;}
  /** 在命中的三维位置炸开星粒，并令螺旋上的彗星短暂提速。 */
  burst(position:Vector3,now:number):void{
    const index=this.nextBurst;this.nextBurst=(index+1)%this.bursts.length;
    this.strengths[index]=this.heldAt===null?1:.82+.83*Math.min(1,Math.max(0,now-this.heldAt));this.cancel();
    this.starts[index]=now;this.bursts[index].anchor.position.copy(position);this.wave=now;this.energy=1;
  }
  /** 拖动方向决定萤火旋流的方向，随后自动衰减。 */
  stir(amount:number):void{this.wind=Math.max(-2.6,Math.min(2.6,this.wind+amount*.018));}
  /** 更新少数物体的变换，所有高斯点共享原始静态数据。 */
  update(now:number,dt:number,still:boolean):void{
    if(!still){
      this.wind*=Math.exp(-dt*2.1);this.energy*=Math.exp(-dt*1.3);
      this.phase+=dt*(.049+.13*this.energy);
      this.dust.forEach((c,i)=>{
        c.anchor.rotation.y+=dt*((i%2?-.13:.12)+this.wind*(.28+i*.12));
        c.anchor.position.y=.12*Math.sin(now*.57+i*2)+this.spread*.93;
        c.opacity=(this.style===ORBIT_SHAPE?1:.43)*(.74+.21*Math.sin(now*1.18+i*1.7));
      });
    }
    if(this.style===FROST&&!still)this.flurries.forEach((c,i)=>{
      const t=(now*(.038+.008*i)+i/3)%1;c.anchor.position.set(.24*Math.sin(t*FULL_TURN+i)+this.wind*.15,1.4*(.5-t),0);
      c.opacity=Math.min(1,t*12,(1-t)*12)*.80;
    });
    const hoverAge=now-this.hoveredAt;
    this.glimmer.anchor.visible=this.style===FROST&&this.tree.visible&&hoverAge>=0&&hoverAge<1.2;
    if(this.glimmer.anchor.visible){this.glimmer.opacity=still?.6:Math.sin(Math.PI*hoverAge/1.2)**.7;this.glimmer.anchor.scale.setScalar(still?.86:.45+.66*hoverAge);}
    this.comets.forEach((c,i)=>{
      const t=(this.phase+i/6)%1,p=orbitPoint(t);
      c.anchor.position.copy(p);c.anchor.position.y+=(.25+.66*Math.min(3,Math.floor(t*4)))*this.spread;
      c.anchor.rotation.y=t*FULL_TURN*5.35+.44;c.opacity=.78+.22*Math.cos(i+this.phase*11);
    });
    this.crown.opacity=.82+.12*Math.cos(this.phase*32)+.62*Math.exp(-((now-this.wave-.78)**2)/.035);
    this.gathering.anchor.visible=this.heldAt!==null&&!still;
    if(this.heldAt!==null){
      const held=Math.max(0,now-this.heldAt);
      this.gathering.anchor.scale.setScalar(.18+.69*Math.exp(-2.6*held));
      this.gathering.anchor.rotation.y=held*3.7;this.gathering.opacity=Math.min(1,held*9);
    }
    const age=now-this.wave;
    this.rails.forEach((c,i)=>c.opacity=still?1:.76+.18*Math.sin(this.phase*19+i*.9)+.29*Math.exp(-((age-i*.15-.12)**2)/.024));
    this.bursts.forEach((c,i)=>{
      const t=(now-this.starts[i])/1.25;c.anchor.visible=t>=0&&t<1;
      if(!c.anchor.visible)return;
      c.anchor.scale.setScalar((.08+1.65*(1-Math.exp(-t*3.5)))*this.strengths[i]);c.opacity=(1-t)**1.24;
    });
  }
}
