"""将实际三维雕刻逐行对齐参考图，烘焙六个可见方向的连续纹理。"""
from pathlib import Path
import ctypes as ct,importlib.util,tempfile,subprocess,sys,gzip,struct
import numpy as np
from scipy import ndimage as nd
from PIL import Image
DIR=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('sources',DIR/'rebuild-portraits.py')
src=importlib.util.module_from_spec(spec);spec.loader.exec_module(src)
libpath=Path(tempfile.gettempdir())/'milk-texture-raster.so'
subprocess.run(['cc','-O3','-shared','-fPIC',str(DIR/'surface-raster.c'),'-o',str(libpath)],check=True)
LIB=ct.CDLL(str(libpath));LIB.raster.argtypes=[ct.c_int]*3+[ct.c_void_p]*6
SIDES=np.array([[[1,0,0],[0,-1,0],[0,0,1]],[[-1,0,0],[0,-1,0],[0,0,-1]],[[0,0,-1],[0,-1,0],[1,0,0]],[[0,0,1],[0,-1,0],[-1,0,0]],[[1,0,0],[0,0,1],[0,1,0]],[[1,0,0],[0,0,-1],[0,-1,0]]])
S=408

def raster(w,h,points,faces):
    """获取每个可见像素的三角形与重心坐标。"""
    ix=np.ascontiguousarray(faces,dtype='i4');p=np.ascontiguousarray(points,dtype='f4')
    f=np.full((h,w),-1,dtype='i4');u=np.zeros((h,w),'f4');v=u.copy();z=np.full((h,w),-1e4,'f4')
    LIB.raster(w,h,len(ix),*[x.ctypes.data for x in (ix,p,f,u,v,z)])
    return f,u,v,z

def norm(x):
    """沿最后一轴归一化。"""
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-9)

