import {shapeFromOutline} from './contour';
import * as T from 'three/webgpu';
import {attribute,color as nodeColor,float,fwidth,mix,mx_noise_float,normalView,positionViewDirection,vec3} from 'three/tsl';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finishIndexedSurface} from './mesh-finish';
import {readFigure} from './mesh-library';
import {Sculpt,type Vec} from './sculpt';
import {COLORS,DEFAULT_COLORS,type FamilyKind} from './state';

type Finish='body'|'glaze'|'eye'|'hair'|'metal'|'light';
type Pigment=(x:number,y:number,z:number,base:T.Color)=>number;
const BALL=new T.SphereGeometry(1,32,22);
// 麻薯肤面用宽而弱的介质反射，眼珠与金属挂饰单独着色。
export const RUBBER_FINISH={
  vertexColors:true,metalness:0,roughness:.59,ior:1.37,specularIntensity:.52
} as const;
const SKIN=new T.MeshSSSNodeMaterial(RUBBER_FINISH);
const MOULD_COORDINATES=attribute('mouldPosition','vec3').mul(160);
const PIXEL_FOOTPRINT=fwidth(MOULD_COORDINATES).length();
const GRAIN_WEIGHT=float(1).sub(PIXEL_FOOTPRINT.smoothstep(.35,1.15));
// 细纹只调制粗糙度，远景对亚像素细纹作低通，回弹时沿用静止时的材质坐标。
SKIN.roughnessNode=float(RUBBER_FINISH.roughness)
  .add(attribute('padFinish','float').mul(.08))
  .add(mx_noise_float(MOULD_COORDINATES).mul(.016).mul(GRAIN_WEIGHT));
