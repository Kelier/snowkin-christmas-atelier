import studio from './chef-studio.json';

/** 用同一组棚灯生成两种着色语言的材质响应，高光由当前曲面法线实时决定。 */
export function chefStudioShader(language:'wgsl'|'glsl'):string{
  const gpu=language==='wgsl',vec=gpu?'vec3f':'vec3';
  /** 固定浮点写法，避免 GLSL 将整数常量推断为 int。 */
  function scalar(value:number):string{return value.toFixed(5);}
  /** 生成棚灯方向、色温或强度的三分量常量。 */
  function vector(values:number[]):string{return vec+'('+values.map(scalar).join(',')+')';}
  const functions=Object.entries(studio).map(([key,material])=>{
    const name='chef'+key,header=gpu?'fn '+name+'(n:vec3f)->vec3f {':'vec3 '+name+'(vec3 n){';
    const terms=material.lobes.map(lobe=>{
      const [x,y,z,k,tx,ty,tz,stretch,r,g,b]=lobe;
      const axial=scalar(k)+'*(min(1.0,dot(n,'+vector([x,y,z])+'))-1.0)';
      const band=stretch===0?'':'-'+scalar(stretch)+'*square(dot(n,'+vector([tx,ty,tz])+'))';
      return vector([r,g,b])+'*exp('+axial+band+')';
    });
    return header+'return '+[vector(material.base),...terms].join('+')+';}';
  });
  return functions.join('\n');
}
