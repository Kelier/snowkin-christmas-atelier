#include <math.h>
#include <stdint.h>
/** 将三角形光栅化为可见面编号、重心坐标和深度，像素中心使用整数坐标。 */
void raster(int w,int h,int faces,const int32_t *ix,const float *p,int32_t *face,float *u,float *v,float *z){
 for(int f=0;f<faces;f++){
  const float *a=p+3*ix[3*f],*b=p+3*ix[3*f+1],*c=p+3*ix[3*f+2];
  float bx=b[0]-a[0],by=b[1]-a[1],cx=c[0]-a[0],cy=c[1]-a[1],det=bx*cy-by*cx;
  if(fabsf(det)<1e-8f)continue;
  int x0=fmaxf(0,ceilf(fminf(a[0],fminf(b[0],c[0])))),x1=fminf(w-1,floorf(fmaxf(a[0],fmaxf(b[0],c[0]))));
  int y0=fmaxf(0,ceilf(fminf(a[1],fminf(b[1],c[1])))),y1=fminf(h-1,floorf(fmaxf(a[1],fmaxf(b[1],c[1]))));
  for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
   float du=((x-a[0])*cy-(y-a[1])*cx)/det,dv=(bx*(y-a[1])-by*(x-a[0]))/det;
   if(du<-.00001f||dv<-.00001f||du+dv>1.00001f)continue;
   float d=a[2]+du*(b[2]-a[2])+dv*(c[2]-a[2]);int o=y*w+x;
   if(d>z[o]){z[o]=d;u[o]=du;v[o]=dv;face[o]=f;}
  }
 }
}
