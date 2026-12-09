import {FROST,frostMeadow,frostSeat,frostStar,frostTier} from './frost-night';
import {musicBase,musicSeat,musicTier} from './music-box';
import {balsamSeat,balsamTier,velvetFall} from './balsam';
import * as T from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const HOLLY=4,PAPER=5,MOBILE=6,MUSIC=7;
const TAU=2*Math.PI;
export const TREE_NAMES=['经典松树','螺旋松树','宽冠松树','香槟星环','丝绒诺德曼','折纸雪杉','黄铜悬铃','八音盒之树','霜夜星杉'] as const;
export const TREE_BACKDROPS=['#342b34','#342b34','#342b34','#342b34','#402d30','#4c4344','#27343b','#392c30','#071121'];
const LEVEL_Y=[.64,1.77,2.89,3.92];
const RADII=[2.02,1.61,1.14,.70];
const COUNTS=[8,5,3,1];
type Pt=[number,number,number];

/** 枝尖分层错开，各种装配共享十七个稳定枝位。 */
export function atelierSeat(shape:number,level:number,i:number){
  if(shape===FROST)return frostSeat(level,i);
  if(shape===MUSIC)return musicSeat(level,i);
  if(shape===HOLLY)return balsamSeat(level,i);
  const angle=TAU*i/COUNTS[level]+[.22,-.23,.48,.45][level];
  const radius=RADII[level]*(shape===MOBILE?.98:shape===PAPER?.92:1.01);
  return {x:Math.sin(angle)*radius,z:Math.cos(angle)*radius,y:LEVEL_Y[level]+(shape===MOBILE?.065:.035)+.045*Math.sin(angle*2),angle,
    size:[.61,.58,.52,.45][level]*(shape===MOBILE?1.18:1)};
}
/** 用有界的种子分配针叶和装饰，换模板时造型可复现。 */
function noise(i:number):number{const x=Math.sin(i*74.53+3.49)*17391.62;return x-Math.floor(x);}
/** 回转坐标让树枝、挂钩与角色在同一圈上对齐。 */
function polar(r:number,y:number,angle:number):T.Vector3{return new T.Vector3(r*Math.sin(angle),y,r*Math.cos(angle));}
/** 将静态零件合并成少量绘制批次，保留逐顶点配色。 */
class Parts{
  private readonly chunks:T.BufferGeometry[]=[];
  /** 写入单件零件的颜色、缩放和旋转。 */
  add(g:T.BufferGeometry,colour:string,pos=new T.Vector3(),scale=new T.Vector3(1,1,1),rotation=new T.Quaternion()):void{
    g.applyMatrix4(new T.Matrix4().compose(pos,rotation,scale));
    const geo=g.index?g.toNonIndexed():g;if(geo!==g)g.dispose();
    geo.deleteAttribute('uv');const p=geo.getAttribute('position'),rgb=new T.Color(colour);
    if(!geo.hasAttribute('color')){
      const col=new Float32Array(p.count*3);for(let i=0;i<p.count;i++)rgb.toArray(col,i*3);geo.setAttribute('color',new T.BufferAttribute(col,3));
    }
    this.chunks.push(geo);
  }
  /** 在结构节点之间拉直一根细杆。 */
  rod(a:T.Vector3,b:T.Vector3,r:number,colour:string):void{
    const v=b.clone().sub(a),mid=a.clone().lerp(b,.5);
    if(v.lengthSq()<1e-7)return;
    this.add(new T.CylinderGeometry(r,r,v.length(),7),colour,mid,undefined,new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));
  }
  /** 串珠使用不同半径，使灯和果实的近远层次清楚。 */
  bead(pos:T.Vector3,r:number,colour:string,stretch=1):void{
    this.add(new T.SphereGeometry(r,12,9),colour,pos,new T.Vector3(1,stretch,1));
  }
  /** 生成有实体横截面的绳线。 */
  cord(points:T.Vector3[],r:number,colour:string):void{
    this.add(new T.TubeGeometry(new T.CatmullRomCurve3(points),points.length*2,r,5,false),colour);
  }
  /** 每个树层独立合并，便于滚轮拆解。 */
  mesh(roughness=.72,metalness=.08):T.Mesh{
    const merged=mergeGeometries(this.chunks)!;for(const g of this.chunks)g.dispose();
    return new T.Mesh(merged,new T.MeshStandardMaterial({vertexColors:true,roughness,metalness,side:T.DoubleSide}));
  }
}
/** 交错峰谷围出褶皱；同一圈中的两面分别承接主光和反光。 */
function fluted(level:number,paper:boolean):T.BufferGeometry{
  const triangles:number[]=[],colours:number[]=[],n=paper?52:72;
  const h=LEVEL_Y[level],r=RADII[level]*(paper?.98:1.04),rise=level===3?1.12:1.48;
  const profile=paper?[[.01,1],[.25,.68],[.64,.22],[1,0],[.91,-.045],[.06,-.035]]:[[.02,1],[.32,.67],[.77,.24],[1,0],[.75,.04],[.04,.05]];
  const rings=profile.map(([rad,y])=>Array.from({length:n},(_,i)=>{
    const a=i*TAU/n+level*.28;
    const k=paper?(i%2?.79:1):1+.053*Math.sin(a*11+level);
    const lift=paper?(i%2?.065:0):.083*Math.sin(a*9+level);
    return polar(r*rad*k,h+y*rise+rad*lift,a);
  }));
  for(let j=1;j<rings.length;j++)for(let i=0;i<n;i++){
    const next=(i+1)%n,points=[rings[j-1][i],rings[j][i],rings[j][next],rings[j-1][i],rings[j][next],rings[j-1][next]];
    const palette=paper?['#f5e9cf','#d7c7ae','#fff3de','#ead6bb']:['#254b3a','#234838','#254c3b','#264c3d'];
    const tint=new T.Color(palette[(i+(paper?0:level))%4]);
    if(j>=4)tint.multiplyScalar(paper?.83:.77);
    for(const p of points){triangles.push(p.x,p.y,p.z);colours.push(tint.r,tint.g,tint.b);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(triangles,3));g.setAttribute('color',new T.Float32BufferAttribute(colours,3));g.computeVertexNormals();return g;
}
/** 沿折线缝出一条有弧度的宽丝带。 */
function ribbon(pts:Pt[],width:number,colour:string,vertical:boolean):T.Mesh{
  const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),v:number[]=[],ids:number[]=[];
  for(let i=0;i<=44;i++){
    const t=i/44,p=curve.getPointAt(t),tan=curve.getTangentAt(t),edge=new T.Vector3(-tan.y,tan.x,0).normalize();
    const w=width*(.80+.20*Math.sin(Math.PI*t));
    for(const s of [-1,0,1]){const q=p.clone().addScaledVector(edge,w*s);q.z+=s===0?w*.36:0;if(vertical&&t>.87)q.y+=s===0?.055*((t-.87)/.13):0;v.push(q.x,q.y,q.z);}
    if(i){const k=i*3;ids.push(k-3,k,k+1,k-3,k+1,k-2,k-2,k+1,k+2,k-2,k+2,k-1);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ids);g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshPhysicalMaterial({color:colour,roughness:.84,sheen:.66,sheenColor:'#d97170',sheenRoughness:.83,side:T.DoubleSide}));
}
/** 丝绒结由两个回环和两条错长的燕尾组成。 */
function bow():T.Group{
  const g=new T.Group(),y=5.03;
  for(const s of [-1,1]){
    g.add(ribbon([[0,y,.03],[s*.32,y+.22,.12],[s*.56,y+.28,-.015],[s*.56,y+.045,-.11],[s*.31,y-.015,-.04],[0,y,.035]],.104,'#a32739',false));
    g.add(ribbon([[s*.025,y-.02,.065],[s*.19,y-.27,.14],[s*.27,y-.48,.26],[s*.42,y-(s>0?.61:.80),.31]],.106,'#972337',true));
  }
  const knot=new Parts();knot.bead(new T.Vector3(0,y,.085),.147,'#a72d3f',.86);g.add(knot.mesh(.71));return g;
}
/** 由径向切面折出一枚朱红纸星。 */
function paperStar():T.Mesh{
  const v:number[]=[],cols:number[]=[],points=Array.from({length:10},(_,i)=>{const a=i*Math.PI/5+Math.PI/2,r=i%2?.149:.36;return new T.Vector3(Math.cos(a)*r,Math.sin(a)*r+5.27,0);});
  for(let i=0;i<10;i++){
    const face=new T.Color(i%2?'#bc4d44':'#e77c68');const n=points[(i+1)%10];
    for(const p of [new T.Vector3(0,5.27,.104),points[i],n,new T.Vector3(0,5.27,-.104),n,points[i]]){v.push(p.x,p.y,p.z);cols.push(face.r,face.g,face.b);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.78,side:T.DoubleSide}));
}
/** 以四根空心感的杆围出悬挂菱形，中心留给光线。 */
function diamond(parts:Parts,p:T.Vector3,r:number,h:number):void{
  const top=p.clone().add(new T.Vector3(0,h,0)),bottom=p.clone().sub(new T.Vector3(0,h*.9,0));
  const ring=Array.from({length:4},(_,i)=>polar(r,0,i*Math.PI/2+.32).add(p));
  ring.forEach((b,i)=>{for(const end of [top,bottom,ring[(i+1)%4]])parts.rod(b,end,Math.max(.012,r*.032),'#cea570');});
}
/** 灯泡嵌入针叶内侧，垂坠的节日玻璃球由细铜帽和短挂线承重。 */
function spruceOrnaments(level:number):T.Group{
  const group=new T.Group(),metal=new Parts(),bulbs=new Parts(),r=RADII[level],y=[.69,1.75,2.77,3.75][level];
  const count=[20,16,13,9][level];
  for(let i=0;i<count;i++){
    const seed=i+37*level,a=TAU*i/count+level*.84+.12*noise(seed),rise=.76*noise(seed+31);
    const p=polar(r*(1.04+.06*noise(seed+7))-.38*rise,y+rise+.03,a);
    bulbs.bead(p,.019+.014*noise(seed+14),'#ffdaa1',1.15);
    if(i%3!==1||level===3&&i>5)continue;
    const q=p.clone();q.y-=.092+.088*noise(seed+29);
    metal.rod(p,q,.006,'#af8852');metal.bead(q,.032,'#c5a16b',.80);
    const size=.075+.042*noise(seed+22);q.y-=size;
    metal.bead(q,size,i%2===0?'#9a2637':'#bd975b',i%2===0?1.04:1.45);
  }
  const lights=bulbs.mesh();if(!Array.isArray(lights.material))lights.material.dispose();lights.material=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});lights.userData.luminous=true;
  group.add(lights,metal.mesh(.31,.47));return group;
}
/** 双面压花的八芒黄铜星，中脊与长短星尖形成交替的明暗面。 */
function northStar():T.Group{
  const group=new T.Group(),verts:number[]=[],colors:number[]=[];
  const edge=Array.from({length:16},(_,i)=>{const angle=Math.PI*i/8,rad=i%2?.065:i%4===0?.332:.184;
    return new T.Vector3(-Math.sin(angle)*rad,5.27+Math.cos(angle)*rad*(i%8===0?1.19:1),0);});
  for(const depth of [-1,1])for(let i=0;i<16;i++){
    const shade=new T.Color(i%2?'#b58441':'#f3d796');
    for(const p of [new T.Vector3(0,5.27,.095*depth),edge[i],edge[(i+1)%16]]){
      verts.push(p.x,p.y,p.z);colors.push(shade.r,shade.g,shade.b);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  group.add(new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.46,side:T.DoubleSide})));
  const clip=new Parts();clip.rod(new T.Vector3(0,4.82,0),new T.Vector3(0,5.17,0),.020,'#ae8853');group.add(clip.mesh(.4,.45));return group;
}
/** 新模板拥有独立的枝层、顶饰和十七个稳定的装配位置。 */
export function atelierTree(shape:number):T.Group{
  const tree=new T.Group();
  for(let l=0;l<4;l++){
    const group=new T.Group(),parts=new Parts(),r=RADII[l],y=LEVEL_Y[l];group.userData.level=l;
    if(shape===FROST)group.add(frostTier(l));
    else if(shape===MUSIC){group.add(musicTier(l));}
    else if(shape===MOBILE){
      const n=[8,5,3,4][l],rim=Array.from({length:n},(_,i)=>polar(r,y,TAU*i/n+[.22,-.23,.48,.45][l]));
      const apex=new T.Vector3(0,y+(l===3?.94:1.07),0),keel=new T.Vector3(0,y-.40,0);
      rim.forEach((p,i)=>{
        parts.rod(p,rim[(i+1)%n],.021,'#dfb67c');parts.rod(p,apex,.016,'#b68c60');parts.rod(p,keel,.014,'#bda482');
        parts.bead(p,.044,'#fae6b6');const q=p.clone();q.y-=.24;parts.rod(p,q,.007,'#e3d4b2');diamond(parts,q,.10+.025*(i%2),.154);
      });
      group.add(parts.mesh(.36,.51));
    }else if(shape===HOLLY){
      group.add(balsamTier(l),velvetFall(l),spruceOrnaments(l));
    }else{
      parts.add(fluted(l,true),'#ffffff');
      const t=new Parts(),path:T.Vector3[]=[],n=shape===PAPER?6:7;
      for(let i=0;i<=80;i++){
        const a=i/80*TAU+l*.21,p=polar(r*(shape===PAPER?.98:1.045),y+.13-.105*(1-Math.cos(n*a)),a);path.push(p);
        if(i%4===1)t.bead(p,.024,'#ffe0a5');
      }
      t.cord(path,shape===PAPER?.009:.013,'#d5b27a');
      for(let i=0;i<7-l;i++){
        const a=TAU*(i+.5)/(7-l)+l*.51,p=polar(r*.983,y+.10,a);
        const hook=p.clone();hook.y-=.11;t.rod(p,hook,.008,'#cdb38d');
        const tint=shape===PAPER?(i%3===0?'#c46a54':'#c7a479'):(i%3===0?'#e3bd75':'#a42e3c');
        t.bead(hook,.075+.048*noise(i+l*20),tint,1.04);
        if(shape===HOLLY&&i%3===0)t.bead(hook.clone().add(new T.Vector3(.092,.012,.025)),.06,'#a32c39');
      }
      group.add(parts.mesh(shape===PAPER?.92:.83,0),t.mesh(.37,.25));
    }
    tree.add(group);
  }
  const cap=new T.Group();cap.userData.level=4;
  if(shape===FROST)cap.add(frostStar());
  else if(shape===MUSIC){
    cap.add(northStar());const knot=bow();knot.scale.setScalar(.48);knot.position.set(.012,2.49,.02);cap.add(knot);
  }
  else if(shape===HOLLY){
    cap.add(northStar());const silk=bow();silk.scale.set(.60,.60,.60);silk.position.set(-.045,1.86,.13);silk.rotation.y=-.19;cap.add(silk);
  }else if(shape===PAPER)cap.add(paperStar());else{
    const p=new Parts();diamond(p,new T.Vector3(0,5.29,0),.25,.39);p.bead(new T.Vector3(0,5.28,0),.092,'#ffe4a0',1.36);cap.add(p.mesh(.32,.40));
  }
  tree.add(cap);return tree;
}
/** 树脚按材质收边，松枝配红漆、纸杉配木座、悬铃配低矮金属座。 */
export function atelierBase(shape:number):T.Mesh|T.Group{
  if(shape===FROST)return frostMeadow();
  if(shape===MUSIC)return musicBase();
  const parts=new Parts(),r=shape===MOBILE?.82:shape===PAPER?.69:.91;
  if(shape===HOLLY){
    const profile=[[.035,.02],[.415,.02],[.46,.06],[.47,.11],[.425,.145],[.46,.22],[.58,.39],[.575,.43],[.60,.45],[.60,.49],[.56,.51],[.52,.47],[.41,.27]];
    parts.add(new T.LatheGeometry(profile.map(([rad,h])=>new T.Vector2(rad,h)),64),'#aa865b');
    for(const [rad,h] of [[.47,.095],[.59,.47]])parts.add(new T.TorusGeometry(rad,.013,6,72),'#d1af73',new T.Vector3(0,h,0),undefined,new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2));
    parts.rod(new T.Vector3(0,.25,0),new T.Vector3(0,1.10,0),.075,'#73573c');
    return parts.mesh(.46,.41);
  }
  parts.add(new T.CylinderGeometry(r,r*.91,.13,64),'#80614a',new T.Vector3(0,.04,0));
  parts.add(new T.CylinderGeometry(r*.95,r,.065,64),shape===MOBILE?'#be9c6c':shape===PAPER?'#bf986c':'#8d3340',new T.Vector3(0,.134,0));
  parts.add(new T.CylinderGeometry(.095,.15,.73,24),shape===MOBILE?'#b58b61':'#786041',new T.Vector3(0,.48,0));
  return parts.mesh(.62,.18);
}
