import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Vector3,type Mesh,type TypedArray} from 'three/webgpu';
import {deform,relax} from '../src/elastic';
import {loadFigureLibrary,readFigure} from '../src/mesh-library';
import {makeToy} from '../src/objects';
import {DEFAULT_COLORS,FAMILY,KINDS,LABELS,type FamilyKind,type Kind} from '../src/state';

/** 只散列属性使用的字节，避免将相邻模型的数据计入同一个指纹。 */
function fingerprint(array:TypedArray):string{
  return createHash('sha256').update(Buffer.from(array.buffer,array.byteOffset,array.byteLength)).digest('hex');
}
/** 由烘焙器实际交付的压缩包构建角色，再从正常创建入口验证绘制、配色和回弹。 */
function verify(kind:Kind):string{
  const mesh=makeToy({kind,color:DEFAULT_COLORS[kind]}),g=mesh.geometry,pos=g.getAttribute('position'),normal=g.getAttribute('normal'),index=g.getIndex();
  /** 错误消息指出角色和失败项目，便于回到对应配方。 */
  function assert(condition:boolean,label:string):asserts condition{if(!condition)throw new Error(LABELS[kind]+' · '+label);}
  assert(!!index&&index.count%3===0,'三角形索引');
  g.computeBoundingBox();const size=g.boundingBox!.getSize(new Vector3());
  assert(Math.min(size.x,size.y,size.z)>0,'包围盒');
  const eps=Math.max(size.x,size.y,size.z)**4*1e-22;
  const used=new Uint8Array(pos.count),a=new Vector3(),b=new Vector3(),c=new Vector3();
  for(const attr of Object.values(g.attributes))assert(attr.count===pos.count&&attr.array.every(Number.isFinite),'顶点属性');
  for(let i=0;i<index.count;i+=3){
    const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    for(const id of ids){assert(Number.isInteger(id)&&id>=0&&id<pos.count,'索引越界');used[id]=1;}
    a.fromBufferAttribute(pos,ids[0]);b.fromBufferAttribute(pos,ids[1]).sub(a);c.fromBufferAttribute(pos,ids[2]).sub(a);
    assert(b.cross(c).lengthSq()>eps,'退化三角面');
  }
  assert(used.every(x=>x===1),'未引用顶点');
  for(let i=0;i<pos.count;i++)assert(Math.abs(a.fromBufferAttribute(normal,i).length()-1)<.012,'单位法线');
  let cursor=0;const materials=Array.isArray(mesh.material)?mesh.material:[mesh.material];
  for(const group of g.groups){assert(group.start===cursor&&group.count%3===0&&!!materials[group.materialIndex??0],'材质分组');cursor+=group.count;}
  assert(cursor===index.count,'材质覆盖');
  const signature=fingerprint(pos.array),topology=fingerprint(index.array);
  if(FAMILY.some(id=>id===kind)){
    const packed=readFigure(kind as FamilyKind);assert(!!packed&&fingerprint(packed.geo.getAttribute('position').array)===signature,'交付模型包');packed.geo.dispose();
  }
  for(let color=0;color<7;color++){
    const variant=makeToy({kind,color});assert(fingerprint(variant.geometry.getIndex()!.array)===topology&&fingerprint(variant.geometry.getAttribute('position').array)===signature,'七种配色共用拓扑');variant.geometry.dispose();
  }
  const twin:Mesh=makeToy({kind,color:DEFAULT_COLORS[kind]});deform(mesh,.9,.17,.2);let travel=0;
  for(let i=0;i<pos.count;i++){
    a.fromBufferAttribute(pos,i);travel=Math.max(travel,mesh.getVertexPosition(i,b).distanceTo(a));
    assert(twin.getVertexPosition(i,c).equals(a),'实例形态串扰');
  }
  assert(Number.isFinite(travel)&&travel>.001,'形变幅度');relax(mesh);
  for(let i=0;i<pos.count;i++)assert(mesh.getVertexPosition(i,b).equals(a.fromBufferAttribute(pos,i)),'静止位置复原');
  console.log(LABELS[kind],pos.count+' 顶点',index.count/3+' 面');g.dispose();twin.geometry.dispose();return signature;
}
const pack=await readFile('public/figures-v1.pack');
(globalThis as typeof globalThis & {embeddedFigurePack:string}).embeddedFigurePack='data:application/octet-stream;base64,'+pack.toString('base64');
await loadFigureLibrary();
if(new Set(KINDS.map(verify)).size!==KINDS.length)throw new Error('发现相同的角色网格');
console.log('20 款网格和 140 个配色实例验证通过');
