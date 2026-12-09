struct Frame { viewport:vec4f, orbit:vec4f, body:vec4f, bones:array<mat4x4f,3> }
@group(0) @binding(0) var<uniform> scene:Frame;

fn rotate(p:vec3f)->vec3f {
  let o=scene.orbit;
  let x=o.y*p.x+o.x*p.z;let z=-o.x*p.x+o.y*p.z;
  return vec3f(x,o.w*p.y-o.z*z,o.z*p.y+o.w*z);
}
// 颜色、深度与点云三条管线共享蒙皮矩阵及静止坐标。
fn skin(v:vec3f,w:vec3f,point:f32)->vec3f {
  let p=vec4f(v,point);
  return v+(scene.bones[0]*p-p).xyz*w.x+(scene.bones[1]*p-p).xyz*w.y+(scene.bones[2]*p-p).xyz*w.z;
}
fn project(p:vec3f)->vec4f {
  let lateral=inverseSqrt(scene.body.x);
  let v=rotate((p-vec3f(0,.5,0))*vec3f(lateral,scene.body.x,lateral));
  return vec4f((v.xy+vec2f(0,scene.body.z))*scene.viewport.xy,.5-v.z*.225,1);
}
fn surfaceNormal(n:vec3f)->vec3f {
  return normalize(rotate(n*vec3f(sqrt(scene.body.x),1/scene.body.x,sqrt(scene.body.x))));
}
fn square(x:f32)->f32{return x*x;}
// CHEF_STUDIO
// FAMILY_STUDIO
fn strandAxis(n:vec3f,p:vec3f,w:vec3f,finish:f32)->vec3f {
  if(abs(finish-.34)>.012){return vec3f(0,1,0);}
  let growth=vec3f(.44*(p.y-.64),-1.,.13);
  return rotate(skin(normalize(growth-n*dot(growth,n)+vec3f(.0001)),w,0));
}
fn shade(coat:vec4f,normal:vec3f,material:vec2f,local:vec3f,tangent:vec3f)->vec3f {
  let n=normalize(normal);
  let key=normalize(vec3f(-.52,.74,.47));
  let reflection=reflect(vec3f(0.,0.,-1.),n);
  let facing=clamp(n.z,0.,1.);
  let diffuse=clamp((dot(n,key)+.24)/1.24,0.,1.);
  let ao=clamp(material.x,0.,1.);
  let visibility=.50+.50*ao;
  let shadow=vec3f(.61,.57,.54)+vec3f(.12,.15,.17)*(.5+.5*n.y);
  let direct=vec3f(.43,.41,.37)*diffuse;
  var base=coat.rgb*(shadow+direct)*visibility;
  let edge=pow(1.-facing,3.);
  let rim=.045*edge*smoothstep(-.02,.67,dot(n,normalize(vec3f(.66,.51,-.55))));
  let hair=1.-smoothstep(.004,.013,abs(material.y-.34));
  let eye=smoothstep(.79,.84,material.y);
  let metal=1.-smoothstep(.006,.024,abs(material.y-.72));
  let left=exp(-square((reflection.x+.61)/.30)-square((reflection.y-.53)/.55))*smoothstep(-.55,.10,reflection.z);
  let cap=exp(-square((reflection.x-.16)/.47)-square((reflection.y-.91)/.25));
  let upright=exp(-square((reflection.x-.86)/.13)-square((reflection.y-.13)/.74));
  if(coat.a<-.5){
    if(eye>.5){return coat.rgb*(.95+.05*diffuse)+vec3f(.025)*left;}
    if(abs(material.y-.32)<.006&&local.y>.53){return coat.rgb*(.96+.04*diffuse);}
    if(material.y<.10){
      let diffuseTint=chefskin(n);
      let luma=dot(diffuseTint,vec3f(.26,.59,.15));
      let tint=clamp(diffuseTint-vec3f(luma),vec3f(-.055),vec3f(.055));
      let softened=clamp(.68*luma+.32*(.70+.29*diffuse),.62,1.04);
      return coat.rgb*(vec3f(softened)+tint*.59)*(.58+.42*ao);
    }
    if(hair>.5){return mix(coat.rgb*.78,chefhair(n),.20+.80*smoothstep(.53,.80,local.y))*(.48+.52*ao)*(.92+.08*clamp(coat.r/.28,.55,1.45));}
    if(metal>.5){return chefmetal(n)*(.58+.42*ao);}
  }
  if(metal>.5){
    let horizon=exp(-square((reflection.y+.14)/.095));
    let shelf=smoothstep(-.62,.73,reflection.y);
    let longitude=atan2(reflection.x,reflection.z+.00001);
    let sideCard=exp(-square((longitude+.91)/.36))*(.68+.32*shelf);
    let thinCard=exp(-square((longitude-1.06)/.19));
    let broadCard=exp(-square((abs(longitude)-2.55)/.49));
    let flag=exp(-square((longitude+.26)/.23));
    let spun=.0025*sin(local.y*2300.+2.*sin(local.x*22.));
    let env=vec3f(.29,.275,.28)+vec3f(.22,.25,.30)*shelf+vec3f(.09,.06,.043)*(1.-shelf)+vec3f(.62,.60,.56)*sideCard+vec3f(.60,.66,.72)*thinCard+vec3f(.42,.40,.39)*broadCard+vec3f(.36,.35,.32)*cap+vec3f(.11,.10,.09)*horizon-vec3f(.15,.15,.16)*flag+vec3f(spun);
    return mix(vec3f(.52,.51,.50),env,smoothstep(.22,.66,length(reflection.xz)))*(.56+.44*ao)*(.9+.12*coat.rgb);
  }
  let halfVector=normalize(key+vec3f(0,0,1));
  let inclination=dot(tangent,halfVector)-.18;
  let satin=.132*exp(-square(inclination/.25))*smoothstep(.12,.87,dot(n,key));
  let lustre=.20*left+.26*cap+.11*upright+.036*edge+satin;
  let catchlight=.13*left+.085*cap+.035*upright;
  let soft=.018*left+.012*cap+rim;
  let backlight=max(0.,coat.a)*vec3f(.37,.23,.08)*edge;
  if(material.y<.13){base+=coat.rgb*familyLight(n)*visibility;}
  if(coat.a>.5){
    return base*vec3f(1.02,.98,.92)+vec3f(1.,.76,.34)*(.82*pow(1.-facing,2.3)+.15*cap);
  }
  return base+vec3f(1.,.91,.79)*(soft+hair*lustre+eye*catchlight)*visibility+backlight;
}
struct Surface { @builtin(position) pos:vec4f,@location(0) normal:vec3f,
  @location(1) pigment:vec4f,@location(2) material:vec2f,@location(3) local:vec3f,@location(4) tangent:vec3f }
