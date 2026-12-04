import json,struct,sys,numpy as np
exec(open('split.py').read().split("print('verts'")[0].replace("f=sys.argv[1]","f='gt/pieces_raw.glb'"))
inv=np.load('comp.npy'); order=np.load('comp_order.npy')
names=sys.argv[1].split(',')
I=acc(p['indices']).astype(np.uint32).reshape(-1,3)
newbin=bytearray(bin_)
while len(newbin)%4: newbin.append(0)
meshes=[];nodes=[]
for k,name in zip(order,names):
    tris=I[inv==k].ravel()
    off=len(newbin); newbin+=tris.tobytes()
    j['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(tris)*4,'target':34963})
    j['accessors'].append({'bufferView':len(j['bufferViews'])-1,'componentType':5125,'count':len(tris),'type':'SCALAR'})
    prim=dict(p); prim['indices']=len(j['accessors'])-1
    meshes.append({'name':name,'primitives':[prim]})
    nodes.append({'name':name,'mesh':len(meshes)-1})
j['meshes']=meshes; j['nodes']=nodes; j['scenes']=[{'nodes':list(range(len(nodes)))}]; j['scene']=0
j['buffers'][0]['byteLength']=len(newbin)
js=json.dumps(j).encode();
while len(js)%4: js+=b' '
out=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(newbin))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(newbin),0x004E4942)+bytes(newbin)
open('gt/pieces_split_raw.glb','wb').write(out)
print('ok')
