/// <reference types="@webgpu/types" />
type LostListener=(info:GPUDeviceLostInfo)=>void;
const LISTENERS=new WeakMap<GPUDevice,Set<LostListener>>();
/** 从已初始化的 Three 渲染器取得实际使用的设备，避免多开一份显存上下文。 */
export function rendererDevice(backend:object):GPUDevice|undefined{
  const current=backend as {isWebGPUBackend?:boolean;device?:GPUDevice};
  return current.isWebGPUBackend?current.device:undefined;
}
/** 多个画布共用设备时统一处理设备丢失，已经关闭的面板可以注销监听。 */
export function onDeviceLost(device:GPUDevice,listener:LostListener):()=>void{
  let listeners=LISTENERS.get(device);
  if(!listeners){
    listeners=new Set();LISTENERS.set(device,listeners);
    const targets=listeners;
    void (async()=>{const reason=await device.lost;for(const fn of [...targets])fn(reason);targets.clear();})();
  }
  listeners.add(listener);
  return ()=>listeners.delete(listener);
}
/** 按实际数组长度分配四字节对齐的不可变顶点或索引缓冲。 */
export function uploadBuffer(device:GPUDevice,bytes:Float32Array|Uint32Array,usage:GPUBufferUsageFlags):GPUBuffer{
  const buffer=device.createBuffer({size:bytes.byteLength,usage,mappedAtCreation:true});
  new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength));buffer.unmap();return buffer;
}
