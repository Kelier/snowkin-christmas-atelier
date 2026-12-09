import * as T from 'three/webgpu';

const TAU=Math.PI*2;
const HEIGHTS=[.69,1.75,2.77,3.75];
const WIDTHS=[1.98,1.59,1.15,.72];
const COUNTS=[8,5,3,1];
const AZIMUTHS=[.32,-.13,.61,-.41];
const FOREST=['#477064','#486c5f','#759180','#527a71','#5d847c','#829b88'];
const UP=new T.Vector3(0,1,0);

/** 固定枝序，来回换树仍保留同一组可拾取枝位。 */
function variation(seed:number):number{
  const n=Math.sin(seed*91.07+13.96)*14228.91;return n-Math.floor(n);
}
/** 将枝位挂在外侧枝梢，避开树干并让相邻角色错落。 */
export function balsamSeat(level:number,index:number){
  const angle=TAU*index/COUNTS[level]+AZIMUTHS[level];
  const radius=WIDTHS[level]*(1.00+.070*variation(index+23*level));
  const y=HEIGHTS[level]+.14*(variation(4+index*5+level)-.45);
  return {x:Math.sin(angle)*radius,y,z:Math.cos(angle)*radius,angle,size:[.67,.60,.52,.47][level]};
}
/** 一根主梢、两排侧梢与各自成对的针叶，所有枝条实例共用同一面集。 */
function sprayGeometry():T.BufferGeometry{
  const vertices:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
  const stem=new T.Color('#6f6046'),needle=new T.Color('#b6c3ae'),tip=new T.Color('#e0ddba');
  const forward=new T.Vector3(),side=new T.Vector3(),normal=new T.Vector3();
  /** 扁针从根部逐渐展宽，再收为单尖；纵向明暗形成一条叶脊。 */
  function blade(a:T.Vector3,b:T.Vector3,width:number,base:T.Color,end:T.Color):void{
    forward.subVectors(b,a).normalize();side.crossVectors(UP,forward).normalize();normal.crossVectors(forward,side).normalize();
    const i=vertices.length/3;
    const middle=a.clone().lerp(b,.44);
    for(const [p,shade,lean] of [[a,base,0],[middle.clone().addScaledVector(side,-width),base,-.32],[middle.clone().addScaledVector(normal,width*.48),end,0],[middle.clone().addScaledVector(side,width),base,.32],[b,end,0]] as const){
      vertices.push(p.x,p.y,p.z);colors.push(shade.r,shade.g,shade.b);
      const n=normal.clone().addScaledVector(side,lean).normalize();normals.push(n.x,n.y,n.z);
    }
    indices.push(i,i+1,i+2,i,i+2,i+3,i+1,i+4,i+2,i+2,i+4,i+3);
  }
  /** 自然枝梢中段略垂，末端寻光上翘。 */
  function axis(t:number):T.Vector3{return new T.Vector3(.026*Math.sin(t*4),-.145*Math.sin(Math.PI*t)+.076*t*t,t);}
  for(let i=0;i<12;i++){
    const t=i/12;blade(axis(t),axis((i+1)/12),.012*(1-.67*t),stem,needle);
  }
  for(let j=0;j<10;j++)for(const sign of [-1,1]){
    const t=.068+j*.084+(sign>0?.017:0),a=axis(t);
    const reach=(.136+.145*Math.sin(Math.PI*t))*(1-.67*t),length=.10+.155*(1-t);
    const b=a.clone().add(new T.Vector3(sign*reach,.033+.02*variation(j),length));
    blade(a,b,.030*(1-.45*t),needle,tip);
    for(let k=0;k<7;k++)for(const hand of [-1,1]){
      const u=(k+.35)/7,root=a.clone().lerp(b,u);
      const len=(.061+.038*(1-u))*(1-.25*t);
      const point=root.clone().add(new T.Vector3(sign*len*(hand>0?1.05:.01),len*(.08+.42*variation(37*j+5*k+sign)),len*(hand<0?1.05:.12)));
      blade(root,point,.012+.006*(1-t),needle,tip);
    }
    const end=axis(Math.min(1.08,t+.165));blade(axis(t+.04),end,.012,needle,tip);
  }
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(vertices,3));mesh.setAttribute('normal',new T.Float32BufferAttribute(normals,3));mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));mesh.setIndex(indices);return mesh;
}
/** 每级错开三层枝轮；最低一轮有专门承托角色的主枝。 */
export function balsamTier(level:number):T.Group{
  const group=new T.Group(),mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,side:T.DoubleSide});
  const poses:{angle:number;radius:number;y:number;seed:number}[]=[];
  const n=COUNTS[level],radius=WIDTHS[level],base=HEIGHTS[level];
  for(let i=0;i<n;i++){
    const seat=balsamSeat(level,i);
    poses.push({angle:seat.angle,radius:Math.hypot(seat.x,seat.z)*1.09,y:seat.y-.073,seed:i+level*60});
  }
  for(let row=0;row<3;row++){
    const count=[13,12,9,7][level]-row;
    for(let i=0;i<count;i++){
      const seed=439*level+27*row+i;
      poses.push({angle:TAU*(i+.39*row+variation(seed)*.27)/count+level*.62,
        y:base+.026+.31*row+.20*(variation(seed+13)-.5),
        radius:Math.max(.20,radius*(1.05+.13*(variation(seed+8)-.45))-.225*row),seed});
    }
  }
  const leaf=new T.InstancedMesh(sprayGeometry(),mat,poses.length),dummy=new T.Object3D();
  poses.forEach((p,i)=>{
    const rootY=p.y+.24+.095*p.radius;
    dummy.position.set(.043*Math.sin(p.angle+level),rootY,.043*Math.cos(p.angle+level));
    const reach=Math.hypot(p.radius,rootY-p.y);
    dummy.rotation.set(0,0,0);dummy.rotateY(p.angle);dummy.rotateX(Math.atan2(rootY-p.y,p.radius)+.07);dummy.rotateZ((variation(p.seed+44)-.5)*.41);
    dummy.scale.set(reach*(1.19+.26*variation(p.seed)),reach,reach);dummy.updateMatrix();
    leaf.setMatrixAt(i,dummy.matrix);leaf.setColorAt(i,new T.Color(FOREST[Math.floor(variation(p.seed+59)*FOREST.length)]));
  });
  leaf.userData.foliage=true;leaf.computeBoundingSphere();group.add(leaf);
  const trunkHeight=level===3?1.15:1.10;
  const trunk=new T.Mesh(new T.CylinderGeometry(.047-level*.009,.069-level*.011,trunkHeight,13),new T.MeshStandardMaterial({color:'#655340',roughness:.93}));
  trunk.position.y=base+trunkHeight*.47;group.add(trunk);return group;
}
/** 织带顺着一侧树冠折返，分段随枝层拆开，连续纹路和滚边一起转折。 */
export function velvetFall(level:number):T.Mesh{
  const path=new T.CatmullRomCurve3([
    [-.04,4.99,.10],[.15,4.67,.25],[.13,4.19,.58],[-.34,3.83,.68],[-.67,3.39,.72],[-.41,3.06,1.07],[.14,2.80,1.23],[.54,2.51,1.22],[.51,2.13,1.50],[-.09,1.87,1.55],[-.89,1.66,1.53],[-1.23,1.30,1.33],[-1.21,.88,1.64],[-1.38,.54,1.71]
  ].map(([x,y,z])=>new T.Vector3(x,y,z)));
  const stops=[1,.69,.415,.19,0],v:number[]=[],c:number[]=[],ids:number[]=[],rows=33;
  const silk=new T.Color('#792d3c'),warp=new T.Color('#a74952'),edge=new T.Color('#ba8061'),shade=new T.Color();
  for(let j=0;j<=rows;j++){
    const t=T.MathUtils.lerp(stops[level+1],stops[level],j/rows),p=path.getPointAt(t),dir=path.getTangentAt(t);
    const across=new T.Vector3(-dir.y,dir.x,0).normalize().applyAxisAngle(dir,.43*Math.sin(t*19)+1.26*Math.cos(t*31));
    const normal=across.clone().cross(dir).normalize();
    const half=.071+.029*Math.sin(t*Math.PI);
    for(const [col,u] of [-1,-.93,-.51,0,.54,.93,1].entries()){
      const pt=p.clone().addScaledVector(across,half*u).addScaledVector(normal,.023*(1-u*u)+.009*Math.sin(4*u+t*16));
      if(t>.96)pt.y+=.085*(1-Math.abs(u))*(t-.96)/.04;
      v.push(pt.x,pt.y,pt.z);shade.copy(col===0||col===6?edge:silk);if(col>0&&col<6)shade.lerp(warp,.17+.15*Math.cos(u*3+t*4));c.push(shade.r,shade.g,shade.b);
      if(j&&col){const k=j*7+col;ids.push(k-8,k-1,k,k-8,k,k-7);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(ids);g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,roughness:.79,sheen:.54,sheenColor:'#a1525e',sheenRoughness:.82}));
}
