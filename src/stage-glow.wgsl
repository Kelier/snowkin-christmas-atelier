struct Cloud { viewModel: mat4x4f, projection: mat4x4f, frame: vec4f }
@group(0) @binding(0) var<uniform> cloud: Cloud;
struct Vertex { @builtin(position) point: vec4f, @location(0) offset: vec2f, @location(1) @interpolate(flat) inverse: vec3f, @location(2) @interpolate(flat) color: vec4f }

// 在相机坐标系对透视除法求导，将三维高斯的三个主轴投影为像素协方差。
fn projectAxis(axis: vec3f,clip: vec4f) -> vec2f {
  let d = cloud.projection * cloud.viewModel * vec4f(axis,0);
  return (d.xy - clip.xy * d.w / clip.w) * (0.5 * cloud.frame.xy / clip.w);
}
@vertex fn vertexMain(@builtin(vertex_index) i:u32,@location(0) pos:vec3f,@location(1) size:vec3f,@location(2) color:vec4f) -> Vertex {
  let clip=cloud.projection*cloud.viewModel*vec4f(pos,1);
  let a=projectAxis(vec3f(size.x,0,0),clip);
  let b=projectAxis(vec3f(0,size.y,0),clip);
  let c=projectAxis(vec3f(0,0,size.z),clip);
  let x=vec3f(a.x,b.x,c.x); let y=vec3f(a.y,b.y,c.y);
  let xx=dot(x,x)+0.20; let yy=dot(y,y)+0.20; let xy=dot(x,y);
  let offset=(vec2f(f32(i & 1u),f32(i >> 1u))*2.0-1.0)*3.2*sqrt(vec2f(xx,yy));
  var out:Vertex;
  out.point=vec4f(clip.xy+2.0*offset/cloud.frame.xy*clip.w,(clip.z+clip.w)*0.5,clip.w);
  out.offset=offset;out.inverse=vec3f(yy,-xy,xx)/max(0.000001,xx*yy-xy*xy);
  out.color=vec4f(color.rgb,cloud.frame.z*color.a);return out;
}
@fragment fn fragmentMain(v:Vertex) -> @location(0) vec4f {
  let p=v.offset;
  let q=v.inverse.x*p.x*p.x+2.0*v.inverse.y*p.x*p.y+v.inverse.z*p.y*p.y;
  if q>10.24 {discard;}
  return vec4f(v.color.rgb,clamp(v.color.a,0.0,1.0)*exp(-0.5*q));
}
