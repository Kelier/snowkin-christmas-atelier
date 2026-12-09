import type {Kind} from './family-data';
import {familyStudioShader} from './family-studio';
import type {CloudFrame,CloudPainter} from './cloud-painter';
import {chefStudioShader} from './chef-studio';
import {VERTEX_FLOATS} from './character-action';
import type {Volume} from './volume';

const HEADER=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 material;
layout(location=3) in vec4 coat;
layout(location=4) in vec3 weights;
uniform mat4 bones[3];uniform float lift;
vec3 skin(vec3 v,float kind){vec4 p=vec4(v,kind);return v+(bones[0]*p-p).xyz*weights.x+(bones[1]*p-p).xyz*weights.y+(bones[2]*p-p).xyz*weights.z;}
uniform vec2 aspectScale;uniform vec2 orbit;uniform float squash;
vec3 view(vec3 p){float cy=cos(orbit.x),sy=sin(orbit.x),cx=cos(orbit.y),sx=sin(orbit.y);
 vec3 v=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);return vec3(v.x,cx*v.y-sx*v.z,sx*v.y+cx*v.z);}
vec4 project(vec3 p){vec3 v=view((skin(p,1.)-vec3(0.,.5,0.))*vec3(inversesqrt(squash),squash,inversesqrt(squash)));return vec4((v.xy+vec2(0.,lift))*aspectScale,-v.z*.45,1.);}
vec3 strandAxis(){if(abs(material.y-.34)>.012)return vec3(0.,1.,0.);vec3 growth=vec3(.44*(pos.y-.64),-1.,.13);return view(skin(normalize(growth-normal*dot(growth,normal)+vec3(.0001)),0.));}
vec3 viewNormal(){return normalize(view(skin(normal,0.)*vec3(sqrt(squash),1./squash,sqrt(squash))));}
`;
const LIGHT=`float square(float x){return x*x;}
${chefStudioShader('glsl')}
// FAMILY_STUDIO
vec3 shade(vec4 coatValue,vec3 normal,vec2 material,vec3 local,vec3 tangent){
  vec3 n=normalize(normal);
  vec3 key=normalize(vec3(-.52,.74,.47));
  vec3 reflection=reflect(vec3(0.,0.,-1.),n);
  float facing=clamp(n.z,0.,1.);
  float diffuse=clamp((dot(n,key)+.24)/1.24,0.,1.);
  float ao=clamp(material.x,0.,1.);
  float visibility=.50+.50*ao;
  vec3 shadow=vec3(.61,.57,.54)+vec3(.12,.15,.17)*(.5+.5*n.y);
  vec3 direct=vec3(.43,.41,.37)*diffuse;
  vec3 base=coatValue.rgb*(shadow+direct)*visibility;
  float edge=pow(1.-facing,3.);
  float rim=.045*edge*smoothstep(-.02,.67,dot(n,normalize(vec3(.66,.51,-.55))));
  float hair=1.-smoothstep(.004,.013,abs(material.y-.34));
  float eye=smoothstep(.79,.84,material.y);
  float metal=1.-smoothstep(.006,.024,abs(material.y-.72));
  float left=exp(-square((reflection.x+.61)/.30)-square((reflection.y-.53)/.55))*smoothstep(-.55,.10,reflection.z);
  float cap=exp(-square((reflection.x-.16)/.47)-square((reflection.y-.91)/.25));
  float upright=exp(-square((reflection.x-.86)/.13)-square((reflection.y-.13)/.74));
  if(coatValue.a<-.5){
    if(eye>.5){return coatValue.rgb*(.95+.05*diffuse)+vec3(.025)*left;}
    if(abs(material.y-.32)<.006&&local.y>.53){return coatValue.rgb*(.96+.04*diffuse);}
    if(material.y<.10){
      vec3 diffuseTint=chefskin(n);
      float luma=dot(diffuseTint,vec3(.26,.59,.15));
      vec3 tint=clamp(diffuseTint-vec3(luma),vec3(-.055),vec3(.055));
      float softened=clamp(.68*luma+.32*(.70+.29*diffuse),.62,1.04);
      return coatValue.rgb*(vec3(softened)+tint*.59)*(.58+.42*ao);
    }
    if(hair>.5){return mix(coatValue.rgb*.78,chefhair(n),.20+.80*smoothstep(.53,.80,local.y))*(.48+.52*ao)*(.92+.08*clamp(coatValue.r/.28,.55,1.45));}
    if(metal>.5){return chefmetal(n)*(.58+.42*ao);}
  }
  if(metal>.5){
    float horizon=exp(-square((reflection.y+.14)/.095));
    float shelf=smoothstep(-.62,.73,reflection.y);
    float longitude=atan(reflection.x,reflection.z+.00001);
    float sideCard=exp(-square((longitude+.91)/.36))*(.68+.32*shelf);
    float thinCard=exp(-square((longitude-1.06)/.19));
    float broadCard=exp(-square((abs(longitude)-2.55)/.49));
    float flag=exp(-square((longitude+.26)/.23));
    float spun=.0025*sin(local.y*2300.+2.*sin(local.x*22.));
    vec3 env=vec3(.29,.275,.28)+vec3(.22,.25,.30)*shelf+vec3(.09,.06,.043)*(1.-shelf)+vec3(.62,.60,.56)*sideCard+vec3(.60,.66,.72)*thinCard+vec3(.42,.40,.39)*broadCard+vec3(.36,.35,.32)*cap+vec3(.11,.10,.09)*horizon-vec3(.15,.15,.16)*flag+vec3(spun);
    return mix(vec3(.52,.51,.50),env,smoothstep(.22,.66,length(reflection.xz)))*(.56+.44*ao)*(.9+.12*coatValue.rgb);
  }
  vec3 halfVector=normalize(key+vec3(0.,0.,1.));
  float inclination=dot(tangent,halfVector)-.18;
  float satin=.132*exp(-square(inclination/.25))*smoothstep(.12,.87,dot(n,key));
  float lustre=.20*left+.26*cap+.11*upright+.036*edge+satin;
  float catchlight=.13*left+.085*cap+.035*upright;
  float soft=.018*left+.012*cap+rim;
  vec3 backlight=max(0.,coatValue.a)*vec3(.37,.23,.08)*edge;
  if(material.y<.13){base+=coatValue.rgb*familyLight(n)*visibility;}
  if(coatValue.a>.5){
    return base*vec3(1.02,.98,.92)+vec3(1.,.76,.34)*(.82*pow(1.-facing,2.3)+.15*cap);
  }
  return base+vec3(1.,.91,.79)*(soft+hair*lustre+eye*catchlight)*visibility+backlight;
}`;
const SOLID_VERTEX=HEADER+`out vec3 nrm;out vec4 pigment;out vec2 finish;out vec3 local;out vec3 tangent;
void main(){gl_Position=project(pos);nrm=viewNormal();pigment=coat;finish=material;local=pos;tangent=strandAxis();}`;
const SOLID_FRAGMENT=`#version 300 es
precision highp float;in vec3 nrm;in vec4 pigment;in vec2 finish;in vec3 local;in vec3 tangent;out vec4 color;`+LIGHT+`
void main(){color=vec4(shade(pigment,nrm,finish,local,tangent),1.);}`;
const POINT_VERTEX=HEADER+LIGHT+`
uniform float radius;out vec3 pigment;out vec3 invCov;out float diameter;
void main(){vec3 n=viewNormal();float r2=radius*radius;float xx=r2*(1.-n.x*n.x)+.16,yy=r2*(1.-n.y*n.y)+.16,xy=-r2*n.x*n.y;
 invCov=vec3(yy,-xy,xx)/max(.0001,xx*yy-xy*xy);diameter=ceil(5.4*sqrt(.5*(xx+yy+sqrt((xx-yy)*(xx-yy)+4.*xy*xy))));
 pigment=shade(coat,n,material,pos,strandAxis());gl_PointSize=diameter;gl_Position=project(pos);gl_Position.z-=.00064;}`;
const POINT_FRAGMENT=`#version 300 es
precision highp float;in vec3 pigment;in vec3 invCov;in float diameter;out vec4 color;
void main(){vec2 p=(gl_PointCoord-.5)*vec2(diameter,-diameter);float q=invCov.x*p.x*p.x+2.*invCov.y*p.x*p.y+invCov.z*p.y*p.y;
 if(q>7.3)discard;color=vec4(pigment,.95*exp(-.5*q));}`;
const DEPTH_VERTEX=HEADER+'void main(){gl_Position=project(pos);}';
const DEPTH_FRAGMENT='#version 300 es\nprecision mediump float;out vec4 color;void main(){color=vec4(0.);}';
/** 在 WebGL2 上用同一批面、平滑法线、色料和深度绘制两种介质。 */
export function createGlPainter(canvas:HTMLCanvasElement,volume:Volume,vertices:Float32Array,kind:Kind):CloudPainter{
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:true,preserveDrawingBuffer:false});
  if(!gl)throw Error('当前环境无法开启 WebGL2');
  const ctx=gl,programs:WebGLProgram[]=[],buffers:WebGLBuffer[]=[],vaos:WebGLVertexArrayObject[]=[];
  /** 编译程序并缓存常用参数的位置。 */
  function compile(v:string,f:string){
    const p=ctx.createProgram()!;programs.push(p);
    for(const [type,source] of [[ctx.VERTEX_SHADER,v],[ctx.FRAGMENT_SHADER,f]] as const){
      const s=ctx.createShader(type)!;ctx.shaderSource(s,source.replace('// FAMILY_STUDIO',familyStudioShader(kind,'glsl')));ctx.compileShader(s);
      if(!ctx.getShaderParameter(s,ctx.COMPILE_STATUS)){const log=ctx.getShaderInfoLog(s);ctx.deleteShader(s);throw Error(log??'无法编译材质');}
      ctx.attachShader(p,s);ctx.deleteShader(s);
    }
    ctx.linkProgram(p);if(!ctx.getProgramParameter(p,ctx.LINK_STATUS))throw Error(ctx.getProgramInfoLog(p)??'链接失败');
    return {program:p,bones:ctx.getUniformLocation(p,'bones[0]'),lift:ctx.getUniformLocation(p,'lift'),scale:ctx.getUniformLocation(p,'aspectScale'),orbit:ctx.getUniformLocation(p,'orbit'),squash:ctx.getUniformLocation(p,'squash'),radius:ctx.getUniformLocation(p,'radius')};
  }
  /** 设置三角顶点和高斯样本共同使用的顶点属性。 */
  function vertexBuffer(){
    const vao=ctx.createVertexArray()!,vbo=ctx.createBuffer()!;vaos.push(vao);buffers.push(vbo);ctx.bindVertexArray(vao);ctx.bindBuffer(ctx.ARRAY_BUFFER,vbo);
    for(const [id,size,offset] of [[0,3,0],[1,3,12],[2,2,24],[3,4,32],[4,3,48]]){ctx.enableVertexAttribArray(id);ctx.vertexAttribPointer(id,size,ctx.FLOAT,false,VERTEX_FLOATS*4,offset);}
    return {vao,vbo};
  }
  /** 释放仅用于当前近看画布的兼容上下文。 */
  function dispose():void{for(const b of buffers)ctx.deleteBuffer(b);for(const v of vaos)ctx.deleteVertexArray(v);for(const p of programs)ctx.deleteProgram(p);ctx.getExtension('WEBGL_lose_context')?.loseContext();}
  try{
    const solid=compile(SOLID_VERTEX,SOLID_FRAGMENT),depth=compile(DEPTH_VERTEX,DEPTH_FRAGMENT),points=compile(POINT_VERTEX,POINT_FRAGMENT);
    const mesh=vertexBuffer();ctx.bufferData(ctx.ARRAY_BUFFER,vertices as BufferSource,ctx.STATIC_DRAW);
    const index=ctx.createBuffer()!;buffers.push(index);ctx.bindBuffer(ctx.ELEMENT_ARRAY_BUFFER,index);ctx.bufferData(ctx.ELEMENT_ARRAY_BUFFER,volume.indices as BufferSource,ctx.STATIC_DRAW);
    const cloud=vertexBuffer();
    /** 切换材质时保留镜头参数。 */
    function bind(p:typeof solid,f:CloudFrame):void{
      ctx.useProgram(p.program);ctx.uniform1f(p.lift,f.lift);ctx.uniformMatrix4fv(p.bones,false,f.bones as Float32Array<ArrayBuffer>);ctx.uniform2f(p.scale,f.scaleX,f.scaleY);ctx.uniform2f(p.orbit,f.yaw,f.pitch);ctx.uniform1f(p.squash,f.squash);
    }
    /** 以实际曲面写入深度，遮掉眼球、侧鳍等部位后面的样本。 */
    function draw(f:CloudFrame):void{
      const isMesh=f.mode==='mesh';
      ctx.viewport(0,0,f.width,f.height);ctx.colorMask(true,true,true,true);ctx.depthMask(true);ctx.clearColor(0,0,0,0);ctx.clear(ctx.COLOR_BUFFER_BIT|ctx.DEPTH_BUFFER_BIT);
      ctx.enable(ctx.DEPTH_TEST);ctx.depthFunc(ctx.LEQUAL);ctx.disable(ctx.BLEND);ctx.colorMask(isMesh,isMesh,isMesh,isMesh);
      bind(isMesh?solid:depth,f);ctx.bindVertexArray(mesh.vao);ctx.drawElements(ctx.TRIANGLES,volume.indices.length,ctx.UNSIGNED_INT,0);
      if(isMesh)return;
      ctx.colorMask(true,true,true,true);ctx.depthMask(false);ctx.enable(ctx.BLEND);ctx.blendFuncSeparate(ctx.SRC_ALPHA,ctx.ONE_MINUS_SRC_ALPHA,ctx.ONE,ctx.ONE_MINUS_SRC_ALPHA);
      bind(points,f);ctx.uniform1f(points.radius,f.radius);ctx.bindVertexArray(cloud.vao);ctx.drawArrays(ctx.POINTS,0,f.points);
    }
    return {backend:'WebGL2',upload(data){ctx.bindBuffer(ctx.ARRAY_BUFFER,cloud.vbo);ctx.bufferData(ctx.ARRAY_BUFFER,data as BufferSource,ctx.STATIC_DRAW);},draw,dispose};
  }catch(error){dispose();throw error;}
}
