import json,struct,sys,numpy as np
f=sys.argv[1]
d=open(f,'rb').read()
cl,_=struct.unpack('<II',d[12:20]); j=json.loads(d[20:20+cl])
off=20+cl; bl,_=struct.unpack('<II',d[off:off+8]); bin_=d[off+8:off+8+bl]
def acc(i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    dt={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8}[a['componentType']]
    o=bv.get('byteOffset',0)+a.get('byteOffset',0)
    st=bv.get('byteStride')
    isz=np.dtype(dt).itemsize
    if st and st!=n*isz:
        raw=np.frombuffer(bin_,dtype=np.uint8,count=st*(a['count']-1)+n*isz,offset=o)
        rows=np.lib.stride_tricks.as_strided(raw,shape=(a['count'],n*isz),strides=(st,1))
        return np.ascontiguousarray(rows).view(dt).reshape(a['count'],n)
    arr=np.frombuffer(bin_,dtype=dt,count=a['count']*n,offset=o).reshape(a['count'],n) if n>1 else np.frombuffer(bin_,dtype=dt,count=a['count'],offset=o)
    return arr
p=j['meshes'][0]['primitives'][0]
P=acc(p['attributes']['POSITION']).astype(np.float64); I=acc(p['indices']).astype(np.int64).reshape(-1,3)
print('verts',len(P),'tris',len(I))
# weld by position
q=np.round(P/1e-5).astype(np.int64)
_,uid=np.unique(q,axis=0,return_inverse=True); uid=uid.ravel()
par=np.arange(uid.max()+1)
def find(x):
    r=x
    while par[r]!=r: r=par[r]
    while par[x]!=r: par[x],x=r,par[x]
    return r
T=uid[I]
for a,b,c in T:
    ra,rb,rc=find(a),find(b),find(c)
    par[rb]=ra; par[rc]=ra if rc!=ra else ra
    par[find(c)]=find(a)
roots=np.array([find(x) for x in range(len(par))])
tri_comp=roots[T[:,0]]
comps,inv,counts=np.unique(tri_comp,return_inverse=True,return_counts=True)
print('components',len(comps))
order=np.argsort(-counts)
info=[]
for k in order:
    tris=I[inv==k]; pts=P[np.unique(tris)]
    mn,mx=pts.min(0),pts.max(0)
    info.append((int(counts[k]),mn,mx))
for c,mn,mx in info[:40]:
    print(c, np.round(mn,3), np.round(mx,3), 'center',np.round((mn+mx)/2,3))
np.save(sys.argv[2], inv); np.save(sys.argv[2]+'_order', order)
