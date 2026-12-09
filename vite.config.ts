import {defineConfig} from 'vite';

/** 授权发布包以原始字节归档，构建时仅在模块末尾导出拼装需要的场景对象。 */
export default defineConfig(({mode})=>{
  const single=mode==='standalone'||mode==='memory-standalone';
  return {base:'./',resolve:{dedupe:['three']},optimizeDeps:{include:['three','three/webgpu','three/tsl'],exclude:['@sparkjsdev/spark']},
    plugins:[{name:'authorized-scene-exports',enforce:'pre',transform(code,id){
      if(!id.endsWith('/vendor/memory/assets/index-BwD7J03l.js'))return;
      return code+'\nexport { FT as app, LT as settings, jn as Group, hi as Mesh, Br as Geometry, wr as Attribute, ri as Material, py as BranchSurface, yg as Irradiance, Wd as attribute, ld as reference, hp as normalWorld, Zf as positionWorld, Vf as modelWorldMatrix, U as vec4, R as float, L as colorNode, Rx as treeRadiance, n5 as treeTime, $ as scenePalette, q9 as treeWarmth, Qt as Texture, j as Vector3, Nt as Vector2, bo as Raycaster };';
    }}],
    build:{target:'es2022',chunkSizeWarningLimit:3000,rollupOptions:{input:single?(mode==='standalone'?'atelier.html':'index.html'):{main:'index.html',atelier:'atelier.html'},output:{inlineDynamicImports:single}}}};
});
