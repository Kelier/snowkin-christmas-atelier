import * as T from 'three/webgpu';
import {attribute,color as ink,mix,positionView} from 'three/tsl';

export const FROST=8;
const TAU=2*Math.PI;
const HEIGHT=5.10;
const COUNTS=[8,5,3,1];
const OFFSETS=[.20,-.28,.48,.18];
const LEVELS=[.64,1.84,3.06,4.13];
const GREENS=['#14645d','#268d77','#398f7d','#61c9ab','#338d80','#87d3bc','#27776f','#26685f'];
type Sample={p:T.Vector3;r:number;tint:string};
/** 可复现的取样序列，使旋转、切换树形与收藏回放看到相同的枝条。 */
function sequence(seed:number):()=>number{
  let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
}
/** 回转半径沿树高连续缩小。 */
function radius(y:number):number{return .035+2.06*Math.max(0,1-(y-.30)/(HEIGHT-.30))**.96;}
/** 极坐标中的树枝、灯线和挂饰共用一个坐标系。 */
function polar(r:number,y:number,a:number):T.Vector3{return new T.Vector3(Math.sin(a)*r,y,Math.cos(a)*r);}
/** 贴在枝梢的角色保持独立枝位，在树上像微缩挂饰，近观时显示完整模型。 */
export function frostSeat(level:number,index:number){
  const a=TAU*index/COUNTS[level]+OFFSETS[level],y=LEVELS[level]+.14*Math.sin(a*2+level*.7);
  const v=polar(radius(y)*1.00,y,a);
  return {x:v.x,y:v.y,z:v.z,angle:a,size:[.36,.32,.29,.25][level]};
}
/** 小晶点按实例批量绘制，近观时仍有三维体积。 */
function crystals(points:Sample[]):T.InstancedMesh{
  const geometry=new T.OctahedronGeometry(1),mat=new T.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const mesh=new T.InstancedMesh(geometry,mat,points.length),matrix=new T.Matrix4(),color=new T.Color();
  points.forEach(({p,r,tint},i)=>{matrix.makeScale(r,r,r);matrix.setPosition(p);mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.set(tint));});
  mesh.userData.luminous=true;mesh.renderOrder=-4;mesh.computeBoundingSphere();return mesh;
}
/** 细线由成对的端点构成，每条枝脉都能透出后方的夜色。 */
function filaments(pairs:number[],colors:number[]):T.LineSegments{
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pairs,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const mesh=new T.LineSegments(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.65,toneMapped:false,depthWrite:false,blending:T.AdditiveBlending}));
  return mesh;
}
/** 绘制细粒整体光晕和独立的长短射线，亮度由纹理而非画面残留产生。 */
function flare(radius:number,color:string,rays=false):T.Sprite{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;const ctx=canvas.getContext('2d')!,h=96;
  const pixels=ctx.createImageData(192,192);
  for(let y=0;y<192;y++)for(let x=0;x<192;x++){
    const px=(x-h+.5)/h,py=(y-h+.5)/h,r=Math.hypot(px,py);
    let light=.75*Math.exp(-r*r/.004)+.24*Math.exp(-r*6.0);
    if(rays)for(let j=0;j<4;j++){
      const a=j*Math.PI/4+.075,along=Math.abs(px*Math.cos(a)+py*Math.sin(a)),across=Math.abs(-px*Math.sin(a)+py*Math.cos(a));
      light+=Math.exp(-across/(.012+.016*Math.exp(-along*8)))*Math.exp(-along*(j%2?5.3:3.1))*.59;
    }
    const i=(y*192+x)*4,value=Math.min(1,light)*(1-T.MathUtils.smoothstep(r,.77,1));
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;pixels.data[i+3]=Math.round(255*value**1.37);
  }
  ctx.putImageData(pixels,0,0);
  const mat=new T.SpriteMaterial({map:new T.CanvasTexture(canvas),color,transparent:true,depthWrite:false,toneMapped:false});
  const sprite=new T.Sprite(mat);sprite.scale.setScalar(radius);return sprite;
}
/** 四组枝轮各自可以拆开，树针按侧梢聚束，灯串沿完整树冠连续缠绕。 */
export function frostTier(level:number):T.Group{
  const group=new T.Group(),random=sequence(47+level*317),dots:Sample[]=[],pairs:number[]=[],colors:number[]=[];
  const rgb=new T.Color();
  /** 一段线只记录两个端点，方便与其它枝梢合批。 */
  function segment(a:T.Vector3,b:T.Vector3,tint:string):void{
    pairs.push(...a.toArray(),...b.toArray());rgb.set(tint);colors.push(rgb.r,rgb.g,rgb.b,rgb.r,rgb.g,rgb.b);
  }
  for(let row=0;row<5;row++){
    const tier=level*5+row,y=.39+tier*.229,count=Math.round(21-13*tier/20);
    for(let j=0;j<count;j++){
      const a=(j+random()*.36)*TAU/count+tier*2.39,length=radius(y)*(.80+.23*random()),sweep=(random()-.5)*.33;
      const dip=.12+.11*random(),h=y+.075*(random()-.5);
      /** 主梢从内侧略垂后重新翘起，侧梢沿主梢逐级变短。 */
      function branch(t:number,fan=0):T.Vector3{
        return polar(length*(.065+.935*t),h+.34*(1-t)-dip*Math.sin(t*Math.PI)+.026*t**4,a+sweep*t+fan);
      }
      let last=branch(.06);
      for(let k=1;k<=12;k++){
        const u=k/12,p=branch(u);segment(last,p,k%2?'#174d46':'#255750');last=p;
        for(const sign of [-1,1]){
          const spread=(.27-.17*u)*sign,end=branch(Math.min(1.09,u+.105),spread);
          end.y+=.04+.075*random();const stem=branch(Math.max(.04,u-.085));
          if(k%3===1)segment(stem,end,'#205c50');
          for(let m=0;m<5;m++){
            const t=(m+random())/5,point=stem.clone().lerp(end,t);
            point.x+=(random()-.5)*.044;point.y+=(random()-.5)*.064;point.z+=(random()-.5)*.044;
            const lit=random(),tint=lit>.984?'#e7d296':GREENS[Math.floor(random()*GREENS.length)];
            dots.push({p:point,r:(.0047+.009*random()**2)*(1-.27*level/3)*(.63+.52*Math.sin(j*3.73+row)**2),tint});
          }
        }
      }
    }
  }
  // 两条细灯串分别沿枝尖与树心上升，留下成片的暗部。
  for(let strand=0;strand<2;strand++){
    let last:T.Vector3|undefined;
    for(let i=0;i<=155;i++){
      const q=(level+i/155)/4,y=.40+4.65*q,a=TAU*((strand?2.23:3.72)*q+.09+strand*.39);
      const p=polar(radius(y)*(strand?.39:.95),y+.058*Math.sin(a*3),a);
      if(last&&strand===1)segment(last,p,'#43a99b');last=p;
      if(i%(strand?4:2)===0&&random()>.27)dots.push({p,r:strand?.010:.008+random()*.010,tint:strand?'#b9f3dc':random()<.22?'#e8a0a7':'#f6d291'});
    }
  }
  for(let thread=0;thread<3;thread++){
    let previous:T.Vector3|undefined;
    for(let i=0;i<=110;i++){
      const t=(level+i/110)/4,y=.30+4.84*t,a=t*TAU*(2.7+thread*.38)+thread*2.12;
      const r=radius(y)*(.172+.12*Math.sin(t*13+thread)),p=polar(r,y,a);
      if(previous)segment(previous,p,thread===0?'#a2ead2':'#4ca28e');
      if(i%3===0)dots.push({p,r:.008+.008*random(),tint:thread===0?'#d3f7d5':'#64bca1'});previous=p;
    }
  }
  group.add(filaments(pairs,colors),crystals(dots));
  // 背光的内枝遮住另一侧的挂件，外圈发光针叶仍然透空。
  const profile=Array.from({length:13},(_,i)=>{const y=.36+(level+i/12)*1.17;return new T.Vector2(radius(y)*(.58+.06*Math.cos(i*1.6)),y);});
  const inner=new T.Mesh(new T.LatheGeometry(profile,35),new T.MeshBasicMaterial({colorWrite:false,side:T.FrontSide,depthWrite:true}));inner.userData.luminous=true;inner.renderOrder=-2;group.add(inner);
  const n=13-level*2,baubles=new T.InstancedMesh(new T.SphereGeometry(1,16,12),new T.MeshPhysicalMaterial({color:0xffffff,roughness:.28,metalness:.47,clearcoat:.19}),n);
  const matrix=new T.Matrix4();
  for(let j=0;j<n;j++){
    const y=.48+1.14*level+random()*.99,a=(j+.42+random()*.27)*TAU/n+level*.80,p=polar(radius(y)*(.90+.12*random()),y,a);
    const r=(.043+.048*random())*(1-level*.10);
    matrix.makeScale(r,r*1.04,r);matrix.setPosition(p);baubles.setMatrixAt(j,matrix);baubles.setColorAt(j,rgb.set(['#97333f','#ddb978','#8ebfbd','#b95a68','#e2cca1'][j%5]));
  }
  baubles.computeBoundingSphere();group.add(baubles);return group;
}
/** 星顶与外围的淡金光芒由同一个三维位置驱动。 */
export function frostStar():T.Group{
  const group=new T.Group(),lamp=flare(1.34,'#ffe0a2',true);lamp.position.y=5.23;group.add(lamp);
  const core=new T.Mesh(new T.OctahedronGeometry(.035),new T.MeshBasicMaterial({color:'#fff4c9',toneMapped:false}));core.position.y=5.23;core.scale.y=1.45;core.userData.luminous=true;group.add(core);return group;
}
/** 冰蓝芒草依地形疏密分布，近处草尖和远处积雪映出两种不同的蓝。 */
export function frostMeadow():T.Group{
  const group=new T.Group(),random=sequence(735),pos:number[]=[],colors:number[]=[],stars:Sample[]=[];
  const bottom=new T.Color(),middle=new T.Color(),top=new T.Color();
  for(let clump=0;clump<9700;clump++){
    const a=random()*TAU,d=.25+Math.sqrt(random())*13.8,x=Math.sin(a)*d,z=Math.cos(a)*d;
    const ground=.024*Math.sin(x*.83+z*.69)+.041*Math.sin(z*1.08-x*.22);
    const shimmer=.5+.5*Math.cos(x*2.8+z*1.35+Math.sin(z)),brightness=.36+.55*shimmer;
    for(let j=0;j<3;j++){
      const X=x+(random()-.5)*.19,Z=z+(random()-.5)*.19,h=(.10+.32*random()**1.8)*(d<2?.60:1),w=.010+.014*random();
      const lean=.038+.12*Math.sin(x*1.45+z*.69)+.20*(random()-.5);bottom.set('#23384b');middle.set('#58758b').multiplyScalar(brightness);top.set(random()<.17?'#c5deea':'#91acc4').multiplyScalar(brightness);
      const tipX=X+lean,tipZ=Z+.037+random()*.085;
      pos.push(X-w,ground,Z,X+w,ground,Z,X+lean*.28+w*.47,ground+h*.61,Z+.02,X-w,ground,Z,X+lean*.28+w*.47,ground+h*.61,Z+.02,X+lean*.28-w*.48,ground+h*.61,Z+.015,X+lean*.28-w*.48,ground+h*.61,Z+.015,X+lean*.28+w*.47,ground+h*.61,Z+.02,tipX,ground+h,tipZ);
      for(const c of [bottom,bottom,middle,bottom,middle,middle,middle,middle,top])colors.push(c.r,c.g,c.b);
    }
    if(d<4.5&&random()<.046)stars.push({p:new T.Vector3(x,ground+.16+random()*.10,z),r:.011+random()*.025,tint:random()<.64?'#b7d9da':'#dfc696'});
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const air=new T.MeshBasicNodeMaterial({side:T.DoubleSide,toneMapped:false});
  air.colorNode=mix(attribute('color','vec3'),ink('#0b192c'),positionView.z.negate().smoothstep(14,23).mul(.97));
  const grass=new T.Mesh(g,air);grass.userData.luminous=true;
  const ground=new T.Mesh(new T.CircleGeometry(14.1,108),new T.MeshBasicMaterial({color:'#0c192d',toneMapped:false}));ground.rotation.x=-Math.PI/2;ground.position.y=-.04;
  group.add(ground,grass,crystals(stars));
  const brass=new T.MeshStandardMaterial({color:'#806044',metalness:.47,roughness:.45}),paper=new T.MeshBasicMaterial({color:'#f4c77e',toneMapped:false});
  for(const [x,z,size] of [[-1.51,1.17,.90],[.79,1.68,.72],[1.78,.47,.62]]){
    const lantern=new T.Group();lantern.position.set(x,.018,z);lantern.scale.setScalar(size);
    const shade=new T.Mesh(new T.CylinderGeometry(.123,.153,.25,8),paper);shade.position.y=.176;lantern.add(shade);
    for(const [height,radius] of [[.041,.165],[.315,.143]]){
      const trim=new T.Mesh(new T.CylinderGeometry(radius*.87,radius,.050,8),brass);trim.position.y=height;lantern.add(trim);
    }
    for(let k=0;k<4;k++){
      const a=k*Math.PI/2+.37,post=new T.Mesh(new T.CylinderGeometry(.009,.012,.252,5),brass);post.position.set(.136*Math.sin(a),.177,.136*Math.cos(a));lantern.add(post);
    }
    const glow=flare(.71,'#ffd29c');glow.position.y=.23;lantern.add(glow);group.add(lantern);
  }
  return group;
}