SKIN.aoNode=attribute('surfaceAO','float');
// 保留软胶在阴面散射的暖色，避免饱和黄色在耳后和腹底变成灰绿。
SKIN.emissiveNode=attribute('color','vec3').mul(vec3(.115,.068,.038));
SKIN.thicknessColorNode=attribute('color','vec3').mul(vec3(1,.77,.60)).mul(attribute('softLight','float'));
SKIN.thicknessAttenuationNode=float(.19);SKIN.thicknessScaleNode=float(1.48);SKIN.thicknessPowerNode=float(2.9);SKIN.thicknessDistortionNode=float(.34);
const PLAIN_SKIN=SKIN.clone();
PLAIN_SKIN.vertexColors=false;
// 对逐顶点插值的连续距离在片元内求印色边缘，放大后腹部图案仍然平整。
const PRINT_DISTANCE=attribute('inkDistance','float');
const INK_EDGE=float(.46).add(fwidth(PRINT_DISTANCE).min(.04));
const INK_MASK=float(1).sub(PRINT_DISTANCE.smoothstep(float(1).sub(INK_EDGE),float(1).add(INK_EDGE))).mul(.91);
PLAIN_SKIN.colorNode=mix(attribute('color','vec3'),nodeColor('#f6e1b9'),INK_MASK);
const SUN_SKIN=SKIN.clone();SUN_SKIN.emissiveNode=nodeColor('#ffc467').mul(float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2.5).mul(1.45));
const SURFACES:Record<Finish,T.Material>={
  body:SKIN,
  glaze:new T.MeshPhysicalMaterial({vertexColors:true,roughness:.33,clearcoat:.28,clearcoatRoughness:.22}),
  eye:new T.MeshPhysicalMaterial({vertexColors:true,roughness:.20,ior:1.48,clearcoat:0,specularIntensity:.91}),
  hair:new T.MeshPhysicalMaterial({vertexColors:true,roughness:.33,clearcoat:.23,clearcoatRoughness:.22}),
  metal:new T.MeshPhysicalMaterial({vertexColors:true,metalness:.66,roughness:.29}),
  light:new T.MeshPhysicalMaterial({vertexColors:true,emissive:'#ffbc53',emissiveIntensity:.62,roughness:.34})
};
const FINISHES=Object.keys(SURFACES) as Finish[];
const MATERIAL_LIST=FINISHES.map(id=>SURFACES[id]);
const PLAIN_MATERIALS=MATERIAL_LIST.map(mat=>mat===SKIN?PLAIN_SKIN:mat);
const SUN_MATERIALS=MATERIAL_LIST.map(mat=>mat===SKIN?SUN_SKIN:mat);
const BLACK='#24231d',PINK='#f3b4ac',CREAM='#fff0ce',GOLD='#eac369';
const NATURAL:Record<FamilyKind,string>={
  plain:'#f9cd66',baby:'#ffdc74',egg:'#f5ce85',mouse:'#f0d64d',pink:'#e57e9a',dog:'#f3c351',bean:'#f6e06c',swirl:'#f6c478',milk:'#efd28a',
  rooster:'#f3d26b',sigma:'#e4ad35',cat:'#f7df79',fish:'#f2ce61',lop:'#f4e9dd',sun:'#e5bf69',angel:'#edc36c',hopper:'#e7bf76'
};
const S=T.MathUtils.smoothstep;
interface Layer{geo:T.BufferGeometry;matrix:T.Matrix4;finish:Finish;color:string;weight:number;paint?:Pigment}
interface Template{geo:T.BufferGeometry;natural:string;weight:Float32Array}
/** 以正面椭圆遮罩在连续肤面上绘制奶油色肚皮。 */
function tummy(cx:number,cy:number,w:number,h:number,z0:number,cream:string):Pigment{
  const patch=new T.Color(cream);
  return (x,y,z,col)=>{const e=((x-cx)/w)**2+((y-cy)/h)**2,blend=(1-S(e,.76,1.14))*S(z,z0,z0+.065);col.lerp(patch,blend*.9);return 1-blend*.76;};
}
/** 独立保存各部位的材质、颜料权重与变换，最终合并成可拾取的一只模型。 */
class Figure{
  readonly field:Sculpt;
  readonly layers:Layer[]=[];
  paint:Pigment=()=>1;
  accents:Pigment=()=>1;
  /** 为独立角色选择适合五官尺寸的采样精度。 */
  constructor(readonly kind:FamilyKind,detail=false){this.field=new Sculpt(kind==='plain',kind==='fish'?192:kind==='milk'&&detail?152:detail&&kind!=='plain'?112:undefined);}
  /** 将局部网格加入模型，颜色与材质分别记录。 */
  add(geo:T.BufferGeometry,color:string,pos:Vec=[0,0,0],scale:Vec=[1,1,1],rot:Vec=[0,0,0],finish:Finish='body',weight=0,paint?:Pigment):void{
    const matrix=new T.Matrix4().compose(new T.Vector3(...pos),new T.Quaternion().setFromEuler(new T.Euler(...rot)),new T.Vector3(...scale));
    this.layers.push({geo,color,matrix,finish,weight,paint});
  }
  /** 生成眼珠、指节等保留清晰边缘的小零件。 */
  ball(color:string,pos:Vec,scale:Vec,rot:Vec=[0,0,0],finish:Finish='body',weight=0):void{this.add(BALL,color,pos,scale,rot,finish,weight);}
  /** 沿非均匀截面的曲线形成羽毛、手指、发束等软尖细节。 */
  strand(points:Vec[],radii:number[],color:string,finish:Finish='body',weight=0,flatten=1):void{
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'catmullrom',.45);
    const steps=Math.max(14,(points.length-1)*7),sides=12,frames=curve.computeFrenetFrames(steps,false);
    const pos:number[]=[],idx:number[]=[];
    const widths=new T.CatmullRomCurve3(radii.map((r,i)=>new T.Vector3(i,r,0)),false,'catmullrom',.33);
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=curve.getPointAt(t),r=Math.max(.00045,widths.getPoint(t).y);
      for(let j=0;j<sides;j++){
        const a=j*2*Math.PI/sides,pt=p.clone().addScaledVector(frames.normals[i],r*Math.cos(a)).addScaledVector(frames.binormals[i],r*Math.sin(a)*flatten);
        pos.push(pt.x,pt.y,pt.z);if(i===steps)continue;
        const n=i*sides+j,m=i*sides+(j+1)%sides;idx.push(n,m,n+sides,m,m+sides,n+sides);
      }
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();this.add(geo,color,[0,0,0],[1,1,1],[0,0,0],finish,weight);
  }
  /** 将眼睑底缘、虹膜和角膜高光贴在真实头部曲面上。 */
  eyes(y:number,x:number,r:number,options:{iris?:string;closed?:boolean;look?:number;tilt?:number}={}):void{
    for(const side of [-1,1]){
      const cx=side*x,z=this.field.front(cx,y);
      if(options.closed){
        const pts:Vec[]=[[-.88,.02],[-.43,.32],[.12,.42],[.54,.30],[.9,0]].map(([u,v])=>[cx+u*r,y+v*r,this.field.front(cx+u*r,y+v*r)+.006]);
        this.strand(pts,[.001,r*.14,r*.16,r*.11,.001],this.kind==='sun'?'#ae783b':BLACK,'eye');continue;
      }
      const step=.009,normal=new T.Vector3(-(this.field.front(cx+step,y)-this.field.front(cx-step,y))/(2*step),-(this.field.front(cx,y+step)-this.field.front(cx,y-step))/(2*step),1).normalize();
      const rotation=new T.Euler().setFromRotationMatrix(new T.Matrix4().lookAt(normal,new T.Vector3(),new T.Vector3(0,1,0)));
      const rot:Vec=[rotation.x,rotation.y,rotation.z];
      // 虹膜和瞳孔画在同一块凸面角膜内，避免多层球壳在斜视时遮挡瞳孔。
      const positions:number[]=[],shades:number[]=[],indices:number[]=[],segments=72,rings=32;
      const iris=new T.Color(options.iris??'#a9c684'),golden=new T.Color('#c9cc87');
      const dark=new T.Color('#151b17'),rim=new T.Color('#aaca8f'),tint=new T.Color();

      const tangent=new T.Vector3(),eyeOrigin=new T.Vector3(cx,y,z);
      /** 沿脸部法线找入皮位置，眼缘与实际头型相接。 */
      const seat=(lx:number,ly:number):number=>{
        tangent.set(lx,ly,0).applyEuler(rotation).add(eyeOrigin);
        let lo=-r*.95,hi=r*.32;
        for(let i=0;i<9;i++){
          const h=(lo+hi)*.5;
          if(this.field.density(tangent.x+normal.x*h,tangent.y+normal.y*h,tangent.z+normal.z*h)>0)lo=h;
          else hi=h;
        }
        return (lo+hi)*.5;
      };
      // 每一圈共用首尾顶点和中心点，角膜反光能平滑穿过接缝。
      positions.push(0,0,seat(0,0)+.185*r);shades.push(dark.r,dark.g,dark.b);
      for(let row=1;row<=rings;row++)for(let j=0;j<segments;j++){
        const radius=row/rings,theta=j/segments*Math.PI*2,u=radius*Math.cos(theta),v=radius*Math.sin(theta);
        const lx=u*r*(this.kind==='sigma'?.90:1),ly=v*r*(this.kind==='sigma'?1.37:1.035);
        const dome=.185*Math.pow(Math.max(0,1-radius*radius),.72)-.007*S(radius,.92,1);
        positions.push(lx,ly,seat(lx,ly)+r*dome);
        const pupilX=(options.look??.04)+.026,ir=Math.hypot(u-pupilX,v);
        tint.copy(iris).lerp(golden,.35*(1-v)/2+.046*Math.sin(theta*21+radius*2)*S(ir,.48,.8));
        tint.lerp(dark,1-S(ir,.57,.635));
        tint.lerp(rim,S(radius,.83,1)*.74);
        shades.push(tint.r,tint.g,tint.b);
        const current=1+(row-1)*segments+j,next=1+(row-1)*segments+(j+1)%segments;
        if(row===1)indices.push(0,current,next);
        else indices.push(current-segments,current,next-segments,next-segments,current,next);
      }
      const lens=new T.BufferGeometry();lens.setIndex(indices);lens.setAttribute('position',new T.Float32BufferAttribute(positions,3));lens.setAttribute('color',new T.Float32BufferAttribute(shades,3));lens.computeVertexNormals();
      this.add(lens,'#ffffff',[cx,y,z],[1,1,1],rot,'eye');

    }
  }
  /** 在脸部切向面绘制薄唇或有口腔、舌尖和牙齿的笑容。 */
  mouth(y:number,w:number,h=0,teeth=false):void{
    if(!h&&(this.kind==='bean'||this.kind==='egg'||this.kind==='hopper')){
      // 小体量形态的唇缝接近平直，中段较厚，两端在头部曲面内自然收尖。
      const curve=this.kind==='bean'?.045:this.kind==='egg'?.07:.10;
      const radius=this.kind==='bean'?.008:this.kind==='egg'?.0085:.0065;
      const points:Vec[]=[-1,-.70,-.20,.30,.75,1].map(u=>{
        const yy=y+curve*w*(u*u-.6);return [u*w,yy,this.field.front(u*w,yy)+.0028];
      });
      this.strand(points,[.0006,radius*.75,radius,radius*.93,radius*.57,.0006],'#92663d','body',0,.69);return;
    }
    if(!h){
      const p:Vec[]=[[-1,.12],[-.55,-.05],[0,-.13],[.58,-.055],[1,.14]].map(([u,v])=>[u*w,y+v*w,this.field.front(u*w,y+v*w)+.005]);
      this.strand(p,[.001,.0055,.006,.0045,.0008],'#79583c');return;
    }
    const vertices:number[]=[],indices:number[]=[],cols=30,rows=12;
    const colors:number[]=[],upper=new T.Color('#482a26'),tongue=new T.Color('#cb7977'),tooth=new T.Color('#fff1cf'),tint=new T.Color();
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const u=i/cols*2-1,v=j/rows,edge=Math.pow(Math.max(.00001,1-u*u),.64);
      const yy=y+.2*h*u*u-h*edge*v+(this.kind==='milk'?.005*u:0),xx=w*u-(this.kind==='milk'?.015:0),zz=this.field.front(xx,yy)+.0045+.003*Math.sin(Math.PI*v);
      vertices.push(xx,yy,zz);tint.copy(upper).lerp(tongue,S(v,.72+.08*u*u,.83+.08*u*u));
      if(this.kind==='milk')tint.set('#875044').lerp(tongue,S(v,.22+.15*u*u,.68)).lerp(new T.Color('#f3b5a0'),.22*v);
      if(teeth){
        // 上齿沿笑弧排布，齿缘的浅缺口和口腔深色在侧视时跟随嘴面。
        const edge=.13+.10*(1-u*u)+.027*Math.cos(u*Math.PI*5);
        tint.set('#271812').lerp(tongue,S(v,.76+.05*u*u,.89)).lerp(tooth,1-S(v,edge,edge+.045));
      }
      colors.push(tint.r,tint.g,tint.b);if(i<cols&&j<rows){const n=j*(cols+1)+i;indices.push(n,n+cols+1,n+1,n+1,n+cols+1,n+cols+2);}
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();this.add(geo,'#ffffff',[0,0,0],[1,1,1],[0,0,0],'glaze');
  }
  /** 曲面茶碗、内凹耳廓等旋转体使用顺序剖面封口。 */
  lathe(profile:number[][],color:string,pos:Vec,scale:Vec,rot:Vec,finish:Finish):void{
    this.add(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),60),color,pos,scale,rot,finish);
  }
  /** 提取肤面与各饰件，将相同材质相邻的组归并为一次绘制。 */
  finish():Template{
    this.add(this.field.geometry(this.kind==='milk'),NATURAL[this.kind],[0,0,0],[1,1,1],[0,0,0],'body',1,this.paint);
    const chunks:T.BufferGeometry[]=[],ranges:{start:number;count:number;materialIndex:number}[]=[];
    const weights:number[]=[];let cursor=0;
    for(const finish of FINISHES){
      const start=cursor;
      for(const layer of this.layers.filter(l=>l.finish===finish)){
        const geo=layer.geo.clone().applyMatrix4(layer.matrix);
        if(!geo.index)geo.setIndex(Array.from({length:geo.getAttribute('position').count},(_,i)=>i));
        const pos=geo.getAttribute('position'),ao=geo.getAttribute('aoBake'),region=geo.getAttribute('region'),prev=geo.getAttribute('color');
        const ink=this.kind==='plain'?new Float32Array(pos.count).fill(4):null;
        const paintBody=Boolean(region&&layer.paint===this.paint);
        const colors=new Float32Array(pos.count*3),pads=new Float32Array(pos.count),base=new T.Color(layer.color),tint=new T.Color();
        for(let i=0;i<pos.count;i++){
          tint.copy(base);const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
          if(this.kind==='swirl'&&ao&&paintBody&&y>.13&&y<.79){
            // 相邻卷层的交界沿同一条真实螺旋前进，承光面与沟底有独立的可见度。
            const phase=(y-.114)*3.20/.685-.43+Math.atan2(z/.92,x)/(2*Math.PI);
            const gap=phase-Math.floor(phase)-.50,crease=Math.exp(-((gap/.145)**2))*S(Math.hypot(x,z),.07,.19);
            ao.setX(i,ao.getX(i)*(1-.62*crease));
          }
          if(ink&&paintBody){
            const angle=Math.atan2(x/.315,(z+.005)/.332);
            ink[i]=(angle/1.20)**2+((y-.698)/.215)**2;
          }
          let w=layer.paint?layer.paint(x,y,z,tint):layer.weight;
          if(region){const influence=region.getX(i);tint.lerp(base,1-influence);w=1-(1-w)*influence;w*=this.accents(x,y,z,tint);}
          // 手掌与脚趾略收光；在原色层建立遮罩，换成深色时仍保留同一表面性质。
          if(this.kind==='plain'&&finish==='body')pads[i]=1-S(tint.g,.16,.45);
          if(prev)tint.multiply(new T.Color(prev.getX(i),prev.getY(i),prev.getZ(i)));
          tint.toArray(colors,i*3);weights.push(w);
        }
        const thickness=geo.getAttribute('softLight')??new T.BufferAttribute(new Float32Array(pos.count).fill(layer.finish==='body'?.7:0),1);
        for(const key of Object.keys(geo.attributes))if(!['position','normal','softLight'].includes(key))geo.deleteAttribute(key);
        geo.setAttribute('softLight',thickness);geo.setAttribute('padFinish',new T.BufferAttribute(pads,1));
        if(ink)geo.setAttribute('inkDistance',new T.BufferAttribute(ink,1));
        geo.setAttribute('surfaceAO',ao??new T.BufferAttribute(new Float32Array(pos.count).fill(1),1));
        geo.setAttribute('color',new T.BufferAttribute(colors,3));cursor+=geo.index!.count;chunks.push(geo);
      }
      if(cursor>start)ranges.push({start,count:cursor-start,materialIndex:FINISHES.indexOf(finish)});
    }
    const geo=mergeGeometries(chunks)!;for(const g of chunks)g.dispose();
    for(const range of ranges)geo.addGroup(range.start,range.count,range.materialIndex);
    if(this.kind==='plain'){
      const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal');
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        const radius=.923+.077*S(y,.85,1.12),rSlope=y>.85&&y<1.12?.077*6*(y-.85)*(1.12-y)/(.27**3):0;
        const leg=1-S(y,.12,.51),slope=y>.12&&y<.51?-6*(y-.12)*(.51-y)/(.39**3):0;
        // 两腿之间连续过渡前后错步，腿根正中的三角面也有一致的切线。
        const step=-.061+.082*S(x,-.088,.088);
        const stepSlope=Math.abs(x)<.088?.082*6*(x+.088)*(.088-x)/(.176**3):0;
        pos.setXYZ(i,x*radius,y,z*radius+step*leg);
        const nz=normal.getZ(i)/radius,nx=(normal.getX(i)-nz*stepSlope*leg)/radius,ny=normal.getY(i)-nx*x*rSlope-nz*(z*rSlope+step*slope);
        const len=Math.hypot(nx,ny,nz)||1;normal.setXYZ(i,nx/len,ny/len,nz/len);
      }
    }
    if(this.kind==='dog'){
      // 口腔向内收，唇缘留下圆弧，牙床和舌尖仍贴着同一张脸。
      const mouthPos=geo.getAttribute('position'),mouthNormal=geo.getAttribute('normal');
      for(let i=0;i<mouthPos.count;i++){
        const x=mouthPos.getX(i),y=mouthPos.getY(i),z=mouthPos.getZ(i),u=x/.184;
        if(Math.abs(u)>=1||y<.77||y>.99||z<.26)continue;
        const h=.167*(1-u*u)**.64,v=(.951+.0334*u*u-y)/h;
        if(v<=0||v>=1)continue;
        const front=this.field.front(x,y),fade=S(z,front-.065,front-.008);
        const arc=Math.sin(Math.PI*v),depth=.052*(1-u*u)*arc*arc*fade;
        mouthPos.setZ(i,z-depth);
        const nx=mouthNormal.getX(i),ny=mouthNormal.getY(i),nz=mouthNormal.getZ(i);
        const dv=(.0668*u/.184)/h+v*1.28*u/(.184*(1-u*u));
        const ddx=.052*fade*(-2*u/.184*arc*arc+(1-u*u)*Math.PI*Math.sin(2*Math.PI*v)*dv);
        const ddy=-.052*fade*(1-u*u)*Math.PI*Math.sin(2*Math.PI*v)/h;
        const n=new T.Vector3(nx+nz*ddx,ny+nz*ddy,nz).normalize();mouthNormal.setXYZ(i,n.x,n.y,n.z);
      }
      // 四足向前而头朝观众转，颈部扭转由胸口渐入，脸上的细节共用同一变换。
      const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal');
      for(let i=0;i<pos.count;i++){
        const y=pos.getY(i),x=pos.getX(i),z=pos.getZ(i)-.239,t=T.MathUtils.clamp((y-.62)/.29,0,1);
        const front=T.MathUtils.clamp((z+.26)/.21,0,1),neck=t*t*(3-2*t),mask=front*front*(3-2*front);
        const a=-.57*neck*mask,ay=-.57*6*t*(1-t)*mask/.29,az=-.57*neck*6*front*(1-front)/.21,cs=Math.cos(a),sn=Math.sin(a);
        const xx=cs*x+sn*z,zz=cs*z-sn*x;
        // 扭转局限在前胸以上，后躯和尾巴保留原曲线。法线使用同一变换的逆转置。
        const lx=normal.getX(i),lz=normal.getZ(i),factor=(z*lx-x*lz)/(1-az*x);
        const nzLocal=lz-az*factor,nx=cs*lx+sn*nzLocal,nz=cs*nzLocal-sn*lx;
        const ny=normal.getY(i)-ay*factor,len=Math.hypot(nx,ny,nz);
        pos.setXYZ(i,xx,y,zz+.239);normal.setXYZ(i,nx/len,ny/len,nz/len);
      }
    }
    if(this.kind==='milk'){
      // 保持头发、角膜与碗的真实截面，缩短胯部以下的跨步比例。
      const pos=geo.getAttribute('position'),n=geo.getAttribute('normal');
      for(let i=0;i<pos.count;i++){
        const y=pos.getY(i),fold=Math.max(0,.72-y),t=S(fold,0,.12);
        const derivative=1-.19*t-.19*fold*(fold<.12?6*(fold/.12)*(1-fold/.12)/.12:0);
        pos.setY(i,y+.19*fold*t);
        const v=new T.Vector3(n.getX(i),n.getY(i)/derivative,n.getZ(i)).normalize();n.setXYZ(i,v.x,v.y,v.z);
      }
    }else shapeFromOutline(geo,this.kind);
    geo.setAttribute('dyeWeight',new T.Float32BufferAttribute(weights,1));
    const clean=finishIndexedSurface(geo),weight=clean.getAttribute('dyeWeight').array as Float32Array;
    clean.deleteAttribute('dyeWeight');geo.dispose();return {geo:clean,natural:NATURAL[this.kind],weight};
  }
}
/** 原味、奶粉和飞行角色共同使用的连续梨形躯干。 */
function pear(f:Figure,wide=1):void{
  const s=f.field;s.blob([0,.595,-.022],[.326*wide,.352,.282],.09,.13);s.blob([0,.852,-.008],[.22*wide,.30,.186],.12,.15);
  s.blob([0,1.076,.06],[.175,.178,.155],.115);s.blob([0,1.046,.167],[.129,.064,.077],.046);
  f.paint=tummy(0,.61,.265*wide,.212,.112,'#f6dfaa');
}
/** 绘制自然内收的三指或四指手掌，指尖沿掌面张开。 */
function fingertips(f:Figure,at:Vec,side:number,direction:'in'|'up'|'down',color:string,scale=1):void{
  const [x,y,z]=at;
  f.ball(color,at,[.043*scale,.049*scale,.028*scale],[0,side*.25,0],'body',.22);
  for(let i=0;i<4;i++){
    const off=(i-1.5)*.018*scale,len=(.049+.018*Math.sin((i+.2)*.85))*scale;
    const p:Vec[] = direction==='in'?[[x,y+off,z],[x-side*len*.47,y+off,z+.009],[x-side*len,y+off+.005,z+.011]]:
      [[x+off,y,z],[x+off*1.12,y+(direction==='up'?1:-1)*len*.56,z+.006],[x+off*1.21,y+(direction==='up'?1:-1)*len,z+.005]];
    f.strand(p,[.014*scale,.012*scale,.0055*scale],color,'body',.2);
  }
}
/** 两腿与肚子在体素场内相融，脚趾通过圆头脚蹼轻轻分开。 */
function frogLegs(f:Figure,stance=.17,dark=true):void{
  for(const side of [-1,1]){
    f.field.region=0;f.field.limb([[side*stance,.36,-.023],[side*(stance+.016),.245,-.036],[side*(stance+.017),.101,-.011],[side*(stance+.019),.049,.039]],[.105,.09,.049,.042],.06);
    f.field.blob([side*(stance+.019),.051,.085],[.081,.052,.135],.025);
    for(let j=0;j<3;j++)f.field.blob([side*(stance-.032+j*.049),.036,.164-(j===1?0:.014)],[.032,.035,.056],.012);
  }
  const paw=new T.Color(dark?'#816941':'#e5ba89');
  f.accents=(x,y,z,c)=>{const k=(1-S(y,.077,.166))*(dark?.94:.20);c.lerp(paw,k);return 1-k*.87;};
}
/** 用放大的局部距离场雕刻一只手，再缩回腕部，保留分开的圆指与掌根。 */
function classicHand(f:Figure,side:number):void{
  const hand=new Sculpt(),origin:Vec=[side*.18,.64,.149],factor=3.82;
  /** 局部放大后，指尖有足够的网格采样来形成真实的指缝。 */
  function local(x:number,y:number,z:number):Vec{
    return [(side*x-origin[0])*factor,.6+(y-origin[1])*factor,(z-origin[2])*factor];
  }
  hand.limb([local(.121,.871,-.018),local(.194,.853,-.018),local(.249,.799,.003),local(.269,.739,.034),local(.281,.690,.102),local(.266,.655,.187),local(.219,.645,.262),local(.181,.644,.305),local(.150,.643,.329)],
    [.035,.065,.077,.076,.074,.065,.055,.045,.043].map(r=>r*factor),.042);
  hand.blob(local(.144,.641,.329),[.045*factor,.051*factor,.028*factor],.056);
  const fingers=[
    [.609,.086,.608,.078,.608,.061],
    [.634,.080,.633,.066,.633,.053],
    [.659,.079,.660,.070,.661,.053],
    [.678,.106,.687,.101,.687,.089]
  ];
  for(let i=0;i<fingers.length;i++){
    const [rootY,midX,midY,nearX,endY,endX]=fingers[i],thumb=i===3;
    hand.limb([local(.151,rootY,.328),local(.119,(rootY+midY)/2,.343),local(midX,midY,.352),local(nearX,endY,.354),local(endX,endY+.002,.351)],
      (thumb?[.018,.017,.015,.013,.010]:[.016,.0138,.0128,.012,.0105]).map(r=>r*factor),.021);
  }
  const geo=hand.geometry();geo.deleteAttribute('region');
  geo.scale(1/factor,1/factor,1/factor);geo.translate(origin[0],origin[1]-.6/factor,origin[2]);
  // 肩根穿入躯干的部分沿背部法线渐隐，只在腋下保留明确的组织折痕。
  const pos=geo.getAttribute('position'),nrm=geo.getAttribute('normal'),n=new T.Vector3(),skinNormal=new T.Vector3(),d=.012;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const contact=S(f.field.density(x,y,z),-.035,.004)*S(y,.706,.813);
    if(contact<.001)continue;
    skinNormal.set(f.field.density(x-d,y,z)-f.field.density(x+d,y,z),f.field.density(x,y-d,z)-f.field.density(x,y+d,z),f.field.density(x,y,z-d)-f.field.density(x,y,z+d)).normalize();
    n.fromBufferAttribute(nrm,i);
    // 只对朝向一致的外皮做过渡，嵌入躯干的内侧仍保留手臂自身的法线。
    const alignment=n.dot(skinNormal);
    if(alignment>0){n.lerp(skinNormal,contact*S(alignment,0,.55)).normalize();nrm.setXYZ(i,n.x,n.y,n.z);}
  }
  const brown=new T.Color('#85633f');
  f.add(geo,NATURAL.plain,[0,0,0],[1,1,1],[0,0,0],'body',1,(x,y,z,c)=>{
    const progress=(1-S(Math.abs(x)-.38*(z-.30),.087,.212))*S(z,.23,.319);c.lerp(brown,progress*.98);return 1-progress*.9;
  });
}
/** 按完整参考照的头顶、下颌、胸腹和胯底截面校正奶蛙侧影。 */
function classic(f:Figure):void{
  const s=f.field;
  // 中柱向前伸出，前颈在嘴下内收，背线连续过渡到低而宽的胯部。
  s.profile([
    [.365,.037,-.049],[.383,.136,-.151],[.418,.225,-.229],[.477,.282,-.276],
    [.555,.316,-.302],[.658,.315,-.300],[.764,.294,-.272],[.868,.253,-.225],
    [.958,.213,-.168],[1.026,.175,-.109],[1.074,.153,-.074],[1.120,.153,-.046],
    [1.157,.152,-.030],[1.186,.149,-.017],[1.207,.141,-.004],[1.214,.134,.005]
  ],[.026,.117,.200,.280,.333,.338,.302,.240,.183,.174,.193,.218,.222,.217,.209,.202]);
  s.blob([0,1.159,.096],[.155,.116,.126],.014);
  s.region=0;
  const foot=new T.Color('#8d7047');
  for(const side of [-1,1]){
    const stepZ=-side*.055;
    s.limb([[side*.131,.466,-.032],[side*.153,.355,-.036],[side*.162,.253,-.045+stepZ*.3],[side*.168,.15,-.035+stepZ*.8],[side*.174,.069,-.025+stepZ]],[.095,.095,.077,.050,.027],.084);
    s.blob([side*.176,.044,.048+stepZ],[.074,.041,.110],.020);
    for(let toe=0;toe<3;toe++)s.blob([side*(.129+.047*toe),.035,.160+stepZ-.018*Math.abs(toe-1)],[.028,.029,.057],.008);
    classicHand(f,side);
  }
  s.softenJoint(.27,.53);
  f.accents=(_x,y,_z,c)=>{
    const ankle=(1-S(y,.054,.175))*.97;
    c.lerp(foot,ankle);
    return 1-ankle*.86;
  };
  f.eyes(1.183,.097,.038,{iris:'#97b977',look:.055});
  const mouth:Vec[]=[[-1,.000],[-.72,-.001],[-.22,-.002],[.23,-.002],[.75,-.001],[1,0]].map(([u,v])=>[u*.07,1.129+v,s.front(u*.07,1.129+v)+.004]);
  f.strand(mouth,[.0006,.0026,.0033,.0033,.0026,.0006],'#604126');
}
/** 保持丰满肚子的剪影，手肘自然前伸或叉在腰侧。 */
function standing(f:Figure):void{
  pear(f,1.07);frogLegs(f,.204,false);
  f.paint=tummy(0,.63,.295,.214,.10,'#f4c8b7');
  for(const side of [-1,1]){
    f.field.limb([[side*.155,.915,-.025],[side*.251,.862,-.044],[side*.411,.775,-.042],[side*.404,.669,.038],[side*.340,.571,.099]],[.071,.075,.069,.056,.038],.050);
    fingertips(f,[side*.336,.564,.103],side,'down','#795b57',.85);
  }
  f.eyes(1.105,.111,.042,{iris:'#74a398'});f.mouth(1.042,.063);
}
/** 制作蹦起的小奶蛙，一只脚向镜头伸出，笑口完整贴合头型。 */
function baby(f:Figure):void{
  const s=f.field;s.blob([0,.55,0],[.34,.38,.267],.09,.05);s.blob([-.047,.917,.037],[.271,.279,.238],.105);
  s.limb([[-.23,.696,0],[-.368,.638,.015],[-.475,.638,.055]],[.087,.073,.044],.066);
  s.limb([[.21,.721,0],[.323,.78,.006],[.419,.858,.045]],[.087,.073,.051],.061);
  s.limb([[-.151,.334,-.021],[-.165,.186,.018],[-.163,.078,.057]],[.106,.094,.079],.06);
  s.limb([[.161,.343,.06],[.242,.35,.178],[.278,.426,.288]],[.112,.12,.112],.06);
  s.blob([.283,.424,.324],[.136,.156,.076],.035,0,-.21);
  f.eyes(.971,.146,.079,{iris:'#b8bd78'});f.mouth(.869,.116,.081);
}
/** 三种小体量角色分别具有蛋底、豆形短腿或横向弹跳轮廓。 */
function little(f:Figure,id:'egg'|'bean'|'hopper'):void{
  const s=f.field;
  if(id==='egg'){
    const rows:Vec[]=[[.012,.036,-.029],[.025,.226,-.151],[.073,.332,-.255],[.185,.426,-.349],[.350,.466,-.395],[.510,.446,-.376],[.70,.384,-.318],[.855,.304,-.244],[.985,.19,-.145],[1.048,.087,-.061],[1.065,.014,-.009]];
    s.profile(rows,rows.map(row=>-row[2]));
    f.eyes(.868,.151,.071,{iris:'#92ae69'});f.mouth(.789,.092);
  }else if(id==='bean'){
    s.blob([0,.448,0],[.414,.404,.321],.05,.018);
    for(const side of [-1,1])s.blob([side*.205,.099,.042],[.088,.095,.101],.068);
    f.eyes(.586,.202,.096,{look:.075});f.mouth(.451,.124);
  }else{
    s.blob([0,.325,-.012],[.451,.296,.333],.035,.075,-.105);
    for(const side of [-1,1]){s.blob([side*.239,.078,.067],[.091,.072,.092],.055);s.blob([side*.294,.12,-.108],[.115,.103,.123],.065);}
    f.eyes(.409,.169,.071,{look:-.15,tilt:.38});f.mouth(.318,.081);
    f.paint=tummy(0,.214,.33,.135,.101,'#f1dfb9');
  }
}
/** 从多个圆润唇缘和内凹耳面塑出薄而柔软的鼠耳。 */
function dishEar(f:Figure,side:number):void{
  const count=52,rings=16,vertices:number[]=[],colors:number[]=[],index:number[]=[];
  const warm=new T.Color('#f0bc65'),edge=new T.Color('#fae17c'),c=new T.Color();
  for(let half=0;half<2;half++)for(let k=0;k<=rings;k++)for(let i=0;i<=count;i++){
    const r=k/rings,a=i*2*Math.PI/count;
    const front=.047*r*r-.020*(1-r*r),z=half?.043*r*r-.084*Math.sqrt(1-r*r):front;
    vertices.push(r*Math.cos(a)*.203,r*Math.sin(a)*.213,z);
    c.copy(half?edge:warm).lerp(edge,S(r,.69,.98));colors.push(c.r,c.g,c.b);
    if(k<rings&&i<count){
      const n=(half*(rings+1)+k)*(count+1)+i,j=n+count+1;
      index.push(...(half?[n,n+1,j,n+1,j+1,j]:[n,j,n+1,n+1,j,j+1]));
    }
  }
  const back=(rings+1)*(count+1);
  for(let j=0;j<count;j++){const n=rings*(count+1)+j;index.push(n,n+back,n+1,n+1,n+back,n+back+1);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(index);g.computeVertexNormals();
  f.add(g,'#ffffff',[side*.263,1.112,-.005],[1,1,1],[-.07,side*.22,-side*.29],'body',.4);
}
/** 鼠尾、举起的小爪和叉腰肘部共同构成非对称姿势。 */
function mouse(f:Figure):void{
  const s=f.field;s.blob([0,.443,0],[.338,.393,.266],.07,.10);s.blob([-.012,.827,.021],[.236,.283,.202],.11,.08);
  for(const side of [-1,1])s.blob([side*.16,.082,.037],[.092,.08,.109],.055);
  s.limb([[-.216,.622,-.008],[-.365,.710,.044],[-.425,.843,.109]],[.072,.066,.056],.053);
  s.blob([-.433,.868,.118],[.059,.054,.050],.03);for(let i=0;i<3;i++)s.blob([-.470+i*.032,.903+(i===1?.01:0),.138],[.022,.032,.029],.005);
  s.limb([[.217,.668,-.019],[.368,.645,.055],[.378,.578,.115],[.292,.480,.189]],[.071,.060,.055,.04],.046);
  fingertips(f,[.294,.480,.19],1,'down','#efd456',.77);
  f.strand([[.202,.202,-.095],[.394,.143,-.101],[.511,.216,-.095],[.564,.423,-.112],[.64,.479,-.129],[.689,.444,-.132]],[.043,.031,.024,.016,.01,.002],'#c69f52','body',.8);
  dishEar(f,-1);dishEar(f,1);f.eyes(.85,.126,.059);f.mouth(.761,.088);
}
/** 塑出四足的小狗，嘴部的牙齿、舌头和垂耳分别响应光照。 */
function dog(f:Figure):void{
  const s=f.field;s.blob([0,.495,-.115],[.317,.304,.505],.085,.07);s.blob([0,.78,.218],[.223,.321,.22],.119);
  s.blob([0,.960,.266],[.277,.249,.237],.081);s.blob([0,.91,.418],[.187,.082,.081],.055);
  s.region=0;for(const side of [-1,1])for(const leg of [-1,1]){
    const z=leg>0?.188:(side>0?-.27:-.38),x=side*(leg>0?.202:.226);
    s.limb([[x,.49,z],[x+side*.015,.284,z-.015],[x+side*.026,.086,z+.022]],[.098,.081,.061],.07);
    s.blob([x+side*.026,.054,z+.074],[.081,.052,.106],.029);
    for(let digit=-1;digit<=1;digit++){
      f.ball('#82643e',[x+side*.026+digit*.042,.041,z+.137-.008*Math.abs(digit)],[.030,.037,.046],[0,side*.09,0],'body',.06);
    }
  }
  s.limb([[0,.56,-.40],[-.045,.591,-.58],[-.07,.738,-.71],[-.078,.89,-.704],[-.075,.952,-.65]],[.085,.074,.056,.037,.012],.052);
  for(const side of [-1,1]){
    f.strand([[side*.155,1.108,.195],[side*.228,1.156,.194],[side*.307,1.105,.184],[side*.337,1.021,.181],[side*.335,.995,.199]],[.036,.061,.071,.043,.009],'#80613c','body',.06,.67);
  }
  f.paint=tummy(0,.518,.21,.22,.24,'#f5deaa');f.eyes(1.035,.125,.077,{closed:true});f.mouth(.951,.184,.167,true);
  const toe=new T.Color('#806238');
  f.accents=(x,y,z,c)=>{const w=(1-S(y,.061,.129))*S(Math.abs(x),.135,.193);c.lerp(toe,w*.93);return 1-w*.85;};
}
/** 用逐圈收细的连续软管和卷尖形成螺旋角色。 */
function swirl(f:Figure):void{
  const s=f.field;
  s.coil();
  const warm=new T.Color('#ffe394');
  f.paint=(_x,y,_z,c)=>{c.lerp(warm,.35+.20*S(y,.30,.68));return 1;};
  s.blob([.008,.770,.017],[.163,.120,.146],.052,.09);
  s.limb([[.015,.836,.012],[-.012,.933,-.002],[.022,1.004,-.003],[.077,1.039,.01]],[.095,.068,.037,.009],.052);
  f.eyes(.793,.093,.046);f.mouth(.727,.071);
}
// 由图鉴的额角、鬓角和后发梢测得，在真实头部的周向角上控制每束的长度。
const CHEF_HAIR_EDGE:readonly (readonly [number,number])[]=[
  [-Math.PI,2.39],[-2.35,2.42],[-1.80,2.43],[-1.35,2.48],[-.99,2.55],[-.873,2.54],
  [-.829,2.19],[-.811,1.93],[-.767,1.70],[-.649,1.44],[-.532,1.30],[-.334,1.12],
  [.012,.99],[.214,1.10],[.386,1.23],[.566,1.40],[.675,1.59],[.78,1.84],
  [1.12,2.21],[1.60,2.42],[2.22,2.49],[Math.PI,2.43]
];
/** 通过单调三次插值保留平切的发梢和连续的额角，不让锐利折线进入发际。 */
function chefHairLength(angle:number):number{
  const keys=CHEF_HAIR_EDGE;
  const i=Math.max(0,keys.findIndex((point,j)=>j<keys.length-1&&angle<=keys[j+1][0]));
  const [x,y]=keys[i],[r,v]=keys[i+1],span=r-x,t=(angle-x)/span,slope=(v-y)/span;
  /** 在峰谷处关闭切线，避免发束越过设定的长度。 */
  function tangent(j:number):number{
    if(j===0||j===keys.length-1)return 0;
    const a=keys[j-1],b=keys[j],c=keys[j+1],l=(b[1]-a[1])/(b[0]-a[0]),h=(c[1]-b[1])/(c[0]-b[0]);
    return l*h<=0?0:2*l*h/(l+h);
  }
  return y+span*(tangent(i)*t*(1-t)**2+slope*t*t*(3-2*t)+tangent(i+1)*t*t*(t-1));
}
/** 偏分的发缝从偏右的头顶出发，两侧发片越过额角，自然收在耳下。 */
function bob(f:Figure):void{
  const points:number[]=[],colors:number[]=[],indices:number[]=[];
  const sections=176,rings=68,lip=5,inner=10;
  const base=new T.Color('#342321'),chestnut=new T.Color('#734e40'),tint=new T.Color();
  for(let i=0;i<=rings+lip+inner;i++){
    const u=Math.min(i/rings,1),roll=Math.min(1,Math.max(0,(i-rings)/lip)),lining=S(i,rings+lip,rings+lip+inner);
    for(let j=0;j<sections;j++){
      const a=(j/sections-.5)*Math.PI*2,d=Math.atan2(Math.sin(a-.11),Math.cos(a-.11));
      const side=Math.sin(d),edge=chefHairLength(a);
      const angle=u*edge,pendant=Math.max(0,angle-1.48),circle=Math.sin(Math.min(angle,1.48));
      const sweep=a+.34*side*Math.sin(Math.PI*u)-.12*(1-u);
      const ribbon=24*a+2.2*Math.sin(3*a)+1.1*Math.sin(6*a)+2.4*u;
      const relief=circle*(.0016*Math.cos(ribbon)+.0005*Math.cos(ribbon*2.05));
      const part=.012*Math.exp(-(((a-.014-.14*(1-u))/.072)**2))*S(u,.035,.23)*(1-S(u,.87,1));
      const inset=.012*(1-Math.cos(Math.PI*roll))*.5;
      const rx=(.296+relief-inset)*circle,rz=(.241+relief-inset)*circle;
      const tip=.012*S(u,.80,1)*S(Math.abs(d),.75,1.4);
      const tuck=S(pendant,.08,.79)*S(Math.sin(a),-.40,.75);
      const px=-.017+.015*(1-S(u,.015,.88))+(rx-tip-.054*tuck)*Math.sin(sweep),py=.945+.293*Math.cos(Math.min(angle,1.48))-.255*pendant-part-.005*Math.sin(Math.PI*roll);
      const pz=.028+.048*(1-S(u,.01,.74))+(rz-tip)*Math.cos(sweep)-.056*tuck;
      // 下缘翻卷后接回头部内部，仰视时能看到有厚度的内层。
      points.push(px*(1-.87*lining),py+(.923-py)*lining*lining,.032+(pz-.032)*(1-.87*lining));
      const fibers=.5+.5*Math.sin(ribbon*3.19+1.3*Math.sin(a*8+u*2.5));
      tint.copy(base).lerp(chestnut,.15+.13*(.5+.5*Math.cos(ribbon))+.044*fibers+.12*(1-u));
      tint.multiplyScalar(1-.32*lining);colors.push(tint.r,tint.g,tint.b);
      if(i<rings+lip+inner){const n=i*sections+j,k=i*sections+(j+1)%sections;indices.push(n,n+sections,k,k,n+sections,k+sections);}
    }
  }
  const center=points.length/3;points.push(0,.923,.032);colors.push(base.r,base.g,base.b);
  for(let j=0;j<sections;j++)indices.push(center,center-sections+(j+1)%sections,center-sections+j);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  const normals=g.getAttribute('normal');for(let j=0;j<sections;j++)normals.setXYZ(j,0,1,0);
  f.add(g,'#ffffff',[0,0,0],[1,1,1],[0,0,0],'hair');
}
/** 杏仁形眼裂中的虹膜受上下眼睑裁切，外眼角、上睫线和眉弓分别贴合脸部。 */
function chefEyes(f:Figure):void{
  const white=new T.Color('#fff2d9'),iris=new T.Color('#684333'),amber=new T.Color('#ab7850'),pupil=new T.Color('#301e29'),tint=new T.Color();
  for(const side of [-1,1]){
    const cx=side*.108-.026,cy=.898,half=side>0?.061:.057;
    const positions:number[]=[],colors:number[]=[],indices:number[]=[],cols=68,rows=38;
    /** 将角膜建在眼眶里，边界深度、眼睑和睫线用同一截面。 */
    function eyePoint(u:number,v:number):Vec{
      const arch=Math.max(0,1-u*u)**.72;
      const x=cx+side*u*half,y=cy+.005*u+arch*(v>=0?.042:.045)*v;
      const lens=.0015+.009*(1-u*u)*(1-v*v);
      return [x,y,f.field.front(x,y)+lens];
    }
    for(let iy=0;iy<=rows;iy++)for(let ix=0;ix<=cols;ix++){
      const u=ix/cols*2-1,v=iy/rows*2-1,[x,y,z]=eyePoint(u,v);
      positions.push(x,y,z);const px=(x-cx+.002)/.045,py=(y-cy-.002)/.044,r=Math.hypot(px,py);
      const fiber=.5+.5*Math.cos(25*Math.atan2(py,px)+r*4);
      tint.copy(iris).lerp(amber,(.08+.32*S(-py,-.3,.8))*(.75+.25*fiber));
      tint.lerp(pupil,1-S(r,.49,.61));tint.lerp(pupil,.65*S(r,.81,.96));tint.lerp(white,S(r,.95,1.10));
      const lid=(1-S(v,-.98,-.54))*.84;tint.lerp(new T.Color('#efc69a'),lid);
      // 两个角膜反射点为柔光箱的微小亮核，保留虹膜下缘的琥珀色。
      const glint=Math.hypot((px+.35)/.16,(py-.37)/.20);
      tint.lerp(white,.90*(1-S(glint,.58,1.24)));
      colors.push(tint.r,tint.g,tint.b);
      if(ix<cols&&iy<rows){const i=iy*(cols+1)+ix,k=i+cols+1;indices.push(...(side===1?[i,i+1,k,i+1,k+1,k]:[i,k,i+1,i+1,k,k+1]));}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
    f.add(g,'#ffffff',[0,0,0],[1,1,1],[0,0,0],'eye');
    const upper:Vec[]=[-.97,-.65,-.24,.22,.65,.96].map(u=>eyePoint(u,1));
    upper.push([cx+side*.055,cy+.013,f.field.front(cx+side*.055,cy+.013)+.002]);
    f.strand(upper,[.001,.0038,.0050,.0054,.0060,.0039,.0007],'#3e2629','glaze');
    for(const [u,raise] of [[.72,.009],[.88,.006]]){
      const start=eyePoint(u,.98),endX=start[0]+side*.018,endY=start[1]+raise;
      f.strand([start,[start[0]+side*.009,start[1]+.002,start[2]+.002],[endX,endY,f.field.front(endX,endY)+.003]],[.0030,.0024,.0005],'#48312b','glaze');
    }
    const brow:Vec[]=[[-1,.000],[-.62,.007],[-.10,.010],[.44,.008],[.98,-.003]].map(([u,h])=>{
      const x=cx+side*u*.046,y=cy+.079+h;return [x,y,f.field.front(x,y)+.0018];
    });
    f.strand(brow,[.0038,.0068,.0070,.0056,.0011],'#604133','body');
  }
}
/** 圆润的下巴与肩膀保留转折，双手沿碗壁收拢，卷边和圈足共用一个金属剖面。 */
function milk(f:Figure):void{
  const s=f.field;
  s.blob([.004,.410,-.023],[.216,.272,.195],.061,.13,.07);
  s.blob([-.015,.951,.029],[.262,.224,.195],.037);
  s.blob([-.009,.833,.077],[.222,.106,.152],.056);
  s.blob([-.008,.861,.215],[.019,.025,.018],.017);
  s.blob([-.008,.842,.219],[.023,.016,.019],.014);
  s.limb([[0,.627,.003],[0,.754,.027]],[.083,.087],.050);
  s.limb([[-.095,.300,-.012],[-.078,.204,-.103],[-.081,.148,-.178]],[.084,.072,.050],.054);
  s.blob([-.119,.15,-.187],[.046,.058,.060],.029);
  s.limb([[.075,.283,.021],[.046,.177,.063],[.078,.071,.122]],[.093,.078,.058],.049);
  s.blob([.108,.076,.141],[.076,.043,.066],.032,0,.48);
  for(const side of [-1,1]){
    s.blob([side*(side<0?.271:.228)-.015,.874,side<0?.069:.117],[.043,.054,.039],.025);
    if(side<0){
      s.limb([[-.117,.593,.029],[-.157,.514,.154],[-.133,.471,.288],[-.099,.474,.406]],[.072,.075,.061,.046],.054);
    }else s.limb([[.154,.582,.022],[.192,.489,.143],[.244,.478,.296]],[.067,.058,.044],.050);
  }
  const skin=new T.Color('#ffe2a7'),rose=new T.Color('#e9ad96'),warm=new T.Color('#dfb683'),bibTint=new T.Color('#f7e6ac');
  f.paint=(x,y,z,c)=>{
    if(y>.697){
      const cheek=Math.exp(-(((Math.abs(x)-.130)/.051)**2+((y-.837)/.037)**2))*S(z,.07,.15);
      const fold=(1-S(y,.715,.785))*.47;
      const underLip=.10*Math.exp(-((x/.036)**2+((y-.762)/.014)**2))*S(z,.11,.17);
      const ear=S(Math.abs(x),.215,.245)*Math.exp(-(((y-.92)/.040)**2));
      c.copy(skin).lerp(rose,.63*cheek+.47*ear).lerp(warm,fold+underLip);return 0;
    }
    const bib=(1-S((x/.13)**2+((y-.475)/.155)**2,.74,1.23))*S(z,.085,.155);
    c.lerp(bibTint,bib*.61);return .94;
  };
  bob(f);chefEyes(f);f.mouth(.787,.049,.041);
  const bowl:Vec=[.067,.350,.338],tilt:Vec=[.205,-.04,.014];
  f.lathe([[.001,.006],[.083,.006],[.087,.002],[.101,.002],[.104,.006],[.105,.012],[.124,.016],[.151,.028],[.165,.048],[.171,.077],[.173,.109],[.173,.139],[.175,.147],[.181,.149],[.183,.154],[.182,.159],[.178,.162],[.173,.161],[.168,.157],[.165,.148],[.161,.116],[.153,.083],[.142,.059],[.121,.039],[.094,.027],[.067,.023],[.001,.023]],'#c6bcc1',bowl,[1.18,1.65,1.18],tilt,'metal');
  // 奶面沿着碗口坐标系向下留出内壁，四周稍高的弯月面反射一条柔光。
  const foamPoints:number[]=[],foamColors:number[]=[],foamIndices:number[]=[];
  const cream=new T.Color('#f1e0cf'),tip=new T.Color('#fff8ee'),tone=new T.Color();
  const rings=40,segments=104;
  for(let i=0;i<=rings;i++)for(let j=0;j<segments;j++){
    const t=i/rings,a=j*Math.PI*2/segments,x=.160*t*Math.cos(a),z=.160*t*Math.sin(a);
    // 中央奶沫略鼓起，沿壁留出能反射脸和灯箱的内侧金属。
    const dome=Math.exp(-(((x+.004)/.094)**2+((z-.016)/.075)**2));
    const patches=.0026*Math.sin(82*x+1.7*Math.sin(49*z))+.0017*Math.sin(113*z+59*x);
    const y=.123+.033*dome+patches*dome+.0025*S(t,.92,1);
    foamPoints.push(x,y,z);tone.copy(cream).lerp(tip,.14+.81*dome+patches*5);foamColors.push(tone.r,tone.g,tone.b);
    if(i<rings){const k=i*segments+j,l=i*segments+(j+1)%segments;foamIndices.push(k,l,k+segments,l,l+segments,k+segments);}
  }
  const milkDisk=new T.BufferGeometry();
  milkDisk.setAttribute('position',new T.Float32BufferAttribute(foamPoints,3));milkDisk.setAttribute('color',new T.Float32BufferAttribute(foamColors,3));
  milkDisk.setIndex(foamIndices);milkDisk.computeVertexNormals();f.add(milkDisk,'#ffffff',bowl,[1.18,1.65,1.18],tilt,'glaze');
  for(const side of [-1,1]){
    const x=bowl[0]+side*(side<0?.170:.180),z=bowl[2]+(side<0?.093:-.047);
    f.ball('#dec38b',[x,.478,z],[.032,.036,.032],[.14,side*.34,side*.20]);
    for(let finger=0;finger<3;finger++){
      const y=.451+finger*.017;
      f.strand([[x,y,z],[x-side*.004,y+.001,z+.018],[x-side*.007,y+.005,z+.026]],
        [.010,.010,.0065],'#dfc48e');
    }
  }
}
/** 扇尾沿不同方向展开，鸡冠和喙分别使用红釉与蜜色材质。 */
function rooster(f:Figure):void{
  const s=f.field;s.blob([0,.454,-.044],[.308,.331,.298],.08,.07);s.blob([0,.733,.117],[.207,.287,.199],.092);s.blob([0,.91,.15],[.174,.178,.161],.07);
  for(const side of [-1,1]){
    s.blob([side*.255,.484,-.02],[.096,.197,.163],.027,0,-side*.33);
    f.ball('#f5ce63',[side*.277,.47,.02],[.103,.198,.169],[.03,0,-side*.26],'body',.94);
    s.limb([[side*.131,.25,-.018],[side*.14,.11,.007],[side*.143,.055,.061]],[.07,.052,.045],.04);
    s.blob([side*.143,.048,.089],[.072,.046,.088],.025);
  }
  for(let i=0;i<7;i++){
    const u=i/6,base:Vec=[-.115,.28+.14*u,-.192];
    // 上层尾羽高高拱起，外缘沿扇形展开；相邻羽片保留透光的凹口。
    feather(f,base,[-.36-.19*u,.385+.76*u,-.35-.042*u],
      [-.40-.27*Math.sin(Math.PI*u*.85),.30+.53*u,-.33+.11*u],.081+.019*u,i%2?'#f3cf68':'#e9bb54',.84);
  }
  for(let i=0;i<3;i++)f.ball('#bf4938',[(i-1)*.059,1.076+(i===1?.025:0),.098],[.056,.084-i*.006,.055],[0,0,-.19+i*.18],'glaze');
  f.eyes(.952,.105,.041);f.ball('#d8a148',[0,.888,s.front(0,.888)+.019],[.081,.028,.07]);f.mouth(.87,.061);
}
/** 用解剖体块及连续表面区分胸、三角肌和腹部，构成托腮姿势。 */
function sigma(f:Figure):void{
  const s=f.field;s.blob([0,.586,-.025],[.244,.278,.17],.064);s.blob([0,.808,-.061],[.35,.232,.174],.068);
  s.blob([0,1.064,.016],[.164,.212,.15],.084);s.blob([0,1.235,.058],[.156,.155,.15],.072);
  for(const side of [-1,1]){
    s.blob([side*.147,.86,.113],[.164,.131,.108],.017,0,side*.14);
    s.blob([side*.321,.854,-.019],[.146,.149,.137],.027);
    s.limb([[side*.123,.438,0],[side*.188,.274,-.015],[side*.208,.104,.018]],[.123,.105,.064],.063);s.blob([side*.212,.062,.082],[.088,.058,.113],.034);
    for(let k=0;k<3;k++)s.blob([side*.073,.732-k*.083,.151],[.082-k*.004,.049,.068],.011);
  }
  s.region=0;s.limb([[-.316,.824,-.02],[-.382,.752,.023],[-.405,.613,.105],[-.368,.602,.215],[-.267,.764,.236],[-.093,.942,.206],[.007,1.062,.219]],[.11,.126,.102,.102,.095,.064,.042],.039);
  s.blob([-.007,1.054,.229],[.066,.081,.052],.024);
  s.limb([[.319,.832,-.014],[.372,.739,.017],[.39,.612,.085],[.334,.532,.197],[.166,.528,.225],[-.084,.586,.248],[-.235,.605,.231]],[.105,.122,.097,.09,.08,.062,.044],.042);

  s.blob([.355,.733,.095],[.105,.128,.081],.026,0,-.21);s.blob([-.35,.737,.076],[.099,.136,.088],.027,0,.29);
  // 肩峰与斜方肌分开塑形；前臂掌心独立着色，托腮姿势从前面也能辨认。
  for(const side of [-1,1]){
    s.blob([side*.205,.943,-.045],[.176,.089,.121],.025,0,-side*.28);
    s.blob([side*.338,.878,.049],[.151,.159,.125],.025,0,-side*.30);
    s.blob([side*.158,.872,.152],[.162,.124,.105],.013,0,side*.17);
  }
  s.limb([[-.378,.619,.185],[-.31,.718,.241],[-.225,.843,.245],[-.153,.967,.208]],[.070,.088,.068,.049],.018);
  s.limb([[.357,.561,.175],[.258,.539,.239],[.104,.55,.259],[-.067,.586,.26]],[.060,.081,.074,.052],.02);
  f.ball('#b29a85',[-.051,1.025,.264],[.064,.077,.055],[-.20,-.32,-.30],'body',.08);
  f.ball('#947e69',[-.022,1.020,.255],[.068,.075,.058],[-.22,-.24,-.19],'body',.10);
  for(let i=0;i<4;i++){
    const y=1.008+i*.025,reach=[.015,.029,.036,.025][i];
    f.strand([[-.072,y,.270],[-.035,y+.011,.294],[reach,y+.016,.294],[reach+.006,y+.006,.282]],
      [.015,.021,.019,.011],i===3?'#7c6552':'#705947','body',.06);
  }
  f.strand([[-.084,.992,.216],[-.065,1.055,.260],[-.042,1.081,.270]],[.026,.030,.019],'#9a8262','body',.12);
  const glove=new T.Color('#685441');
  f.accents=(x,y,z,c)=>{const w=S(y,.943,1.012)*(1-S(x,.021,.05))*S(z,.162,.233);c.lerp(glove,w*.96);return 1-w*.84;};
  // 胸肌、肩峰和腹肌已并入同一距离场，肤色涂在连续躯干上。
  f.strand([[-.374,.624,.211],[-.323,.707,.272],[-.245,.814,.272],[-.173,.943,.215]],[.019,.040,.038,.009],'#eabc57','body',.93,.68);
  const abdominalPaint=tummy(0,.655,.167,.160,.097,'#f5dba8');
  f.paint=(x,y,z,c)=>{const w=abdominalPaint(x,y,z,c);
    const separation=(1-S(Math.abs(x),.005,.025))*S(z,.145,.19)*S(y,.47,.56)*(1-S(y,.72,.78));
    c.multiplyScalar(1-.16*separation);return w;};
  f.eyes(1.249,.095,.050,{look:-.28});
  const lip:Vec[]=[-1,-.52,0,.52,1].map(u=>{
    const x=u*.065,y=1.142+.012*(1-u*u);return [x,y,s.front(x,y)+.004];
  });
  f.strand(lip,[.001,.004,.005,.004,.001],'#76532a');
}
/** 猫的坐姿压在后胯，前爪和弯尾收在身边。 */
function cat(f:Figure):void{
  const s=f.field;s.blob([0,.35,-.088],[.409,.339,.355],.074,.1);s.blob([0,.708,.026],[.269,.25,.244],.097);
  for(const side of [-1,1]){
    s.blob([side*.29,.162,-.138],[.164,.149,.211],.057);
    s.limb([[side*.196,.321,.132],[side*.197,.151,.174],[side*.207,.06,.216]],[.079,.067,.055],.045);
    s.blob([side*.209,.053,.236],[.081,.049,.098],.017);s.catEar(side);
  }
  s.limb([[-.22,.17,-.159],[-.362,.124,-.196],[-.411,.18,-.244],[-.408,.263,-.239]],[.069,.059,.048,.025],.026);
  for(const side of [-1,1])for(let toe=0;toe<3;toe++){
    const x=side*.211+(toe-1)*.044,z=.287-.006*Math.abs(toe-1);
    s.blob([x,.040,z],[.027,.032,.055],.004);
    f.ball('#f6d76a',[x,.039,z+.015],[.025,.031,.044],[0,side*.08,0],'body',.91);
  }
  const earInk=new T.Color('#e2b475');
  f.accents=(x,y,z,paint)=>{
    const t=T.MathUtils.clamp((y-.725)/.302,0,1),r=.116*(1-t)**.62;
    const u=(Math.abs(x)-(.156+.104*t))/Math.max(.001,r);
    const inside=(1-S(Math.abs(u),.42,.75))*S(t,.40,.55)*(1-S(t,.88,.97))*S(z-(.036-.040*t),.012,.033);
    paint.lerp(earInk,inside*.72);return 1-inside*.65;
  };
  f.eyes(.710,.161,.076);f.mouth(.624,.108);
}
/** 奶鱼向前探身，下半身收成一条分叉的尾鳍。 */
function fish(f:Figure):void{
  const s=f.field;
  // 横截面把头顶、腹部和狭窄的尾柄连成一体；前胸略探出，后背缓收。
  const outline:Vec[]=[[.105,.024,-.045],[.143,.052,-.075],[.203,.076,-.098],[.28,.113,-.127],
    [.40,.163,-.154],[.52,.184,-.162],[.62,.177,-.152],[.72,.146,-.124],[.81,.121,-.095],
    [.88,.117,-.082],[.925,.115,-.071],[.961,.098,-.055],[.986,.067,-.026],[.997,.034,.003],[1,.005,.033]];
  s.profile(outline,[.062,.069,.092,.121,.160,.191,.182,.158,.146,.155,.161,.145,.114,.078,.048],.018);
  for(const side of [-1,1]){
    s.fin([side*.129,.616,.012],[side*.302,.485,.049],.038,.026,-side*.014,.038);
  }
  s.fin([.008,.163,.014],[-.207,.024,.116],.049,.038,-.008,.032,true);
  s.fin([-.019,.162,.008],[.165,.010,.115],.050,.037,.012,.032,true);
  // 腹斑以躯干表面方位为边界，因此鳍、侧面和背面不会长出第二块腹斑。
  const cream=new T.Color('#f8e0ab');
  f.paint=(x,y,z,c)=>{
    const angle=Math.atan2(x,z-.012),distance=(angle/1.04)**2+((y-.522)/.194)**2;
    const ink=(1-S(distance,.90,1.08))*.93;c.lerp(cream,ink);return 1-ink*.91;
  };
  f.eyes(.925,.077,.0265,{iris:'#8caf74',look:-.075});f.mouth(.880,.043);

}
/** 用有厚度的扁圆截面塑出下垂长耳，耳梢保留圆瓣和粉色横带。 */
function foldedEar(f:Figure,side:number):void{
  const rows=39,segments=24,v:number[]=[],ids:number[]=[],path=new T.CatmullRomCurve3([
    new T.Vector3(side*.088,1.164,-.036),new T.Vector3(side*.196,1.135,-.020),new T.Vector3(side*.331,1.024,.003),new T.Vector3(side*.455,.921,.044),new T.Vector3(side*.575,.874,.086)
  ]);
  for(let i=0;i<=rows;i++){
    const t=i/rows,p=path.getPointAt(t),dir=path.getTangentAt(t),across=new T.Vector3(-dir.y,dir.x,0).normalize(),normal=dir.clone().cross(across).normalize();
    const tip=t>.77?Math.sqrt(Math.max(.0003,1-((t-.77)/.23)**2)):1,w=(.042+.057*S(t,.10,.8))*tip;
    for(let j=0;j<segments;j++){
      const a=j/segments*Math.PI*2,pt=p.clone().addScaledVector(across,w*Math.cos(a)).addScaledVector(normal,w*.43*Math.sin(a));
      v.push(pt.x,pt.y,pt.z);if(i<rows){const n=i*segments+j,m=i*segments+(j+1)%segments;ids.push(n,m,n+segments,m,m+segments,n+segments);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setIndex(ids);g.computeVertexNormals();
  const tip=new T.Color('#ec8e9e');
  f.add(g,'#f5eae5',[0,0,0],[1,1,1],[0,0,0],'body',1,(x,y,z,c)=>{
    const blend=S(Math.abs(x)-.23*(y-.9),.402,.489);c.lerp(tip,blend*.93);return 1-blend*.80;
  });
}
/** 垂耳的骨线先向上外展再向下，粉色尾端沿曲面渐变。 */
function lop(f:Figure):void{
  const s=f.field;pear(f,1.02);frogLegs(f,.158,false);
  for(const side of [-1,1]){
    foldedEar(f,side);
    s.region=0;s.limb([[side*.174,.846,-.013],[side*.274,.734,.012],[side*.322,.586,.095],[side*.299,.467,.144]],[.07,.072,.058,.038],.061);
  }
  const belly=tummy(0,.599,.263,.216,.108,'#ead8c6');
  f.paint=belly;
  f.eyes(1.098,.116,.047,{iris:'#7fac9d'});f.mouth(1.041,.069);
}
/** 沿羽轴绘制有厚度的扁平羽片，横截面始终面向局部正面。 */
function feather(f:Figure,from:Vec,mid:Vec,to:Vec,width:number,color:string,dye=0):void{
  const pos:number[]=[],idx:number[]=[],a=new T.Vector3(...from),b=new T.Vector3(...mid),c=new T.Vector3(...to);
  const path=new T.QuadraticBezierCurve3(a,b,c),steps=30,ring=14;
  for(let i=0;i<=steps;i++){
    const t=i/steps,center=path.getPoint(t),angle=path.getTangent(t),across=new T.Vector3(-angle.y,angle.x,0).normalize();
    const taper=f.kind==='rooster'?(t>.86?Math.sqrt(Math.max(0,1-((t-.86)/.14)**2)):.33+.67*S(t,.02,.57)):Math.pow(Math.sin(t*Math.PI),.58)*(1.08-.23*t);
    const radius=Math.max(.0005,width*taper);
    for(let j=0;j<ring;j++){
      const phase=j*2*Math.PI/ring,point=center.clone().addScaledVector(across,radius*Math.cos(phase));
      point.z+=radius*.39*Math.sin(phase);pos.push(point.x,point.y,point.z);
      if(i<steps){const n=i*ring+j,m=i*ring+(j+1)%ring;idx.push(n,m,n+ring,m,m+ring,n+ring);}
    }
  }
  const g=new T.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();f.add(g,color,[0,0,0],[1,1,1],[0,0,0],'body',dye);
}
/** 长短飞羽叠出外缘，三片覆羽遮住羽根。 */
function wing(f:Figure,side:number):void{
  for(let j=0;j<7;j++){
    const u=j/6,tx=(side>0?.67:.90)-(side>0?.20:.25)*u,ty=(side>0?1.08:1.05)-.348*u;
    feather(f,[side*.131,.718-.085*u,-.15+.025*u],[side*(.492-.103*u),.747-.072*u,-.219+.024*u],[side*tx,ty,(side>0?-.105:-.227)+.08*u],.083-j*.002,j%2?'#f2e6d1':'#fff3dd');
  }
  for(let i=0;i<3;i++)feather(f,[side*.123,.684,-.105+i*.01],[side*.253,.716-.018*i,-.114],[side*(.49-.062*i),.796-.065*i,-.124+i*.026],.059,'#f9edda');
}
/** 光晕、交叉脚踝和外展手掌形成奶神的悬停姿势。 */
function sun(f:Figure):void{
  const s=f.field;pear(f,1.05);
  // 图鉴的冠光沿头肩边缘分布，由观察方向驱动轮廓光。
  for(const side of [-1,1]){
    s.limb([[side*.158,.852,-.01],[side*.28,.75,.012],[side*.399,.662,.076],[side*.458,.65,.106]],[.064,.065,.047,.029],.059);
    fingertips(f,[side*.465,.65,.115],side,'up','#b18b55',.74);
  }
  s.limb([[-.129,.399,0],[-.119,.284,-.021],[-.077,.153,.019],[-.028,.073,.065]],[.103,.091,.054,.039],.048);
  s.limb([[.13,.383,.026],[.115,.279,.060],[.057,.148,.092],[.010,.078,.123]],[.105,.086,.052,.038],.048);
  f.ball('#cba15a',[.014,.057,.131],[.054,.053,.072]);f.eyes(1.112,.101,.048,{closed:true});f.mouth(1.054,.065);
  f.ball('#c89d58',[-.031,.065,.074],[.043,.051,.056]);
}
/** 天使朝上挥手，另一只手自然下垂，背面保留完整的双翼。 */
function angel(f:Figure):void{
  const s=f.field;pear(f,1.08);
  // 飞行时两足向后收起，脚尖离地，和站姿的腿分开雕刻。
  for(const side of [-1,1]){
    s.limb([[side*.120,.39,-.04],[side*.138,.265,-.065],[side*.137,.212,-.101]],[.084,.055,.034],.042);
    f.ball('#927748',[side*.138,.202,-.085],[.052,.069,.045],[.29,0,side*.08],'body',.14);
    for(let j=0;j<3;j++)f.ball('#82663f',[side*.138+(j-1)*.025,.159,-.064],[.015,.032,.021],[.16,0,0],'body',.12);
  }
  s.limb([[-.166,.83,0],[-.348,.628,-.046],[-.542,.438,-.117]],[.073,.063,.036],.061);fingertips(f,[-.551,.433,-.109],-1,'down','#84683f',.78);
  s.limb([[0,.425,-.16],[-.058,.34,-.28],[-.136,.26,-.41]],[.073,.046,.009],.04);
  s.limb([[.157,.862,-.013],[.31,.945,.012],[.4,1.137,.03],[.424,1.244,.057]],[.074,.065,.048,.033],.055);
  // 指根嵌入掌面，各指末节有独立的间距和不同高度，侧视可见完整腕掌连接。
  for(let j=0;j<4;j++){
    const dx=(j-1.5)*.020,reach=[.046,.062,.066,.049][j];
    f.strand([[.424+dx,1.274,.077],[.424+dx*1.18,1.292+reach*.35,.079],
      [.424+dx*1.46,1.296+reach,.074]],[.011,.009,.005],'#9e8052','body',.14);
  }
  f.strand([[.399,1.245,.080],[.381,1.258,.088],[.373,1.282,.091]],[.015,.012,.006],'#9e8052','body',.14);
  wing(f,-1);wing(f,1);f.ball('#96794f',[.424,1.255,.074],[.044,.047,.026],[0,-.2,.14],'body',.13);f.eyes(1.137,.110,.052,{look:.18,iris:'#94bb72'});f.mouth(1.095,.058);
}
/** 以角色独立配方创建模板，换色只重建颜色缓冲。 */
export function bakeFigure(kind:FamilyKind,detail=false):Template{
  const f=new Figure(kind,detail);
  switch(kind){
    case 'plain':classic(f);break;case 'pink':standing(f);break;
    case 'baby':baby(f);break;case 'egg':case 'bean':case 'hopper':little(f,kind);break;
    case 'mouse':mouse(f);break;case 'dog':dog(f);break;case 'swirl':swirl(f);break;case 'milk':milk(f);break;
    case 'rooster':rooster(f);break;case 'sigma':sigma(f);break;case 'cat':cat(f);break;case 'fish':fish(f);break;
    case 'lop':lop(f);break;case 'sun':sun(f);break;case 'angel':angel(f);break;
  }
  const model=f.finish();
  if(kind==='fish'){
    const p=model.geo.getAttribute('position'),n=model.geo.getAttribute('normal'),v=new T.Vector3();
    for(let i=0;i<p.count;i++){
      const y=p.getY(i),t=T.MathUtils.clamp((y-.095)/.31,0,1);
      const bend=-.052*(1-t*t*(3-2*t)),slope=.052*6*t*(1-t)/.31;
      p.setX(i,p.getX(i)+bend);v.fromBufferAttribute(n,i);v.y-=v.x*slope;v.normalize();n.setXYZ(i,v.x,v.y,v.z);
    }
    model.geo.computeBoundingBox();model.geo.computeBoundingSphere();
  }
  return model;
}
const TEMPLATES=new Map<FamilyKind,Template>();
/** 建立共用拓扑但独立配色和变形权重的角色实例。 */
export function familyMesh(kind:FamilyKind,color:number):T.Mesh{
  if(!TEMPLATES.has(kind))TEMPLATES.set(kind,readFigure(kind)??bakeFigure(kind));
  const base=TEMPLATES.get(kind)!,src=base.geo,geo=new T.BufferGeometry();
  if(kind==='plain')geo.setAttribute('inkDistance',src.getAttribute('inkDistance'));
  geo.setIndex(src.index);geo.setAttribute('mouldPosition',src.getAttribute('position'));geo.setAttribute('surfaceAO',src.getAttribute('surfaceAO'));geo.setAttribute('padFinish',src.getAttribute('padFinish'));geo.setAttribute('softLight',src.getAttribute('softLight'));geo.setAttribute('position',src.getAttribute('position'));geo.setAttribute('normal',src.getAttribute('normal'));
  for(const range of src.groups)geo.addGroup(range.start,range.count,range.materialIndex);
  const natural=src.getAttribute('color');
  if(color===DEFAULT_COLORS[kind])geo.setAttribute('color',natural);
  else{
    const values=new Float32Array(natural.count*3),from=new T.Color(base.natural),to=new T.Color(COLORS[color].hex),tint=new T.Color();
    const lum=from.r*.3+from.g*.59+from.b*.11;
    for(let i=0;i<natural.count;i++){
      tint.fromBufferAttribute(natural,i);const shade=T.MathUtils.clamp((tint.r*.3+tint.g*.59+tint.b*.11)/lum,.49,1.22),w=base.weight[i];
      values[i*3]=T.MathUtils.lerp(tint.r,to.r*shade,w);values[i*3+1]=T.MathUtils.lerp(tint.g,to.g*shade,w);values[i*3+2]=T.MathUtils.lerp(tint.b,to.b*shade,w);
    }
    geo.setAttribute('color',new T.BufferAttribute(values,3));
  }
  return new T.Mesh(geo,kind==='sun'?SUN_MATERIALS:kind==='plain'?PLAIN_MATERIALS:MATERIAL_LIST);
}
