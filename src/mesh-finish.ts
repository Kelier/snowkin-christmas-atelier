import * as T from 'three/webgpu';

/** 清除量化或收尖产生的零面积面，保持每条材质边界和全部逐点属性。 */
export function finishIndexedSurface(source:T.BufferGeometry):T.BufferGeometry {
  const positions=source.getAttribute('position'),index=source.getIndex();
  if(!index)throw new Error('角色表面需要索引');
  source.computeBoundingBox();
  const size=source.boundingBox!.getSize(new T.Vector3());
  const threshold=Math.max(size.x,size.y,size.z)**4*1e-22;
  const ranges=source.groups.length?source.groups:[{start:0,count:index.count,materialIndex:0}];
  const result=new T.BufferGeometry(),indices:number[]=[],original:number[]=[];
  const remap=new Int32Array(positions.count).fill(-1),sums=new Float64Array(positions.count*3);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(const range of ranges){
    const start=indices.length;
    for(let offset=range.start;offset<range.start+range.count;offset+=3){
      const i=index.getX(offset),j=index.getX(offset+1),k=index.getX(offset+2);
      a.fromBufferAttribute(positions,i);b.fromBufferAttribute(positions,j).sub(a);c.fromBufferAttribute(positions,k).sub(a);b.cross(c);
      if(b.lengthSq()<=threshold)continue;
      for(const old of [i,j,k]){
        if(remap[old]<0){remap[old]=original.length;original.push(old);}
        indices.push(remap[old]);sums[old*3]+=b.x;sums[old*3+1]+=b.y;sums[old*3+2]+=b.z;
      }
    }
    if(indices.length>start&&source.groups.length)result.addGroup(start,indices.length-start,range.materialIndex);
  }
  result.setIndex(indices);
  for(const [name,attribute] of Object.entries(source.attributes)){
    const values=new Float32Array(original.length*attribute.itemSize);
    original.forEach((old,i)=>{
      for(let axis=0;axis<attribute.itemSize;axis++)values[i*attribute.itemSize+axis]=attribute.getComponent(old,axis);
      if(name==='normal'){
        a.fromArray(values,3*i);
        // 保留造型师给定的平滑法线，只有零法线才从相邻有效面重建。
        if(a.lengthSq()<.01)a.fromArray(sums,3*old);
        a.normalize().toArray(values,3*i);
      }
    });
    result.setAttribute(name,new T.BufferAttribute(values,attribute.itemSize));
  }
  result.computeBoundingBox();result.computeBoundingSphere();return result;
}
