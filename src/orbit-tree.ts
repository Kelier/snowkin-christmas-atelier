import * as T from 'three/webgpu';

export const ORBIT_SHAPE=3;
const HEIGHT=5.04;
const PALETTE=['#fff2c9','#bddbd1','#e7abc0','#b9cedd','#ebc590'];
const PI2=Math.PI*2;

/** 在同一条收束螺线上定位灯带、珍珠及星尘。 */
export function orbitPoint(t:number,offset=0):T.Vector3{
  const radius=.07+2.25*Math.pow(1-t,1.04),angle=t*PI2*5.35+.44+offset;
  return new T.Vector3(Math.sin(angle)*radius,.24+t*HEIGHT,Math.cos(angle)*radius);
}

/** 沿带身设置很小的扭转，使丝带转到侧面时自然变细。 */
function ribbon(low:number,high:number):T.Mesh{
  const vertices:number[]=[],colors:number[]=[],index:number[]=[];
  const rail=new T.Color(),edge=new T.Color('#fff2c7');
  const steps=108;
  for(let i=0;i<=steps;i++){
    const t=low+(high-low)*i/steps,p=orbitPoint(t),angle=t*PI2*5.35+.44;
    const width=.036+.014*Math.sin(t*13+1),bank=.8*Math.cos(angle*1.48);
    rail.set(PALETTE[Math.floor(t*16)%PALETTE.length]);
    for(const [side,y,tint] of [[-1,-.45,rail],[.58,.68,rail],[1,.78,edge]] as const){
      const radial=side*width*Math.cos(bank);
      vertices.push(p.x+Math.sin(angle)*radial,p.y+width*(side*Math.sin(bank)+y),p.z+Math.cos(angle)*radial);
      colors.push(tint.r,tint.g,tint.b);
    }
    if(i){const n=i*3;for(let col=0;col<2;col++){const a=n-3+col;index.push(a,a+3,a+1,a+3,a+4,a+1);}}
  }
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));geometry.setIndex(index);geometry.computeVertexNormals();
  return new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,metalness:.32,roughness:.37,emissive:'#a78060',emissiveIntensity:.50}));
}

/** 灯芯实际位于丝带边缘，前侧会发亮，背侧能被奶蛙遮住。 */
function filament(level:number):T.Mesh{
  const path:T.Vector3[]=[];
  for(let i=0;i<=92;i++){
    const t=(level+i/92)/4,angle=t*PI2*5.35+.44,p=orbitPoint(t);
    p.x+=.039*Math.sin(angle);p.z+=.039*Math.cos(angle);p.y+=.012;path.push(p);
  }
  const material=new T.MeshBasicMaterial({color:'#ffe1ab',toneMapped:false});
  const wire=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(path),100,.012,5,false),material);
  wire.userData.luminous=true;return wire;
}

/** 固定的采样序列在拖动和回弹时保持每个亮点的三维位置。 */
function sample(index:number,salt:number):number{
  const value=Math.sin(index*127.1+salt*311.7)*43758.5453;
  return value-Math.floor(value);
}

/** 将一层的星尘合成一次实例绘制，前后粒子由深度缓冲遮挡。 */
function stardust(level:number):T.InstancedMesh{
  const count=310-level*24;
  const batch=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({toneMapped:false}),count);
  const matrix=new T.Object3D(),tint=new T.Color();
  for(let i=0;i<count;i++){
    const n=i+level*count,t=(level+sample(n,2))/4,p=orbitPoint(t);
    const spread=.075+.17*sample(n,3)**3;
    matrix.position.set(p.x+(sample(n,4)-.5)*spread*2,p.y+(sample(n,5)-.5)*spread*1.65,p.z+(sample(n,6)-.5)*spread*2);
    const size=.004+.015*sample(n,7)**4;matrix.scale.set(size,size*(i%17===0?2.1:1),size);matrix.updateMatrix();
    batch.setMatrixAt(i,matrix.matrix);tint.set(PALETTE[i%5]).multiplyScalar(.44+.53*sample(n,8));batch.setColorAt(i,tint);
  }
  return batch;
}