@vertex fn surfaceVertex(@location(0) p:vec3f,@location(1) normal:vec3f,@location(2) material:vec2f,@location(3) coat:vec4f,@location(4) weights:vec3f)->Surface {
  var s:Surface;s.pos=project(skin(p,weights,1));s.normal=surfaceNormal(skin(normal,weights,0));s.local=p;s.tangent=strandAxis(normal,p,weights,material.y);s.pigment=coat;s.material=material;return s;
}
@fragment fn surfaceColor(s:Surface)->@location(0) vec4f{return vec4f(shade(s.pigment,s.normal,s.material,s.local,s.tangent),1);}
@vertex fn depthVertex(@location(0) p:vec3f,@location(4) weights:vec3f)->@builtin(position) vec4f{return project(skin(p,weights,1));}
@fragment fn depthColor()->@location(0) vec4f{return vec4f(0);}

struct Splat { @builtin(position) pos:vec4f,@location(0) offset:vec2f,
  @location(1) @interpolate(flat) invCov:vec3f,@location(2) @interpolate(flat) color:vec3f }
@vertex fn splatVertex(@builtin(vertex_index) id:u32,@location(0) p:vec3f,@location(1) normal:vec3f,
    @location(2) material:vec2f,@location(3) coat:vec4f,@location(4) weights:vec3f)->Splat {
  let n=surfaceNormal(skin(normal,weights,0));let r2=scene.body.y*scene.body.y;
  let xx=r2*(1.-n.x*n.x)+.16;let yy=r2*(1.-n.y*n.y)+.16;let xy=-r2*n.x*n.y;
  let det=max(.0001,xx*yy-xy*xy);
  let diameter=ceil(5.4*sqrt(.5*(xx+yy+sqrt((xx-yy)*(xx-yy)+4.*xy*xy))));
  let offset=(vec2f(f32(id&1u),f32(id>>1u))-.5)*diameter;
  var s:Splat;s.offset=offset;s.invCov=vec3f(yy,-xy,xx)/det;s.color=shade(coat,n,material,p,strandAxis(normal,p,weights,material.y));
  s.pos=project(skin(p,weights,1))+vec4f(2.*offset/scene.viewport.zw,-.00032,0);return s;
}
@fragment fn splatColor(s:Splat)->@location(0) vec4f{
  let d=s.offset;let q=s.invCov.x*d.x*d.x+2.*s.invCov.y*d.x*d.y+s.invCov.z*d.y*d.y;
  if q>7.3 {discard;}return vec4f(s.color,.95*exp(-.5*q));
}
