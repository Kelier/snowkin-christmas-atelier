"""把参考正面的像素、轮廓和已有三维雕刻的前后深度烘成可转动的曲面。"""
from pathlib import Path
import gzip,json,struct,sys
import numpy as np
from scipy import ndimage as nd
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'art/portraits'
OUT=ROOT/'public/portraits'
OUT.mkdir(exist_ok=True)
ROLES='plain baby egg mouse pink dog bean swirl milk rooster sigma cat fish lop sun angel hopper'.split()
ROLES+=['santa','deer','bunny']
ANGLES=[1.02,.20,.03,.18,.84,-.78,.29,.21,-.53,-.32,.23,-.37,.60,.43,.10,-.20,.66,-.38,-.38,-.38]
RAW=gzip.decompress((ROOT/'public/figures-v1.pack').read_bytes())
SIZE=struct.unpack_from('<I',RAW)[0]
META=json.loads(RAW[4:4+SIZE])['figures']
PAYLOAD=memoryview(RAW)[4+(SIZE+3)//4*4:]
GEN=np.random.default_rng(10813)

def decode(role,name):
    """恢复交付模型包里的量化属性。"""
    m=META[role];c=m['channels'][name]
    a=np.frombuffer(PAYLOAD,'<u2' if c['bytes']==2 else 'u1',count=m['count']*c['size'],offset=c['offset']).reshape(-1,c['size'])
    return a*np.array(c['step'])+c['min']

def original(role,i):
    """取原画的透明边缘；局部参考以下的腿只用此前建模的可见部分补全。"""
    if role in ['santa','deer','bunny']:
        color={'santa':0,'deer':3,'bunny':2}[role];im=Image.open(ROOT/f'public/toys/{role}-{color}.webp').convert('RGBA')
        return im.crop(im.getchannel('A').getbbox())
    im=Image.open(SOURCE/f'{i:02d}.webp').convert('RGBA')
    if role=='plain':
        rgb=np.array(Image.open(SOURCE/'plain-full.png').convert('RGB'),dtype=float)
        mask=(rgb[:,:,0]-rgb[:,:,2]>56)&(rgb[:,:,0]>rgb[:,:,1]*.985)
        mask=nd.binary_fill_holes(mask);mask=nd.median_filter(mask.astype('u1'),3)
        # 原图脚部与地面投影颜色接近，用轮廓分离两只脚，防止投影上树。
        feet=Image.new('L',(962,1018));draw=ImageDraw.Draw(feet)
        for contour in [[(204,-2),(218,104),(215,110),(178,114),(147,123),(120,136),(112,149),(114,158),(120,164),(140,170),(160,171),(177,175),(190,174),(211,170),(230,165),(249,158),(267,148),(274,138),(272,126),(267,119),(268,108),(311,-2)],[(343,-2),(361,54),(375,115),(379,136),(365,140),(342,143),(316,151),(290,162),(278,173),(274,183),(279,193),(298,199),(317,200),(335,204),(350,204),(366,200),(392,195),(413,187),(430,176),(435,168),(435,158),(428,143),(428,136),(435,108),(464,-2)]]:
            draw.polygon([(190+x,765+y) for x,y in contour],fill=1)
        mask[765:]=np.asarray(feet)[765:]
        # 两腿内侧是透过模型看到的背景，不能把填洞后的底色印到腿上。
        inside=rgb[698:765,470:560]
        mask[698:765,470:560]&=(inside[:,:,0]-inside[:,:,2]>56).astype('u1')
        im=Image.fromarray(np.dstack([rgb,mask*255]).astype('u1'))
    im=im.crop(im.getchannel('A').getbbox())
    if role in ['pink','sigma','lop']:
        back=Image.open(SOURCE/(role+'.png')).convert('RGBA');back=back.crop(back.getchannel('A').getbbox())
        cut=round(back.height*{'pink':.73,'sigma':.69,'lop':.76}[role])
        bot=np.flatnonzero(np.asarray(im)[-2,:,3]>110);old=np.flatnonzero(np.asarray(back)[cut,:,3]>110)
        if len(bot)>1 and len(old)>1:
            scale=np.clip((bot[-1]-bot[0])/(old[-1]-old[0]),.8,3.1)
            w,h=round(back.width*scale),round(back.height*scale);leg=back.resize((w,h),Image.Resampling.LANCZOS)
            start=round(cut*scale);leg=leg.crop((0,start,w,h));shift=round((bot[0]+bot[-1])/2-scale*(old[0]+old[-1])/2)
            left=min(0,shift);m=Image.new('RGBA',(max(im.width,shift+w)-left,im.height+leg.height-3))
            m.alpha_composite(leg,(shift-left,im.height-3));m.alpha_composite(im,(-left,0));im=m
    return im

def bounds(a,mask):
    """为各水平行建立轮廓对位表。"""
    rows=np.arange(len(a));good=mask.any(1)
    lo=np.interp(rows,rows[good],np.argmax(mask[good],axis=1));hi=np.interp(rows,rows[good],mask.shape[1]-1-np.argmax(mask[good,::-1],axis=1))
    return lo,hi

def fill(image,mask):
    """从最近的有效样本延拓边缘值，避免纹理过滤出现白边。"""
    i,j=nd.distance_transform_edt(~mask,return_distances=False,return_indices=True)
    return image[i,j]

def generate(role,i):
    """构建有厚度的前后曲面，单独给背面上色以保持眼睛和嘴巴的方向。"""
    im=original(role,i);im.thumbnail((512,512),Image.Resampling.LANCZOS)
    front=np.asarray(im);H,W=front.shape[:2];alpha=front[:,:,3];refmask=alpha>84
    if role=='sun':refmask=alpha>175
    # 位置与前后深度来自原三维雕刻，参考色有固定的观察方向。
    key=role if role in META else 'plain'
    mesh=decode(key,'position');col=decode(key,'color');meta=META[key]
    idx=np.frombuffer(PAYLOAD,'<u4',count=meta['indexCount'],offset=meta['indexOffset']).reshape(-1,3)
    tri=mesh[idx];areas=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
    chosen=idx[GEN.choice(len(idx),360000,p=areas/areas.sum())]
    jitter=GEN.random((len(chosen),2));jitter[jitter.sum(1)>1]=1-jitter[jitter.sum(1)>1];bc=np.c_[1-jitter.sum(1),jitter]
    p=(mesh[chosen]*bc[:,:,None]).sum(1);tone=(col[chosen]*bc[:,:,None]).sum(1)
    a=ANGLES[i];c,s=np.cos(a),np.sin(a);pitch=np.arctan(.1);cp,sp=np.cos(pitch),np.sin(pitch)
    basis=np.array([[c,0,-s],[-s*sp,cp,-c*sp],[s*cp,sp,c*cp]])
    uvz=p@basis.T;dx,dy,dz=uvz.T;span=np.ptp(dy);gridH=44 if "--branches" in sys.argv else 148;gridW=round(gridH*W/H)
    X=np.clip(np.rint((dx-dx.min())/np.ptp(dx)*(gridW-1)).astype(int),0,gridW-1);Y=np.clip(np.rint((dy.max()-dy)/span*(gridH-1)).astype(int),0,gridH-1)
    grid=np.zeros((gridH,gridW),bool);grid[Y,X]=True;target=np.asarray(Image.fromarray((refmask*255).astype('u1')).resize((gridW,gridH),Image.Resampling.LANCZOS))>124
    lo,hi=bounds(grid,grid);left,right=bounds(target,target)
    X=np.clip(np.rint(left[Y]+(X-lo[Y])/(np.maximum(hi-lo,1)[Y])*(right[Y]-left[Y])).astype(int),0,gridW-1)
    flat=Y*gridW+X
    near=np.full(gridH*gridW,-np.inf);far=np.full(gridH*gridW,np.inf);np.maximum.at(near,flat,dz);np.minimum.at(far,flat,dz)
    mn=far.reshape(gridH,gridW);mx=near.reshape(gridH,gridW);occupied=np.isfinite(mn)
    mn=nd.gaussian_filter(fill(mn,occupied),1.1);mx=nd.gaussian_filter(fill(mx,occupied),1.1)
    dst=nd.distance_transform_edt(np.pad(target,1))[1:-1,1:-1]/gridH*span
    core=(mn+mx)*.5;prior=np.maximum(mx-mn,span*.018)*.5
    # 边缘向一个圆截面收束；即使手指或耳尖在原图只有数个像素，也有有限厚度。
    radius=np.minimum(prior,np.sqrt(np.maximum(dst,0)*np.maximum(.022,prior)*1.75))+span*.004
    soft=nd.gaussian_filter(core,2.0)
    fz=soft+radius;bz=soft-radius
    nearestColor=np.zeros((gridH*gridW,3));order=np.argsort(-dz);nearestColor[flat[order]]=tone[order]
    back=nd.gaussian_filter(fill(nearestColor.reshape(gridH,gridW,3),occupied),(1.65,1.65,0))
    shade=.74+.22*(1-np.exp(-dst/(span*.072)));back=back*shade[:,:,None]
    back=np.uint8(np.clip(np.where(back<=.00313,12.92*back,1.055*np.maximum(0,back)**(1/2.4)-.055),0,1)*255)
    # 前片保留参考的真实眼缘、五官与腹部印色；背片沿用深度最近的背面肤色。
    rgb=fill(front[:,:,:3],refmask);sheet=Image.new('RGB',(2*W,H));sheet.paste(Image.fromarray(rgb),(0,0));sheet.paste(Image.fromarray(back).resize((W,H),Image.Resampling.BICUBIC),(W,0));
    if '--branches' not in sys.argv:sheet.save(OUT/(role+'.webp'),quality=92,method=6)
    listing=np.full((gridH,gridW),-1,int);iy,ix=np.where(target);listing[iy,ix]=np.arange(len(ix));N=len(ix)
    xx=(ix/(gridW-1)-.5)*(W/H);yy=1-iy/(gridH-1);mid=(dz.max()+dz.min())*.5
    vertices=np.r_[np.c_[xx,yy,(fz[iy,ix]-mid)/span],np.c_[xx,yy,(bz[iy,ix]-mid)/span]].astype('<f4')
    texture=np.r_[np.c_[(.5+ix/gridW*(W-1))/(2*W),1-(.5+iy/gridH*(H-1))/H],np.c_[.5+(.5+ix/gridW*(W-1))/(2*W),1-(.5+iy/gridH*(H-1))/H]].astype('<f4')
    a,b,c,d=listing[:-1,:-1].ravel(),listing[:-1,1:].ravel(),listing[1:,:-1].ravel(),listing[1:,1:].ravel()
    faces=np.r_[np.c_[a,c,b],np.c_[b,c,d]];faces=faces[np.min(faces,1)>=0]
    edges=np.r_[faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]];_,ids,count=np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True);edge=edges[ids[count==1]];A,B=edge.T
    tris=np.r_[faces,faces[:,::-1]+N,np.c_[B,A,A+N],np.c_[B,A+N,B+N]].astype('<u4')
    wanted=np.unique(tris);remap=np.zeros(len(vertices),int);remap[wanted]=np.arange(len(wanted));vertices=vertices[wanted];texture=texture[wanted];tris=remap[tris].astype('<u4')
    dat=struct.pack('<II',len(vertices),tris.size)+vertices.tobytes()+texture.tobytes()+tris.tobytes()
    (OUT/(role+('.lod.gz' if '--branches' in sys.argv else '.vol.gz'))).write_bytes(gzip.compress(dat,compresslevel=7,mtime=0))
    print(role,len(vertices),len(tris),flush=True)
for i,role in enumerate(ROLES) if __name__=="__main__" else []:
    im=original(role,i);im.thumbnail((144,160),Image.Resampling.LANCZOS);im.save(OUT/(role+'-thumb.webp'),quality=88)
    if len(sys.argv)==1 or role in sys.argv[1:] or '--branches' in sys.argv:generate(role,i)
