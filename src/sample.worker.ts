import {VERTEX_FLOATS} from './character-action';
/** 按三角形面积分层采样，并插值模型的平滑法线及材质。每个点固定在同一块曲面上。 */
self.onmessage=(event:MessageEvent<{vertices:Float32Array;indices:Uint32Array;count:number}>)=>{
  const {vertices,indices,count}=event.data,n=indices.length/3,cdf=new Float64Array(n);
  let total=0,seed=928471;
  /** 固定随机种子让同一角色的颗粒在旋转时保持稳定。 */
  function random():number{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  for(let f=0;f<n;f++){
    const i=indices[f*3]*VERTEX_FLOATS,j=indices[f*3+1]*VERTEX_FLOATS,k=indices[f*3+2]*VERTEX_FLOATS;
    const a=vertices[j]-vertices[i],b=vertices[j+1]-vertices[i+1],c=vertices[j+2]-vertices[i+2];
    const d=vertices[k]-vertices[i],e=vertices[k+1]-vertices[i+1],g=vertices[k+2]-vertices[i+2];
    total+=.5*Math.hypot(b*g-c*e,c*d-a*g,a*e-b*d);cdf[f]=total;
  }
  const samples=new Float32Array(count*VERTEX_FLOATS);let face=0,destination=0;
  for(let s=0;s<count;s++){
    const target=(s+random())*total/count;while(face<n-1&&cdf[face]<target)face++;
    const u=Math.sqrt(random()),v=random(),a=1-u,b=u*(1-v),c=u*v;
    const i=indices[face*3]*VERTEX_FLOATS,j=indices[face*3+1]*VERTEX_FLOATS,k=indices[face*3+2]*VERTEX_FLOATS,o=destination*VERTEX_FLOATS;
    for(let t=0;t<VERTEX_FLOATS;t++)samples[o+t]=a*vertices[i+t]+b*vertices[j+t]+c*vertices[k+t];
    // 与整万档互质的步长让任意绘制前缀都覆盖全身。
    destination=(destination+7927)%count;
  }
  self.postMessage({samples,area:total},{transfer:[samples.buffer]});
};
export {};
