import {finishIndexedSurface} from './mesh-finish';
import {HOLLY,atelierBase,atelierSeat,atelierTree} from './atelier-trees';
import {ORBIT_SHAPE,orbitBase,orbitPoint,orbitTree} from './orbit-tree';
import * as T from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {familyMesh,RUBBER_FINISH} from './figure';
import { COLORS, type Toy } from './state';

const SPHERE = new T.SphereGeometry(1,18,12);
const WINTER_SURFACES=[new T.MeshPhysicalMaterial(RUBBER_FINISH),new T.MeshStandardMaterial({vertexColors:true,roughness:.78})];
const BOX = new RoundedBoxGeometry(1,1,1,3,.09);
const MATERIALS = new Map<string,T.MeshStandardMaterial>();
const CREAM = '#fff1d5', EYE = '#342821', GOLD = '#efbc58';
type Point = [number,number,number];
/** 共享同色材质，控制绘制调用数量。 */
function material(color:string):T.MeshStandardMaterial {
  if(!MATERIALS.has(color)) MATERIALS.set(color,new T.MeshStandardMaterial({color,roughness:color===GOLD?.34:.77,metalness:color===GOLD?.28:0}));
  return MATERIALS.get(color)!;
}
/** 将几何零件以指定位置和比例装入当前模型。 */
function part(parent:T.Object3D,geometry:T.BufferGeometry,color:string,pos:Point,scale:Point=[1,1,1]):T.Mesh {
  const mesh=new T.Mesh(geometry,material(color));mesh.position.set(...pos);mesh.scale.set(...scale);parent.add(mesh);return mesh;
}
/** 塑出球形或椭球形的软陶零件。 */
function oval(parent:T.Object3D,color:string,pos:Point,scale:Point):T.Mesh {return part(parent,SPHERE,color,pos,scale);}
/** 沿平滑路径制作细绳、缝线和五官。 */
function line(parent:T.Object3D,color:string,points:Point[],radius:number):T.Mesh {
  const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return part(parent,new T.TubeGeometry(path,Math.max(8,points.length*2),radius,6,false),color,[0,0,0]);
}
/** 旋转剖面制成树枝、帽子和展示底座。 */
function profile(parent:T.Object3D,color:string,points:number[][],pos:Point,segments=64):T.Mesh {
  return part(parent,new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),segments),color,pos);
}
/** 将静态零件合并为带顶点色的网格，保留所有表面细节。 */
export function fuse(group:T.Group,finish?:T.Material):T.Mesh {
  group.updateMatrixWorld(true);
  const chunks:T.BufferGeometry[]=[];
  group.traverse(object=>{
    if(!(object instanceof T.Mesh)) return;
    const source=object.geometry as T.BufferGeometry;
    const geo=source.clone();
    if(!geo.index)geo.setIndex(Array.from({length:geo.getAttribute('position').count},(_,i)=>i));
    geo.applyMatrix4(object.matrixWorld);
    geo.deleteAttribute('uv');geo.deleteAttribute('tangent');
    const shade=(object.material as T.MeshStandardMaterial).color;
    const painted=geo.getAttribute('color');
    const values=new Float32Array(geo.getAttribute('position').count*3);
    for(let i=0;i<values.length;i+=3){const n=i/3;values[i]=shade.r*(painted?painted.getX(n):1);values[i+1]=shade.g*(painted?painted.getY(n):1);values[i+2]=shade.b*(painted?painted.getZ(n):1);}
    geo.setAttribute('color',new T.BufferAttribute(values,3));chunks.push(geo);
    if(source!==SPHERE&&source!==BOX)source.dispose();
  });
  const merged=mergeGeometries(chunks)!;chunks.forEach(geo=>geo.dispose());
  const result=new T.Mesh(merged,finish??new T.MeshStandardMaterial({vertexColors:true,roughness:.72}));
  return result;
}
/** 制作带鼓起表面的立体五角星。 */
function star(parent:T.Object3D,pos:Point,r:number,color=GOLD):T.Group {
  const group=new T.Group();group.position.set(...pos);parent.add(group);
  const shape=new T.Shape();
  for(let i=0;i<10;i++){const a=Math.PI/2+i*Math.PI/5,rad=i%2?r*.49:r;const x=Math.cos(a)*rad,y=Math.sin(a)*rad;if(i)shape.lineTo(x,y);else shape.moveTo(x,y);}
  shape.closePath();
  const geom=new T.ExtrudeGeometry(shape,{depth:r*.18,bevelEnabled:true,bevelSize:r*.115,bevelThickness:r*.12,bevelSegments:4,curveSegments:4});
  part(group,geom,color,[0,0,-r*.09]);return group;
}
/** 沿三维路径平滑改变半径与颜色，用同一个曲面做出手臂或腿。 */
function limb(parent:T.Object3D,points:Point[],radii:number[],base:string,tip:string):T.Mesh {
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  const radiusCurve=new T.CatmullRomCurve3(radii.map((r,i)=>new T.Vector3(i/(radii.length-1),r,0)),false,'catmullrom');
  const steps=44,sides=20,frames=curve.computeFrenetFrames(steps,false);
  const verts:number[]=[],colors:number[]=[],indices:number[]=[];
  const start=new T.Color(base),end=new T.Color(tip),shade=new T.Color(),offset=new T.Vector3();
  for(let row=0;row<=steps;row++){
    const t=row/steps,center=curve.getPointAt(t),radius=Math.max(.001,radiusCurve.getPoint(t).y);
    shade.copy(start).lerp(end,T.MathUtils.smoothstep(t,.44,.95));
    for(let j=0;j<=sides;j++){
      const a=j*2*Math.PI/sides;offset.copy(center).addScaledVector(frames.normals[row],Math.cos(a)*radius).addScaledVector(frames.binormals[row],Math.sin(a)*radius);
      verts.push(offset.x,offset.y,offset.z);colors.push(shade.r,shade.g,shade.b);
      if(row<steps&&j<sides){const n=row*(sides+1)+j;indices.push(n,n+1,n+sides+1,n+1,n+sides+2,n+sides+1);}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
  return part(parent,geo,'#ffffff',[0,0,0]);
}
/** 用偏心的横截面连出背线、隆起的肚皮和略向前探的脸。 */
function winterBody(group:T.Group,skin:string,belly:string):void{
  // 每个横截面依次记录高度、半宽、前后半径和前后偏移。
  const sections=[[.282,.008,.012,.0],[.29,.164,.144,-.018],[.337,.268,.222,-.019],[.43,.335,.288,-.015],[.557,.354,.315,.002],[.675,.326,.277,-.003],[.792,.266,.211,-.015],[.899,.221,.174,-.001],[.965,.196,.162,.016],[1.006,.189,.164,.033],[1.04,.184,.171,.044],[1.087,.177,.164,.051],[1.132,.167,.155,.056],[1.175,.146,.139,.060],[1.207,.114,.109,.062],[1.228,.074,.071,.062],[1.240,.003,.003,.062]];
  const dims=new T.CatmullRomCurve3(sections.map(v=>new T.Vector3(v[1],v[0],v[2])));
  const shift=new T.CatmullRomCurve3(sections.map(v=>new T.Vector3(v[3],v[0],0)));
  const vertices:number[]=[],shades:number[]=[],index:number[]=[];
  const base=new T.Color(skin),patch=new T.Color(belly),tint=new T.Color();const rows=85,cols=88;
  for(let i=0;i<=rows;i++){
    const t=i/rows,dim=dims.getPoint(t),center=shift.getPoint(t).x;
    for(let j=0;j<=cols;j++){
      const a=(j/cols-.5)*Math.PI*2,x=Math.sin(a)*dim.x,front=Math.cos(a);
      // 肚皮是表面的柔和色斑，轮廓连贯，转到侧面也没有拼接台阶。
      const ellipse=(a/1.09)**2+((dim.y-.61)/.222)**2;
      const blend=(1-T.MathUtils.smoothstep(ellipse,.85,1.03))*.87;
      const snout=.013*Math.exp(-((dim.y-1.041)**2)/.00033)*Math.max(0,front)**8;
      vertices.push(x,dim.y,center+front*dim.z+snout);
      tint.copy(base).lerp(patch,blend);
      const ground=.91+.09*T.MathUtils.smoothstep(dim.y,.28,.54);shades.push(tint.r*ground,tint.g*ground,tint.b*ground);
      if(i<rows&&j<cols){const n=i*(cols+1)+j;index.push(n,n+1,n+cols+1,n+1,n+cols+2,n+cols+1);}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('color',new T.Float32BufferAttribute(shades,3));geo.setIndex(index);geo.computeVertexNormals();part(group,geo,'#ffffff',[0,0,0]);
}
/** 组装站立的冬日小蛙，将季节配件留在额顶和肩侧。 */
export function makeToy(toy:Toy):T.Mesh {
  if(toy.kind!=='santa'&&toy.kind!=='bunny'&&toy.kind!=='deer')return familyMesh(toy.kind,toy.color);
  const group=new T.Group(),outfit=new T.Group(),fabric=COLORS[toy.color].hex;
  const skin={santa:'#f0be4d',deer:'#e6b44e',bunny:'#f0ce73',plain:fabric}[toy.kind];
  const belly={santa:'#f5d697',deer:'#f1cd89',bunny:'#f6e3b4',plain:'#f4ddaa'}[toy.kind];
  const mitten='#806940',foot='#75603b';winterBody(group,skin,belly);
  for(const side of [-1,1]){
    // 眼睛贴合头部表面，轻微朝外，侧面只露出细小的绿色眼缘。
    const eye=new T.Group();eye.position.set(side*.110,1.105,.175);eye.rotation.y=side*.53;group.add(eye);
    oval(eye,'#b5c775',[0,0,0],[.046,.047,.023]);
    oval(eye,'#729451',[0,.001,.008],[.0405,.042,.02]);
    oval(eye,'#24251c',[0,-.001,.024],[.025,.027,.009]);
    oval(eye,'#eeeace',[-.006,.009,.032],[.004,.004,.002]);
    // 手臂从肩侧自然落下，内折到肚皮前；掌心与指尖逐渐变深。
    limb(group,[[side*.155,.875,-.041],[side*.217,.823,-.037],[side*.268,.736,.018],[side*.295,.641,.116],[side*.267,.607,.217],[side*.204,.584,.286],[side*.153,.586,.314]],[.022,.067,.082,.081,.071,.055,.046],skin,mitten);
    oval(group,mitten,[side*.147,.586,.315],[.055,.05,.027]).rotation.y=side*.37;
    for(let i=0;i<4;i++){
      const y=.549+i*.021;const reach=i===0?.104:i===3?.112:.085;
      limb(group,[[side*.158,y+.005,.305],[side*.131,y,.318],[side*reach,y+.001,.324],[side*(reach-.008),y+.006,.321]],[.017,.016,.013,.003],mitten,mitten);
    }
    limb(group,[[side*.142,.394,-.035],[side*.177,.294,-.039],[side*.192,.198,-.034],[side*.193,.097,-.012],[side*.203,.053,.023]],[.074,.104,.086,.048,.043],skin,foot);
    oval(group,foot,[side*.202,.046,.076],[.085,.042,.133]);
    for(let i=0;i<3;i++)oval(group,foot,[side*(.151+i*.049),.038,.161-(i===1?0:.015)],[.032,.028,.070]);
  }
  line(group,'#76603a',[[-.067,1.044,.210],[-.040,1.040,.224],[0,1.039,.230],[.041,1.040,.224],[.068,1.046,.210]],.0045);
  // 斜系小领结留出完整的颈背曲线，暖色服饰只点缀身体。
  const bow=new T.Group();bow.position.set(-.152,.841,.133);bow.rotation.z=.17;bow.rotation.y=-.35;outfit.add(bow);
  oval(bow,fabric,[-.039,.002,0],[.05,.032,.016]).rotation.z=-.22;oval(bow,fabric,[.038,.004,0],[.049,.032,.016]).rotation.z=.25;
  oval(bow,CREAM,[0,0,.011],[.018,.019,.014]);
  oval(bow,fabric,[-.014,-.049,.016],[.022,.046,.012]).rotation.z=-.21;
  // 帽饰以独立分组安装，四款共用同一个连贯的站姿。
  const hat=new T.Group();hat.scale.setScalar(.65);hat.position.set(-.017,.548,.052);outfit.add(hat);
  if(toy.kind==='santa'){
    const cap=new T.Group();cap.position.set(-.022,.991,-.027);cap.rotation.z=.2;hat.add(cap);
    profile(cap,fabric,[[.002,0],[.263,0],[.251,.085],[.191,.204],[.116,.286],[.051,.316],[.002,.319]],[0,0,0],32);
    oval(cap,fabric,[.089,.255,0],[.118,.084,.089]).rotation.z=-.48;
    oval(cap,CREAM,[.187,.206,0],[.077,.078,.073]);oval(cap,CREAM,[0,.009,0],[.278,.057,.236]);
    for(let i=0;i<20;i++){const a=i*Math.PI/10;oval(cap,CREAM,[.248*Math.sin(a),.015,.203*Math.cos(a)],[.041,.048,.041]);}
  }else if(toy.kind==='deer'){
    for(const side of [-1,1]){
      line(hat,'#815c40',[[side*.174,.976,-.046],[side*.222,1.137,-.064],[side*.233,1.30,-.057]],.035);
      line(hat,'#815c40',[[side*.219,1.128,-.064],[side*.325,1.189,-.07],[side*.356,1.257,-.06]],.027);
      oval(hat,'#815c40',[side*.233,1.30,-.057],[.035,.035,.035]);
      oval(hat,'#815c40',[side*.356,1.257,-.06],[.027,.027,.027]);
      oval(hat,fabric,[side*.308,.987,-.018],[.129,.055,.066]).rotation.z=side*.5;
      oval(hat,'#ead1a7',[side*.319,.992,.029],[.075,.028,.025]).rotation.z=side*.5;
    }

  }else if(toy.kind==='bunny'){
    oval(hat,fabric,[0,.996,-.032],[.248,.057,.194]);
    for(const side of [-1,1]){
      const ear=new T.Group();ear.position.set(side*.136,1.011,-.038);ear.rotation.z=-side*.22;hat.add(ear);
      oval(ear,fabric,[0,.14,0],[.092,.222,.073]);oval(ear,'#e7aaa3',[0,.153,.055],[.047,.151,.026]);
    }

  }
  const body=fuse(group,WINTER_SURFACES[0]),cloth=fuse(outfit,WINTER_SURFACES[1]);
  const geometry=mergeGeometries([body.geometry,cloth.geometry],true)!;
  body.geometry.dispose();cloth.geometry.dispose();
  const clean=finishIndexedSurface(geometry);geometry.dispose();return new T.Mesh(clean,WINTER_SURFACES);
}
export interface SitePoint {x:number;y:number;z:number;angle:number;size:number}
/** 按结构计算所有枝位，切换树形时奶蛙仍保留原枝位。 */
export function positions(shape:number):SitePoint[]{
  const result:SitePoint[]=[];
  const counts=[8,5,3,1], heights=[.82,1.86,2.87,3.85], radii=[1.62,1.18,.72,0];
  counts.forEach((count,level)=>{
    for(let i=0;i<count;i++){
      if(shape>=HOLLY){result.push(atelierSeat(shape,level,i));continue;}
      if(shape===ORBIT_SHAPE){
        const t=[.018,.278,.548,.782][level]+i/(5.35*count);
        const p=orbitPoint(t),angle=Math.atan2(p.x,p.z);
        result.push({x:p.x,y:p.y+.024,z:p.z,angle,size:[.94,.90,.81,.76][level]});continue;
      }
      const angle=2*Math.PI*i/count+[.02,.53,-.18,.08][level]+(shape===1?level*.75:0);
      const radius=radii[level]*(shape===2?1.22:1);
      result.push({x:radius*Math.sin(angle),y:heights[level]*(shape===2?.91:1)+(shape===1&&count>1?.24*Math.sin(angle):0),z:radius*Math.cos(angle),angle,size:[1.06,1.01,.94,.89][level]});
    }
  });return result;
}
/** 用圆润的松枝、金珠灯串和雪粉组成手作树冠。 */
export function makeTree(shape:number):T.Group {
  if(shape>=HOLLY)return atelierTree(shape);
  if(shape===ORBIT_SHAPE)return orbitTree();
  const assembly=new T.Group();const broad=shape===2?1.22:1, tall=shape===2?.91:1;
  const tiers=[{r:1.90,h:.61,n:18},{r:1.46,h:1.63,n:15},{r:1.015,h:2.64,n:12},{r:.56,h:3.52,n:9}];
  for(const [j,tier] of tiers.entries()){
    const group=new T.Group();
    const r=tier.r*broad,h=(tier.h-.12)*tall;
    profile(group,['#20392b','#27452f','#2f5038','#385842'][j],[[.001,-.10],[r*.78,-.10],[r*.91,.01],[r*.82,.22],[r*.45,.65],[.01,1.12]],[0,h,0]);
    for(let i=0;i<tier.n;i++){
      const a=i/tier.n*2*Math.PI+j*.37;
      const leaf=new T.Group();group.add(leaf);leaf.rotation.y=a;
      if(shape===1)leaf.position.y=.24*Math.sin(a);
      const colors=['#35543d','#416449','#2a4937','#4c6d4d'];
      const bough=oval(leaf,colors[(i+j)%4],[0,h+.23,r*.732],[r*.207,.236,r*.327]);bough.rotation.x=.42;
      const tip=oval(leaf,colors[(i+j)%4],[0,h+.096,r*.927],[r*.119,.122,r*.192]);tip.rotation.x=.35;
      line(leaf,'#557456',[[0,h+.32,r*.79],[0,h+.258,r*.922],[0,h+.183,r*1.048]],.012);
      if((i+j)%3===1) oval(leaf,'#efecda',[-.019,h+.269,r*.94],[r*.068,.035,r*.094]).rotation.x=.39;
    }
    const points:Point[]=[];
    for(let k=0;k<=144;k++){const a=k/144*Math.PI*2;points.push([Math.sin(a)*r*.983,h+.115+.106*Math.cos(a*(j+4)+.42),Math.cos(a)*r*.983]);}
    line(group,'#c29953',points,.014);
    for(let i=0;i<30-j*5;i++){
      const a=2*Math.PI*i/(30-j*5);const y=h+.115+.106*Math.cos(a*(j+4)+.42);const rr=r*.99;
      oval(group,i%4===0?'#c25043':i%3===0?'#f8db93':GOLD,[Math.sin(a)*rr,y-.025,Math.cos(a)*rr],i%4===0?[.09,.102,.09]:[.041,.046,.041]);
    }
    const mesh=fuse(group);mesh.userData.level=j;assembly.add(mesh);
  }
  if(shape===1){
    const group=new T.Group();
    const spiral:Point[]=[];
    for(let i=0;i<=120;i++){const t=i/120,a=t*Math.PI*5.6+.4,r=(1-t)*1.75+.31;spiral.push([r*Math.sin(a),.51+t*3.39,r*Math.cos(a)]);}
    line(group,'#a52b36',spiral,.039);
    spiral.forEach((p,i)=>{if(i%5===0)oval(group,GOLD,p,[.048,.052,.048]);});
    const ribbon=fuse(group);ribbon.userData.ribbon=true;
    ribbon.userData.originalY=Float32Array.from(ribbon.geometry.getAttribute('position').array).filter((_,i)=>i%3===1);
    assembly.add(ribbon);
  }
  const group=new T.Group();
  const top=5.17-(shape===2?.32:0);
  profile(group,GOLD,[[0,0],[.034,0],[.034,.36],[0,.36]],[0,top-.17,-.14],12);
  const topper=star(group,[0,top+.33,-.14],.405);topper.rotation.z=-.095;topper.rotation.y=-.11;
  const cap=fuse(group);cap.userData.level=4;assembly.add(cap);
  return assembly;
}
/** 为雪地礼盒卷出丝带和蝴蝶结。 */
function gift(parent:T.Object3D,pos:Point,size:Point,body:string,ribbon:string,angle:number):void {
  const g=new T.Group();g.position.set(...pos);g.rotation.y=angle;parent.add(g);
  const [w,h,d]=size;
  part(g,BOX,body,[0,h/2,0],size);
  part(g,BOX,body,[0,h*.88,0],[w*1.05,h*.26,d*1.05]);
  part(g,BOX,ribbon,[0,h*.52,0],[w*.18,h*1.04,d*1.065]);
  part(g,BOX,ribbon,[0,h*.52,0],[w*1.063,h*1.045,d*.18]);
  for(const side of [-1,1])line(g,ribbon,[[0,h+.012,0],[side*w*.16,h+.14,-.015],[side*w*.29,h+.095,0],[side*w*.16,h+.041,.025],[0,h+.025,0]],.028);
}
/** 塑造带金属镶边的木底座，在树脚放上手作礼盒。 */
export function makeBase(shape:number):T.Mesh|T.Group {
  if(shape>=HOLLY)return atelierBase(shape);
  if(shape===ORBIT_SHAPE)return orbitBase();
  const group=new T.Group(), r=shape===2?2.7:2.38;
  profile(group,'#652732',[[0,-.22],[r*.93,-.22],[r*.987,-.167],[r,-.09],[r,.045],[r*.97,.1],[0,.1]],[0,0,0],96);
  profile(group,'#c2936b',[[r*.998,-.105],[r*1.001,-.095],[r*1.001,-.067],[r*.998,-.066]],[0,0,0],96);
  profile(group,'#823b44',[[0,.045],[r*.97,.045],[r*.999,.09],[r,.15],[r*.981,.205],[r*.89,.24],[0,.24]],[0,0,0],96);
  profile(group,'#79593f',[[.32,.22],[.33,.6],[.25,.86]],[0,0,0],32);
  gift(group,[-1.54*(r/2.38),.228,1.07],[.62,.48,.49],'#bd4840','#ead19b',-.28);
  gift(group,[-1.72*(r/2.38),.225,.62],[.42,.62,.39],'#f1dab1','#638571',.19);
  gift(group,[1.37*(r/2.38),.227,1.28],[.53,.33,.47],'#e6cda4','#ac443d',.32);
  for(let i=0;i<9;i++){const a=i*1.93;oval(group,'#faf6e8',[Math.sin(a)*(r-.23),.224,Math.cos(a)*(r-.21)],[.094+i%3*.045,.042,.071]);}
  return fuse(group);
}
