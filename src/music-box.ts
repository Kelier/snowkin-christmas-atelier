import * as T from 'three/webgpu';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const TAU=2*Math.PI,LEVELS=[.54,1.67,2.76,3.79],RADII=[1.54,1.03,.57,0],COUNTS=[8,5,3,1];
const CENTRES=[.31,-.32,.54,0],SCALES=[1.12,1.05,.94,.90];
const BRASS='#b49b71',CREAM='#e4c999',WINE='#743640',INLAY='#423735';

/** 保留十七个装配编号，逐层收拢的角色直接形成树冠。 */
export function musicSeat(level:number,index:number){
  const a=TAU*index/COUNTS[level]+CENTRES[level],r=RADII[level];
  return {x:r*Math.sin(a),z:r*Math.cos(a),y:LEVELS[level],angle:a,size:SCALES[level]};
}
/** 黄铜与木漆独立合并，嵌线、线脚和钥匙保持同一种反光。 */
class Metalwork{
  private readonly parts:T.BufferGeometry[]=[];
  /** 烘入零件的位置和顶点漆色，换层时只移动根节点。 */
  piece(shape:T.BufferGeometry,colour:string,x=0,y=0,z=0,rotation=new T.Euler()):void{
    const g=shape.index?shape.toNonIndexed():shape;if(g!==shape)shape.dispose();
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(rotation));g.translate(x,y,z);g.deleteAttribute('uv');
    const p=g.getAttribute('position'),colors=new Float32Array(p.count*3),c=new T.Color(colour);
    for(let i=0;i<p.count;i++)c.toArray(colors,i*3);g.setAttribute('color',new T.BufferAttribute(colors,3));this.parts.push(g);
  }
  /** 在完整的回转剖面上用车床线脚收边。 */
  turned(points:number[][],colour:string):void{
    this.piece(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),96),colour);
  }
  /** 拉出一根随装配位置弯曲的金属丝。 */
  thread(points:T.Vector3[],radius:number,colour:string):void{
    this.piece(new T.TubeGeometry(new T.CatmullRomCurve3(points),Math.max(12,points.length*3),radius,6,false),colour);
  }
  /** 汇总本层所有静态饰件。 */
  mesh(metalness:number,roughness:number):T.Mesh{
    const g=mergeGeometries(this.parts)!;for(const p of this.parts)p.dispose();
    return new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,metalness,roughness,side:T.DoubleSide}));
  }
}
/** 圆弧锯齿与凸起叶脉在小比例下仍保留冬青叶的辨识度。 */
function hollyLeaf(length:number,width:number):T.BufferGeometry{
  const pos:number[]=[],indices:number[]=[],edges=[0,.48,.40,.94,.61,1,.55,.71,.32,.36,0];
  for(let i=0;i<edges.length;i++){
    const t=i/(edges.length-1),y=.06*Math.sin(t*Math.PI)-.028*t;
    for(const side of [-1,0,1])pos.push(side*width*edges[i],y+(side===0?.032*Math.sin(t*Math.PI):0),length*t);
    if(i){const k=i*3;indices.push(k-3,k,k+1,k-3,k+1,k-2,k-2,k+1,k+2,k-2,k+2,k-1);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
/** 小枝沿盒盖围成花环，成簇的浆果露出于角色脚边。 */
function wreath(parts:Metalwork,radius:number,y:number,count:number,scale:number):void{
  for(let i=0;i<count;i++){
    const a=TAU*i/count+.13,x=radius*Math.sin(a),z=radius*Math.cos(a);
    for(let j=0;j<3;j++){
      const yaw=a+1.18+(j-1)*.61,tilt=.17*Math.sin(i*4+j);
      parts.piece(hollyLeaf(scale*(.30+.06*(j%2)),scale*.082),['#426452','#305849','#58735a'][(i+j)%3],x,y,z,new T.Euler(-.25+tilt,yaw,0,'YXZ'));
    }
    if(i%3===1)for(let k=0;k<3;k++){
      const t=k*TAU/3+a;parts.piece(new T.SphereGeometry(scale*(k===1?.060:.048),12,9),k===1?'#ac3341':'#912537',x+scale*.05*Math.cos(t),y+.048*scale,z+scale*.048*Math.sin(t));
    }
  }
}
/** 酒红烤漆圆盒、有珠边的支脚和真正穿孔的双叶发条钥匙。 */
export function musicBase():T.Group{
  const group=new T.Group(),metal=new Metalwork(),wood=new Metalwork();
  wood.turned([[.001,.08],[1.44,.08],[1.57,.14],[1.64,.21],[1.62,.27],[1.58,.30],[1.60,.43],[1.65,.48],[1.68,.53],[.001,.53]],WINE);
  metal.turned([[1.56,.13],[1.60,.145],[1.63,.17],[1.62,.188]],BRASS);
  metal.turned([[1.62,.229],[1.638,.241],[1.637,.259],[1.616,.27]],CREAM);
  metal.turned([[1.59,.39],[1.608,.403],[1.606,.412],[1.591,.414]],BRASS);
  metal.turned([[1.64,.474],[1.677,.492],[1.686,.515],[1.66,.527]],BRASS);
  for(let i=0;i<60;i++){
    const a=TAU*i/60;metal.piece(new T.SphereGeometry(.014,6,4),CREAM,1.606*Math.sin(a),.329,1.606*Math.cos(a));
  }
  // 钥匙的两瓣圆孔贯穿实体，背面和侧面都能看到锁轴。
  const leaf=new T.Shape();
  leaf.moveTo(-.045,-.125);leaf.bezierCurveTo(-.18,-.20,-.245,-.095,-.216,.005);leaf.bezierCurveTo(-.195,.12,-.098,.148,0,.09);leaf.bezierCurveTo(.10,.15,.205,.126,.225,.01);leaf.bezierCurveTo(.25,-.12,.144,-.196,.044,-.125);leaf.lineTo(0,-.075);leaf.closePath();
  for(const side of [-1,1]){const hole=new T.Path();hole.absellipse(side*.124,-.011,.057,.064,0,TAU,true,side*.3);leaf.holes.push(hole);}
  const hub=new T.Vector3(1.56,.32,.24),end=new T.Vector3(2.01,.42,.27);
  metal.thread([hub,hub.clone().lerp(end,.5),end],.039,BRASS);
  metal.piece(new T.ExtrudeGeometry(leaf,{depth:.030,bevelThickness:.011,bevelSize:.008,bevelSegments:2,curveSegments:14}),CREAM,2.10,.443,.255,new T.Euler(0,0,-1.34));
  const leaves=new Metalwork();wreath(leaves,1.59,.536,30,1.04);
  group.add(wood.mesh(.12,.52),metal.mesh(.57,.34),leaves.mesh(.05,.66));return group;
}
/** 每只奶娃有独立的叶形托座，枝间留空让侧影和后背都可见。 */
export function musicTier(level:number):T.Group{
  const group=new T.Group(),metal=new Metalwork(),velvet=new Metalwork(),r=RADII[level],y=LEVELS[level],n=COUNTS[level];
  const postRadius=.15-level*.017;
  if(level===3){metal.thread([new T.Vector3(0,y-.07,0),new T.Vector3(0,y+.01,-.24),new T.Vector3(0,y+.71,-.32),new T.Vector3(0,4.80,-.17),new T.Vector3(0,4.98,0)],.019,BRASS);}
  else metal.turned([[postRadius*1.20,y-.14],[postRadius,y-.10],[postRadius*.65,y+.06],[postRadius*.60,y+.83],[postRadius,y+.96]],BRASS);
  for(let i=0;i<n;i++){
    const seat=musicSeat(level,i),a=seat.angle,p=new T.Vector3(seat.x,y,seat.z);
    const along=new T.Vector3(Math.sin(a),0,Math.cos(a));
    if(r>0&&level>0)metal.thread([new T.Vector3(0,y-.55,0),along.clone().multiplyScalar(r*.37).setY(y-.47),along.clone().multiplyScalar(r*.67).setY(y-.22),p.clone().setY(y-.048)],.028,BRASS);
    const radius=[.36,.33,.30,.27][level];
    metal.piece(new T.CylinderGeometry(radius,radius*.84,.046,36),BRASS,p.x,y-.028,p.z);
    velvet.piece(new T.CylinderGeometry(radius*.94,radius*.96,.023,36),INLAY,p.x,y-.003,p.z);
    if(n<2)continue;
    const next=musicSeat(level,(i+1)%n),mid=a+Math.PI/n;
    const q=new T.Vector3(next.x,y-.055,next.z),centre=new T.Vector3((r+.045)*Math.sin(mid),y-.14,(r+.045)*Math.cos(mid));
    metal.thread([p.clone().setY(y-.053),centre,q],.012,CREAM);
    for(let j=0;j<3;j++){
      const phase=(j-1)*.048;metal.piece(new T.SphereGeometry(.026-Math.abs(j-1)*.009,9,6),CREAM,centre.x+Math.cos(mid)*phase,centre.y+.015*Math.abs(j-1),centre.z-Math.sin(mid)*phase);
    }
  }
  if(level===1||level===2){const leaves=new Metalwork();wreath(leaves,r*.87,y-.046,n*3,.83);group.add(leaves.mesh(.05,.65));}
  group.add(metal.mesh(.53,.36),velvet.mesh(.06,.83));return group;
}
