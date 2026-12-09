import {Scene,WebGLRenderer,type PerspectiveCamera} from 'three';
import {SparkRenderer,SplatMesh} from '@sparkjsdev/spark';
import type {LightScore} from './light-score';
import type {LightPainter} from './stage-lights';

/** Spark 在独立的低分辨率透明画布中合成高斯光场。 */
export async function makeSparkPainter(score:LightScore,wake:()=>void):Promise<LightPainter>{
  const renderer=new WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:true,powerPreference:'low-power'});
  renderer.setClearColor(0,0);renderer.setPixelRatio(1);
  const scene=new Scene(),spark=new SparkRenderer({renderer,onDirty:wake,enableLod:false,maxStdDev:3.2});
  scene.add(spark);
  const meshes:SplatMesh[]=[];
  try{
    for(const c of score.clouds){
      const mesh=new SplatMesh({constructSplats:packed=>{
        for(const d of c.dots)packed.pushSplat(d.position,d.size,d.rotation,d.alpha,d.color);
      }});
      c.anchor.add(mesh);meshes.push(mesh);
    }
    await Promise.all(meshes.map(m=>m.initialized));
  }catch(error){dispose();throw error;}
  /** 回收排序器、纹理和独立的 WebGL 上下文。 */
  function dispose():void{
    for(const mesh of meshes){mesh.removeFromParent();mesh.dispose();}
    spark.dispose();renderer.dispose();renderer.forceContextLoss();
  }
  return {
    canvas:renderer.domElement,
    resize(w,h){renderer.setSize(w,h,false);},
    paint(camera:PerspectiveCamera){
      if(score.world.parent!==scene)scene.add(score.world);
      for(let i=0;i<meshes.length;i++)meshes[i].opacity=score.clouds[i].opacity;
      renderer.render(scene,camera);return spark.activeSplats;
    },dispose
  };
}
