import type {Kind} from './family-data';
import {familyStudioShader} from './family-studio';
import type {CloudFrame,CloudPainter} from './cloud-painter';
import type {Volume} from './volume';
import {uploadBuffer} from './gpu-device';
import {chefStudioShader} from './chef-studio';
import source from './splat.wgsl?raw';

import {VERTEX_FLOATS} from './character-action';
const STUDIO_SOURCE=source.replace('// CHEF_STUDIO',chefStudioShader('wgsl'));
const STRIDE=4*VERTEX_FLOATS,DEPTH:GPUTextureFormat='depth24plus';
const ATTRIBUTES:GPUVertexAttribute[]=[
  {shaderLocation:0,offset:0,format:'float32x3'},{shaderLocation:1,offset:12,format:'float32x3'},
  {shaderLocation:2,offset:24,format:'float32x2'},{shaderLocation:3,offset:32,format:'float32x4'},{shaderLocation:4,offset:48,format:'float32x3'}
];
/** 实体和高斯共享材质、镜头与真实遮挡，实体用四倍多重采样平滑轮廓。 */
export async function createGpuPainter(canvas:HTMLCanvasElement,device:GPUDevice,volume:Volume,vertices:Float32Array,kind:Kind):Promise<CloudPainter>{
  const context=canvas.getContext('webgpu');if(!context)throw Error('此画布无法创建 WebGPU 上下文');
  const format=navigator.gpu.getPreferredCanvasFormat(),buffers:GPUBuffer[]=[];
  let depth:GPUTexture|undefined,colorTarget:GPUTexture|undefined,samples:GPUBuffer|undefined,disposed=false;
  /** 关闭近看时释放此视图独占的 GPU 资源。 */
  function dispose():void{
    if(disposed)return;disposed=true;context?.unconfigure();depth?.destroy();colorTarget?.destroy();samples?.destroy();
    for(const b of buffers)b.destroy();
  }
  try{
    const shader=device.createShaderModule({label:'曲面着色与高斯覆盖',code:STUDIO_SOURCE.replace('// FAMILY_STUDIO',familyStudioShader(kind,'wgsl'))});
    const bindings=device.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'uniform'}}]});
    const layout=device.createPipelineLayout({bindGroupLayouts:[bindings]});
    const depthState={format:DEPTH,depthWriteEnabled:true,depthCompare:'less-equal'} as const;
    const vertex:GPUVertexBufferLayout={arrayStride:STRIDE,attributes:ATTRIBUTES};
    const [solid,occluder,cloud]=await Promise.all([
      device.createRenderPipelineAsync({label:'奶娃实体三角网格',layout,primitive:{topology:'triangle-list'},multisample:{count:4},depthStencil:depthState,
        vertex:{module:shader,entryPoint:'surfaceVertex',buffers:[vertex]},fragment:{module:shader,entryPoint:'surfaceColor',targets:[{format}]}}),
      device.createRenderPipelineAsync({layout,primitive:{topology:'triangle-list'},depthStencil:depthState,
        vertex:{module:shader,entryPoint:'depthVertex',buffers:[{arrayStride:STRIDE,attributes:[ATTRIBUTES[0],ATTRIBUTES[4]]}]},
        fragment:{module:shader,entryPoint:'depthColor',targets:[{format,writeMask:0}]}}),
      device.createRenderPipelineAsync({label:'奶娃高斯着色',layout,primitive:{topology:'triangle-strip'},depthStencil:{...depthState,depthWriteEnabled:false},
        vertex:{module:shader,entryPoint:'splatVertex',buffers:[{...vertex,stepMode:'instance'}]},
        fragment:{module:shader,entryPoint:'splatColor',targets:[{format,blend:{
          color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]}})
    ]);
    const uniforms=device.createBuffer({size:240,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const geometry=uploadBuffer(device,vertices,GPUBufferUsage.VERTEX),index=uploadBuffer(device,volume.indices,GPUBufferUsage.INDEX);
    buffers.push(uniforms,geometry,index);const group=device.createBindGroup({layout:bindings,entries:[{binding:0,resource:{buffer:uniforms}}]});
    context.configure({device,format,alphaMode:'premultiplied'});const values=new Float32Array(60);
    /** 切换显示介质或调整像素颗粒时按需重建匹配的渲染目标。 */
    function draw(f:CloudFrame):void{
      const mesh=f.mode==='mesh';if(disposed||(!mesh&&!samples))return;
      const sampleCount=mesh?4:1;
      if(!depth||depth.width!==f.width||depth.height!==f.height||depth.sampleCount!==sampleCount){
        depth?.destroy();colorTarget?.destroy();
        const descriptor={size:[f.width,f.height],sampleCount,usage:GPUTextureUsage.RENDER_ATTACHMENT};
        depth=device.createTexture({...descriptor,format:DEPTH});colorTarget=mesh?device.createTexture({...descriptor,format}):undefined;
      }
      values.set([f.scaleX,f.scaleY,f.width,f.height,Math.sin(f.yaw),Math.cos(f.yaw),Math.sin(f.pitch),Math.cos(f.pitch),f.squash,f.radius,f.lift]);values.set(f.bones,12);
      device.queue.writeBuffer(uniforms,0,values);
      const commands=device.createCommandEncoder(),view=context!.getCurrentTexture().createView();
      const pass=commands.beginRenderPass({colorAttachments:[{view:colorTarget?.createView()??view,resolveTarget:mesh?view:undefined,loadOp:'clear',storeOp:mesh?'discard':'store',clearValue:{r:0,g:0,b:0,a:0}}],
        depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
      pass.setBindGroup(0,group);pass.setPipeline(mesh?solid:occluder);pass.setVertexBuffer(0,geometry);pass.setIndexBuffer(index,'uint32');pass.drawIndexed(volume.indices.length);
      if(!mesh&&samples){pass.setPipeline(cloud);pass.setVertexBuffer(0,samples);pass.draw(4,f.points);}
      pass.end();device.queue.submit([commands.finish()]);
    }
    return {backend:'WebGPU',upload(data){const next=uploadBuffer(device,data,GPUBufferUsage.VERTEX);samples?.destroy();samples=next;},draw,dispose};
  }catch(error){dispose();throw error;}
}
