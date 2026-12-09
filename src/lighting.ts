import * as T from 'three/webgpu';
let map:T.DataTexture|null=null;
/** 合成线性 HDR 摄影棚环境，宽灯箱在瞳孔、皮肤和不锈钢上形成不同的反射。 */
function environment():T.DataTexture{
  if(map)return map;
  const w=512,h=256,pixels=new Uint16Array(w*h*4);
  const boxes=[
    {n:new T.Vector3(.73,.93,.38).normalize(),width:.85,height:.62,power:3.9,color:[1,.975,.93]},
    {n:new T.Vector3(-.63,.48,-.68).normalize(),width:.36,height:.68,power:2.3,color:[.87,.94,1]},
    {n:new T.Vector3(-.52,.25,.82).normalize(),width:.56,height:.76,power:2.15,color:[.97,.985,1]}
  ].map(b=>{const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),b.n).normalize();return {...b,right,up:new T.Vector3().crossVectors(b.n,right).normalize()};});
  const dir=new T.Vector3();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const phi=(x+.5)/w*Math.PI*2-Math.PI,lat=((y+.5)/h-.5)*Math.PI;
    dir.set(Math.cos(phi)*Math.cos(lat),Math.sin(lat),Math.sin(phi)*Math.cos(lat));
    const sky=.045+.10*Math.max(dir.y,0)+.052*Math.max(-dir.y,0),rgb=[sky,sky*.96,sky*.91];
    for(const b of boxes){const facing=dir.dot(b.n);if(facing<.45)continue;
      const u=Math.abs(dir.dot(b.right)/facing)/b.width,v=Math.abs(dir.dot(b.up)/facing)/b.height;
      const k=(1-T.MathUtils.smoothstep(Math.hypot(u,v),.27,1.22))*b.power;
      for(let j=0;j<3;j++)rgb[j]+=k*b.color[j];
    }
    const i=(y*w+x)*4;for(let j=0;j<3;j++)pixels[i+j]=T.DataUtils.toHalfFloat(rgb[j]);pixels[i+3]=T.DataUtils.toHalfFloat(1);
  }
  map=new T.DataTexture(pixels,w,h,T.RGBAFormat,T.HalfFloatType);map.mapping=T.EquirectangularReflectionMapping;map.minFilter=T.LinearFilter;map.magFilter=T.LinearFilter;map.colorSpace=T.LinearSRGBColorSpace;map.needsUpdate=true;return map;
}
const KEY_DIRECTION=new T.Vector3(3.4,6.6,2.3);
export const SHADOW_SLOPE=[KEY_DIRECTION.x/KEY_DIRECTION.y,KEY_DIRECTION.z/KEY_DIRECTION.y] as const;
export const EXPOSURE=.99;
/** 让预览、图鉴及树上模型共用相同曝光和投影算法。 */
export function studioRenderer(renderer:T.WebGPURenderer):void{
  renderer.toneMapping=T.NeutralToneMapping;
  renderer.toneMappingExposure=EXPOSURE;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
}
/** 用方向主光、柔和轮廓光和桌面反射光塑造柔哑软胶的体积。 */
export function studioLights(scene:T.Scene,shadows:boolean,night=false){
  scene.environment=environment();scene.environmentIntensity=night?.57:.66;
  scene.add(new T.HemisphereLight(night?'#e6d5c9':'#fffbe9',night?'#897473':'#d5aea0',night?.99:1.26));
  const key=new T.DirectionalLight(night?'#fff0d9':'#fff4e2',night?2.28:2.33);
  key.castShadow=shadows;key.shadow.mapSize.set(night?1024:2048,night?1024:2048);key.shadow.autoUpdate=!night;
  key.shadow.bias=-.000075;key.shadow.intensity=.70;
  const rim=new T.DirectionalLight(night?'#fbdbb6':'#fffce7',night?1.54:1);
  const fill=new T.DirectionalLight(night?'#e1eef0':'#fff2dd',night?.84:.71);
  const bounce=new T.DirectionalLight(night?'#e3cdc1':'#eed6be',night?.64:.63);
  scene.add(key,key.target,rim,fill,bounce);
  /** 将相机视锥和灯光目标对准当前被摄物；换灯时保持物体与镜头不动。 */
  function place(close:boolean,reverse=false):void{
    const sign=reverse?-1:1,cy=close?.66:2.3;
    key.target.position.set(0,cy,0);key.position.set(sign*KEY_DIRECTION.x,cy+KEY_DIRECTION.y,KEY_DIRECTION.z);
    rim.position.set(-3.7*sign,4.4,-4.1);
    fill.position.set(-2.5*sign,1.4,4.0);
    bounce.position.set(-.8*sign,-2.8,1.4);
    // 反射灯箱随主光绕竖轴旋转，使眼睛和碗口的反光随灯位走。
    scene.environmentRotation.y=reverse?2*Math.atan2(KEY_DIRECTION.x,KEY_DIRECTION.z):0;
    const span=close?1.17:4.25;
    Object.assign(key.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.25,far:18});
    key.shadow.normalBias=close?.0017:.004;key.shadow.radius=close?3.8:2.4;
    key.shadow.camera.updateProjectionMatrix();key.shadow.needsUpdate=true;
  }
  place(false);
  return {place,invalidateShadow:()=>{key.shadow.needsUpdate=true;}};
}