def generate(role,i):
    """保留四肢、手指和背部的真实曲面，用参考像素校正可见侧的比例及肤色。"""
    ref=src.original(role,i);ref.thumbnail((650,650),Image.Resampling.LANCZOS)
    im=np.asarray(ref);H,W=im.shape[:2];mask=im[:,:,3]>(168 if role=='sun' else 95)
    rgb=src.fill(im[:,:,:3],mask).astype(float)
    mesh=src.decode(role,'position');col=src.decode(role,'color');m=src.META[role]
    faces=np.frombuffer(src.PAYLOAD,'<u4',count=m['indexCount'],offset=m['indexOffset']).reshape(-1,3)
    c,s=np.cos(src.ANGLES[i]),np.sin(src.ANGLES[i]);cp,sp=np.cos(np.arctan(.1)),np.sin(np.arctan(.1))
    pos=mesh@np.array([[c,0,-s],[-s*sp,cp,-c*sp],[s*cp,sp,c*cp]]).T
    span=np.ptp(pos[:,1]);pos/=span;pos[:,0]-=(pos[:,0].max()+pos[:,0].min())/2;pos[:,2]-=(pos[:,2].max()+pos[:,2].min())/2;pos[:,1]-=pos[:,1].min()
    proj=np.stack([(pos[:,0]-pos[:,0].min())/np.ptp(pos[:,0])*(W-1),(1-pos[:,1])*(H-1),pos[:,2]],axis=1)
    f,*_=raster(W,H,proj,faces);old=f>=0
    sl,sr=src.bounds(old,old);tl,tr=src.bounds(mask,mask);row=np.clip(proj[:,1],0,H-1)
    # 平滑各行的缩放，保留指缝、耳朵和脚之间原有的几何间隔。
    if role in ['egg','bean','plain','cat','pink','hopper','sigma','lop']:
        rows=np.arange(H);smooth=max(2,H*.010)
        sl,sr,tl,tr=[nd.gaussian_filter(x,smooth) for x in [sl,sr,tl,tr]]
        lo,hi,low,high=[np.interp(row,rows,x) for x in [sl,sr,tl,tr]]
        mapped=low+(proj[:,0]-lo)*(high-low)/np.maximum(2,hi-lo)
        if role=='plain':
            t=np.clip((pos[:,1]-.075)/.27,0,1);mapped=proj[:,0]+(mapped-proj[:,0])*t*t*(3-2*t)
        proj[:,0]=np.clip(mapped,-1,W);pos[:,0]=(proj[:,0]/(W-1)-.5)*W/H
    else:
        pos[:,0]=(proj[:,0]/(W-1)-.5)*W/H
    fr,_,_,front=raster(W,H,proj,faces);front=src.fill(front,front>-5000)
    # 由每行可见轮廓的分位数建立参考角的像素对应，分开的手指与脚分别映射。
    warp=np.zeros((H,W),float);rows=np.arange(W)
    for iy in range(H):
        before=np.flatnonzero(fr[iy]>=0);after=np.flatnonzero(mask[iy])
        if len(before)<2 or len(after)<2:warp[iy]=rows;continue
        old=np.interp(rows,before,np.linspace(0,1,len(before)))
        warp[iy]=np.interp(old,np.linspace(0,1,len(after)),after)
    quant=np.uint16(np.clip(warp/(W-1),0,1)*65535)
    Image.fromarray(np.stack([quant>>8,quant&255,np.zeros_like(quant)],axis=2).astype('u1')).save(src.OUT/(role+'-fit.png'))
    
    # 多方向烘焙避免一张脸贴在背面，所有角度均绘制原雕刻的实体三角形。
    tri=pos[faces];faceN=norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]));normal=np.zeros_like(pos)
    for j in range(3):np.add.at(normal,faces[:,j],faceN)
    normal=norm(normal)
    srgb=np.where(col<=.00313,12.92*col,1.055*np.maximum(col,0)**(1/2.4)-.055)*255
    mid=(pos.max(0)+pos.min(0))/2
    atlas=np.zeros((2*S,3*S,3),'u1');uvs=[];visibility=[]
    for tile,axes in enumerate(SIDES):
        points=(pos-mid)@axes.T;extent=points[:,:2].max(0)-points[:,:2].min(0);scale=(S-7)/max(extent);points[:,:2]=points[:,:2]*scale+(S-1)/2
        face,u,v,depth=raster(S,S,points,faces);ok=face>=0;dface=faces[face[ok]];bc=np.stack([1-u[ok]-v[ok],u[ok],v[ok]],axis=1)
        p=(pos[dface]*bc[:,:,None]).sum(1);n=norm((normal[dface]*bc[:,:,None]).sum(1));pigment=(srgb[dface]*bc[:,:,None]).sum(1)
        px=np.clip((p[:,0]*H/W+.5)*(W-1),0,W-1);py=np.clip((1-p[:,1])*(H-1),0,H-1);yx=[py,px]
        photo=np.stack([nd.map_coordinates(rgb[:,:,j],yx,order=1) for j in range(3)],1)
        gap=np.maximum(0,nd.map_coordinates(front,yx,order=1)-p[:,2])
        weight=np.exp(-np.square(gap/.045))*np.clip((n[:,2]+.35)/.46,0,1)
        if tile==0:weight=np.exp(-np.square(gap/.05))
        lighting=.78+.21*np.maximum(0,n@norm(np.array([-.40,.73,.55])))+.08*np.maximum(0,n[:,1])
        paint=(pigment*lighting[:,None])*(1-weight[:,None])+photo*weight[:,None]
        patch=np.zeros((S,S,3),'u1');patch[ok]=np.clip(paint,0,255);patch=src.fill(patch,ok)
        tx,ty=tile%3,tile//3;atlas[ty*S:(ty+1)*S,tx*S:(tx+1)*S]=patch
        uvs.append(np.c_[(tx*S+points[:,0]+.5)/(3*S),1-(ty*S+points[:,1]+.5)/(2*S)])
        center=points[faces].mean(1);x=np.clip(np.rint(center[:,0]).astype(int),0,S-1);y=np.clip(np.rint(center[:,1]).astype(int),0,S-1)
        visibility.append((np.maximum(0,depth[y,x]-center[:,2]),faceN@axes[2]))
    score=np.stack([nz-12*np.minimum(.35,gap) for gap,nz in visibility],1)
    # 单独保留未投影的背漆与正面可见度，为点云转面提供连续的视角混合。
    px=np.clip(proj[:,0],0,W-1);py=np.clip(proj[:,1],0,H-1);yx=[py,px]
    gap=np.maximum(0,nd.map_coordinates(front,yx,order=1)-pos[:,2])
    vis=np.exp(-np.square(gap/.047))*np.clip((normal[:,2]+.30)/.40,0,1)
    coating=np.uint8(np.clip(np.c_[srgb,vis*255],0,255))
    ref.save(src.OUT/(role+'-front.webp'),quality=95)
    tile=score.argmax(1);verts=[];coords=[];indices=[];colors=[];offset=0
    for t in range(6):
        subset=faces[tile==t];ids,inv=np.unique(subset,return_inverse=True);verts.append(pos[ids]);colors.append(coating[ids]);coords.append(uvs[t][ids]);indices.append(inv.reshape(-1,3)+offset);offset+=len(ids)
    pts=np.concatenate(verts).astype('<f4');uv=np.concatenate(coords).astype('<f4');ix=np.concatenate(indices).astype('<u4')
    dat=struct.pack('<II',len(pts),ix.size)+pts.tobytes()+uv.tobytes()+ix.tobytes()+np.concatenate(colors).tobytes()
    (src.OUT/(role+'.vol.gz')).write_bytes(gzip.compress(dat,compresslevel=6,mtime=0))
    Image.fromarray(atlas).save(src.OUT/(role+'.webp'),quality=93,method=4)
    ref.thumbnail((144,160),Image.Resampling.LANCZOS);ref.save(src.OUT/(role+'-thumb.webp'),quality=90)
    print(role,len(pts),len(ix),flush=True)
for i,role in enumerate(src.ROLES[:17]):
    if len(sys.argv)==1 or role in sys.argv[1:]:generate(role,i)
