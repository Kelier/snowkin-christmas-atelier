import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {MeshoptSimplifier} from 'meshoptimizer';
import {FAMILY} from '../src/family-data';
/** 压缩近看网格为远处枝位所需的细节，保留每张纹理接缝的坐标。 */
async function bake():Promise<void>{
  await MeshoptSimplifier.ready;
  for(const kind of FAMILY){
    const dir='public/portraits/'+kind;
    const source=gunzipSync(await readFile(dir+'.vol.gz'));
    const v=source.readUInt32LE(0),n=source.readUInt32LE(4),storage=source.buffer as ArrayBuffer,o=source.byteOffset;
    const pos=new Float32Array(storage,o+8,3*v),uv=new Float32Array(storage,o+8+12*v,2*v),ix=new Uint32Array(storage,o+8+20*v,n);
    const [indices]=MeshoptSimplifier.simplify(ix,pos,3,Math.max(2400,Math.floor(n*.20/3)*3),.05);
    const [map,count]=MeshoptSimplifier.compactMesh(indices),positions=new Float32Array(count*3),coords=new Float32Array(count*2);
    for(let i=0;i<v;i++){const next=map[i];if(next>=count)continue;positions.set(pos.subarray(i*3,i*3+3),next*3);coords.set(uv.subarray(i*2,i*2+2),next*2);}
    const header=Buffer.alloc(8);header.writeUInt32LE(count);header.writeUInt32LE(indices.length,4);
    await writeFile(dir+'.lod.gz',gzipSync(Buffer.concat([header,Buffer.from(positions.buffer),Buffer.from(coords.buffer),Buffer.from(indices.buffer,indices.byteOffset,indices.byteLength)])));
  }
}
await bake();
