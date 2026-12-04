# Separa el set combinado en una malla por pieza, cada una con sus propios vértices,
# centrada en su peana (x,z) y apoyada en y=0.
import json,struct,numpy as np
f='gt/pieces_split_raw.glb'
b=open(f,'rb').read()
jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); bin_=b[20+jl+8:]
def acc(i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    dt={5126:np.float32,5125:np.uint32,5123:np.uint16}[a['componentType']]
    st=bv.get('byteStride',0); off=bv.get('byteOffset',0)+a.get('byteOffset',0)
    isz=np.dtype(dt).itemsize*n
    if st and st!=isz:
        raw=np.frombuffer(bin_,np.uint8,count=st*(a['count']-1)+isz,offset=off)
        rows=np.lib.stride_tricks.as_strided(raw,shape=(a['count'],isz),strides=(st,1))
        return np.ascontiguousarray(rows).view(dt).reshape(a['count'],n)
    return np.frombuffer(bin_,dt,count=a['count']*n,offset=off).reshape(a['count'],n)
attrs=j['meshes'][0]['primitives'][0]['attributes']
A={k:acc(v) for k,v in attrs.items()}
out=bytearray(); bvs=[]; accs=[]; meshes=[]; nodes=[]
def push(arr,typ,ct,target):
    global out
    while len(out)%4: out.append(0)
    o=len(out); data=np.ascontiguousarray(arr).tobytes(); out+=data
    bvs.append({'buffer':0,'byteOffset':o,'byteLength':len(data),'target':target})
    a={'bufferView':len(bvs)-1,'componentType':ct,'count':len(arr),'type':typ}
    if typ=='VEC3' and ct==5126: a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
    accs.append(a); return len(accs)-1
for m in j['meshes']:
    I=acc(m['primitives'][0]['indices']).ravel()
    used,remap=np.unique(I,return_inverse=True)
    P=A['POSITION'][used].astype(np.float32).copy()
    lo,hi=P.min(0),P.max(0); h=hi[1]-lo[1]
    base=P[P[:,1]<lo[1]+0.06*h]
    c=(base.min(0)+base.max(0))/2
    P[:,0]-=c[0]; P[:,2]-=c[2]; P[:,1]-=lo[1]
    pa={'POSITION':push(P,'VEC3',5126,34962)}
    for k in attrs:
        if k=='POSITION': continue
        arr=A[k][used].astype(np.float32)
        pa[k]=push(arr,{2:'VEC2',3:'VEC3',4:'VEC4'}[arr.shape[1]],5126,34962)
    ix=push(remap.astype(np.uint32).reshape(-1,1),'SCALAR',5125,34963)
    prim={'attributes':pa,'indices':ix,'material':0,'mode':4}
    meshes.append({'name':m['name'],'primitives':[prim]}); nodes.append({'name':m['name'],'mesh':len(meshes)-1})
    print(m['name'],len(used),'verts',len(I)//3,'tris')
# conservar imágenes/texturas: copiar sus bufferViews
for img in j.get('images',[]):
    bv=j['bufferViews'][img['bufferView']]; data=bin_[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']]
    while len(out)%4: out.append(0)
    o=len(out); out+=data; bvs.append({'buffer':0,'byteOffset':o,'byteLength':len(data)}); img['bufferView']=len(bvs)-1
j['bufferViews']=bvs; j['accessors']=accs; j['meshes']=meshes; j['nodes']=nodes
j['scenes']=[{'nodes':list(range(len(nodes)))}]; j['scene']=0; j['buffers']=[{'byteLength':len(out)}]
js=json.dumps(j).encode()
while len(js)%4: js+=b' '
while len(out)%4: out.append(0)
blob=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(out))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(out),0x004E4942)+bytes(out)
open('gt/pieces_sep_raw.glb','wb').write(blob); print('ok',len(blob))