/** 将少量有体积的装饰珠和切面晶石穿在丝带下缘。 */
function beads(level:number,crystal:boolean):T.InstancedMesh{
  const count=crystal?4:8;
  const geometry=crystal?new T.OctahedronGeometry(1,0):new T.SphereGeometry(1,16,12);
  const material=new T.MeshPhysicalMaterial({roughness:crystal?.25:.35,metalness:crystal?.2:.16,clearcoat:.17,clearcoatRoughness:.3});
  const result=new T.InstancedMesh(geometry,material,count),matrix=new T.Object3D(),color=new T.Color();
  for(let i=0;i<count;i++){
    const t=(level+(i+(crystal?.71:.34))/count)/4,p=orbitPoint(t),r=(.046+.035*sample(i+level,12))*(1-t*.47);
    matrix.position.copy(p);matrix.position.y-=r+.022;matrix.rotation.y=i*1.5;
    matrix.scale.set(r,r*(crystal?1.62:1),r);matrix.updateMatrix();result.setMatrixAt(i,matrix.matrix);
    color.set(PALETTE[(i+level+(crystal?2:0))%5]);result.setColorAt(i,color);
  }
  return result;
}

/** 星尖的局部辉光随三维位置移动，画面其余部分保持清晰。 */
function softFlare():T.Sprite{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d')!,gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'rgba(255,246,207,.90)');gradient.addColorStop(.13,'rgba(255,231,172,.42)');
  gradient.addColorStop(.38,'rgba(247,204,152,.12)');gradient.addColorStop(1,'rgba(247,204,152,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const glow=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));
  glow.scale.set(1.24,1.24,1);return glow;
}

/** 用八枚有棱面的星芒组成树顶，近景中可见暖白与浅金两个面。 */
function topper():T.Group{
  const group=new T.Group(),v:number[]=[],c:number[]=[];
  const front=[0,0,.12],back=[0,0,-.12],loop:number[][]=[];
  for(let i=0;i<16;i++){
    const a=Math.PI/2-i*Math.PI/8,r=i%2?.092:i%4===0?.36:.19;
    loop.push([Math.cos(a)*r,Math.sin(a)*r*1.25,0]);
  }
  for(let i=0;i<16;i++){
    const face=new T.Color(i%2?'#e0bd83':'#fff4ce'),next=loop[(i+1)%16];
    v.push(...front,...next,...loop[i],...back,...loop[i],...next);
    for(let j=0;j<6;j++)c.push(face.r,face.g,face.b);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setAttribute('color',new T.Float32BufferAttribute(c,3));geo.computeVertexNormals();
  const star=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,metalness:.4,roughness:.32,emissive:'#e0a956',emissiveIntensity:.38}));
  const lantern=new T.PointLight('#ffdf9d',3.2,3.4,2);lantern.position.set(.08,-.22,.33);group.add(lantern);
  star.rotation.y=.24;star.rotation.z=.12;group.add(star,softFlare());
  group.position.y=5.49;return group;
}

/** 分为四个可展开的区段，整树时各区段首尾相接。 */
export function orbitTree():T.Group{
  const tree=new T.Group();
  for(let level=0;level<4;level++){
    const band=ribbon(level/4,(level+1)/4);band.userData.level=level;
    band.add(filament(level),stardust(level),beads(level,false),beads(level,true));tree.add(band);
  }
  const cap=new T.Group();cap.add(topper());cap.userData.level=4;tree.add(cap);return tree;
}

/** 两圈细金属线勾出底座，同时保持中心通透。 */
export function orbitBase():T.Mesh{
  const material=new T.MeshStandardMaterial({color:'#d8ba9d',metalness:.53,roughness:.36,emissive:'#97704e',emissiveIntensity:.46});
  const base=new T.Mesh(new T.TorusGeometry(2.38,.018,8,144),material);base.rotation.x=-Math.PI/2;base.position.y=-.014;
  const inner=new T.Mesh(new T.TorusGeometry(2.18,.012,8,128),material);inner.position.z=.032;base.add(inner);return base;
}
