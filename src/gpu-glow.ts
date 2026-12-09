import {Matrix4,SRGBColorSpace,Color} from 'three';
import type {LightPainter} from './stage-lights';
import type {LightScore} from './light-score';
import {onDeviceLost,uploadBuffer} from './gpu-device';
import shader from './stage-glow.wgsl?raw';

/** 在工作室主设备上批量投影灯串、星尘与烟花，复用既有粒子编排。 */
export async function makeGpuGlow(score:LightScore,device:GPUDevice,onLost:()=>void):Promise<LightPainter>{
  const canvas=document.createElement('canvas'),context=canvas.getContext('webgpu');
  if(!context)throw Error('无法创建星尘画布');
  const format=navigator.gpu.getPreferredCanvasFormat(),module=device.createShaderModule({code:shader});
  const binding=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{hasDynamicOffset:true,minBindingSize:144}}]});
  const pipeline=await device.createRenderPipelineAsync({label:'工作室高斯星尘',layout:device.createPipelineLayout({bindGroupLayouts:[binding]}),
    vertex:{module,entryPoint:'vertexMain',buffers:[{arrayStride:40,stepMode:'instance',attributes:[
      {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},{shaderLocation:2,offset:24,format:'float32x4'}
    ]}]},primitive:{topology:'triangle-strip'},fragment:{module,entryPoint:'fragmentMain',targets:[{format,blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}
    }}]}});
  const chunk=Math.ceil(144/device.limits.minUniformBufferOffsetAlignment)*device.limits.minUniformBufferOffsetAlignment;
  const values=new Float32Array(chunk*score.clouds.length/4),modelView=new Matrix4(),tint=new Color();
  const total=score.clouds.reduce((n,c)=>n+c.dots.length,0),dots=new Float32Array(total*10),offsets:number[]=[];
  let idx=0;
  for(const cloud of score.clouds){offsets.push(idx);for(const dot of cloud.dots){
    const offset=idx++*10;dot.position.toArray(dots,offset);dot.size.toArray(dots,offset+3);dot.color.getRGB(tint,SRGBColorSpace);
    dots.set([tint.r,tint.g,tint.b,dot.alpha],offset+6);
  }}
  context.configure({device,format,alphaMode:'premultiplied'});
  const particles=uploadBuffer(device,dots,GPUBufferUsage.VERTEX);
  const transforms=device.createBuffer({size:values.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const group=device.createBindGroup({layout:binding,entries:[{binding:0,resource:{buffer:transforms,size:144}}]});
  const off=onDeviceLost(device,onLost);
  return {canvas,
    resize(width,height){if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}},
    paint(camera){
      score.world.updateMatrixWorld(true);
      const commands=device.createCommandEncoder(),pass=commands.beginRenderPass({colorAttachments:[{
        view:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]
      }]});pass.setPipeline(pipeline);pass.setVertexBuffer(0,particles);let count=0;
      for(const [i,cloud] of score.clouds.entries()){
        if(!cloud.anchor.visible||(!score.tree.visible&&cloud.anchor.parent===score.tree)||cloud.opacity<=0)continue;
        const start=i*chunk/4;modelView.multiplyMatrices(camera.matrixWorldInverse,cloud.anchor.matrixWorld).toArray(values,start);
        camera.projectionMatrix.toArray(values,start+16);values.set([canvas.width,canvas.height,cloud.opacity,0],start+32);
        pass.setBindGroup(0,group,[i*chunk]);pass.draw(4,cloud.dots.length,0,offsets[i]);count+=cloud.dots.length;
      }
      pass.end();device.queue.writeBuffer(transforms,0,values);device.queue.submit([commands.finish()]);return count;
    },
    dispose(){off();context.unconfigure();particles.destroy();transforms.destroy();}
  };
}
