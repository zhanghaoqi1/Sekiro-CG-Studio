"""Native TAG0 scene writer using the verified cutscene's own TYPE schema."""
from pathlib import Path
import sys,struct,collections,bisect,json
import numpy as np
from soulstruct.havok.tagfile.unpacker import TagFileUnpacker
from soulstruct.utilities.binary import BinaryReader

def sections(raw,start,end):
    result={}
    while start<end:
        size=struct.unpack_from('>I',raw,start)[0]&0x3fffffff
        assert size>=8 and start+size<=end,(start,size,end)
        name=raw[start+4:start+8].decode('ascii');result[name]=(start,start+8,start+size);start+=size
    assert start==end
    return result

def section(name,data,leaf=True):
    return struct.pack('>I',len(data)+8 | (0x40000000 if leaf else 0))+name.encode('ascii')+data

class Schema:
    def __init__(self,path):
        self.raw=Path(path).read_bytes();u=TagFileUnpacker();u.unpack(BinaryReader(self.raw),types_only=True)
        self.types=u.hk_type_infos;self.top=sections(self.raw,8,len(self.raw))
        _,s,e=self.top['DATA'];self.data=self.raw[s:e]
        self.index=sections(self.raw,self.top['INDX'][1],self.top['INDX'][2]);_,s,e=self.index['ITEM']
        self.items=[struct.unpack_from('<III',self.raw,p) for p in range(s,e,12)]
        _,s,e=self.index['PTCH'];self.patches=[]
        while s<e:
            ti,n=struct.unpack_from('<II',self.raw,s);s+=8
            self.patches.extend((ti,p) for p in struct.unpack_from('<'+'I'*n,self.raw,s));s+=4*n
        assert s==e
    def tid(self,name,template=None):
        matches=[i for i,t in enumerate(self.types) if t and t.name==name and (template is None or any(x.value==template for x in t.templates))]
        assert len(matches)==1,(name,template,matches)
        return matches[0]
    def member(self,name,member):
        return next(m for m in self.types[self.tid(name)].members if m.name==member)
    def payload(self,i):
        _,off,n=self.items[i];later=[x[1] for x in self.items[1:] if x[1]>off]
        return self.data[off:min(later,default=len(self.data))]
    def chunk(self,name):
        a,_,e=self.top[name];return self.raw[a:e]

class Graph:
    def __init__(self,schema):self.schema=schema;self.items=[None]
    def add(self,ti,payload,length=1,is_ptr=False,align=16):
        self.items.append({'type':ti,'data':bytearray(payload),'length':length,'ptr':is_ptr,'align':align,'patches':[]})
        return len(self.items)-1
    def obj(self,name):
        ti=self.schema.tid(name);return self.add(ti,bytes(self.schema.types[ti].byte_size),is_ptr=True)
    def string(self,value):
        data=value.encode('utf-8')+b'\0';return self.add(self.schema.tid('char'),data,len(data),align=1)
    def ptr(self,item,offset,target,type_index):
        assert 0<target<len(self.items)
        struct.pack_into('<Q',self.items[item]['data'],offset,target)
        self.items[item]['patches'].append((type_index,offset))
    def member_ptr(self,item,class_name,member,target):
        m=self.schema.member(class_name,member);self.ptr(item,m.offset,target,m.type_index)
    def pack(self):
        data=bytearray();entries=bytearray(12);patches=collections.defaultdict(list)
        for item in self.items[1:]:
            data.extend(bytes((-len(data))%item['align']));off=len(data);data.extend(item['data'])
            entries.extend(struct.pack('<III',item['type'] | (0x10000000 if item['ptr'] else 0x20000000),off,item['length']))
            for ti,p in item['patches']:patches[ti].append(off+p)
        data.extend(bytes((-len(data))%16))
        patch_bytes=b''.join(struct.pack('<II',ti,len(offsets))+struct.pack('<'+'I'*len(offsets),*offsets) for ti,offsets in sorted(patches.items()))
        index=section('INDX',section('ITEM',entries)+section('PTCH',patch_bytes),False)
        return section('TAG0',self.schema.chunk('SDKV')+section('DATA',data)+self.schema.chunk('TYPE')+index,False)

def repack_template(schema):
    g=Graph(schema);offsets=sorted((x[1],i) for i,x in enumerate(schema.items) if i)
    starts=[x[0] for x in offsets]
    assert len(starts)==len(set(starts))
    for i,(info,off,n) in enumerate(schema.items[1:],1):
        g.add(info&0xffffff,schema.payload(i),n,bool(info&0x10000000))
    for ti,off in schema.patches:
        _,i=offsets[bisect.bisect_right(starts,off)-1];local=off-schema.items[i][1]
        assert local+8<=len(g.items[i]['data'])
        g.items[i]['patches'].append((ti,local))
    return g.pack()

def build_scene(schema,description,arrays):
    g=Graph(schema);root=g.obj('hkRootLevelContainer');assert root==1
    variants=g.add(schema.tid('hkRootLevelContainer::NamedVariant'),bytes(24),1)
    container=g.obj('hkaAnimationContainer')
    g.member_ptr(root,'hkRootLevelContainer','namedVariants',variants)
    for field,text in [('name','Merged Animation Container'),('className','hkaAnimationContainer')]:
        m=schema.member('hkRootLevelContainer::NamedVariant',field);g.ptr(variants,m.offset,g.string(text),m.type_index)
    m=schema.member('hkRootLevelContainer::NamedVariant','variant');g.ptr(variants,m.offset,container,m.type_index)
    skeletons=[];animations=[];bindings=[]
    actors=description['actors']+[{'name':'cam0010','bones':['cam0010'],'parents':[-1],'reference_pose':[[[0,0,0,0],[0,0,0,1],[1,1,1,0]]]}]
    for actor in actors:
        name=actor['name'];nt=len(actor['bones']);samples=np.asarray(arrays[name],dtype='<f4');nf=1 if name=='cam0010' else 0
        assert samples.shape==(description['frames'],nt,3,4)
        skeleton=g.obj('hkaSkeleton');skeletons.append(skeleton)
        g.member_ptr(skeleton,'hkaSkeleton','name',g.string(name))
        parents=g.add(schema.tid('hkInt16'),np.array(actor['parents'],dtype='<i2').tobytes(),nt,align=2)
        g.member_ptr(skeleton,'hkaSkeleton','parentIndices',parents)
        bones=g.add(schema.tid('hkaBone'),bytes(16*nt),nt,align=8)
        for i,bone in enumerate(actor['bones']):g.ptr(bones,i*16,g.string(bone),schema.tid('hkStringPtr'))
        g.member_ptr(skeleton,'hkaSkeleton','bones',bones)
        ref=np.array(actor['reference_pose'],dtype='<f4');assert ref.shape==(nt,3,4)
        g.member_ptr(skeleton,'hkaSkeleton','referencePose',g.add(schema.tid('hkQsTransformf'),ref.tobytes(),nt))
        if nf:
            slots=g.add(schema.tid('hkStringPtr'),bytes(8),1,align=8)
            g.ptr(slots,0,g.string(name+'_FOV'),schema.tid('hkStringPtr'))
            g.member_ptr(skeleton,'hkaSkeleton','floatSlots',slots)
            g.member_ptr(skeleton,'hkaSkeleton','referenceFloats',g.add(schema.tid('hkReal'),np.array([arrays[name+'_floats'][0,0]],dtype='<f4').tobytes(),1,align=4))
        animation=g.obj('hkaInterleavedUncompressedAnimation');animations.append(animation)
        struct.pack_into('<ifii',g.items[animation]['data'],24,1,description['duration'],nt,nf)
        annotation_type=schema.tid('hkaAnnotationTrack')
        annotation_size=schema.types[annotation_type].byte_size
        annotations=g.add(annotation_type,bytes(annotation_size*nt),nt,align=8)
        track_member=schema.member('hkaAnnotationTrack','trackName')
        for i,bone in enumerate(actor['bones']):g.ptr(annotations,i*annotation_size+track_member.offset,g.string(bone),track_member.type_index)
        g.member_ptr(animation,'hkaAnimation','annotationTracks',annotations)
        transform_array=g.add(schema.tid('hkQsTransformf'),samples.tobytes(),len(samples)*nt)
        g.member_ptr(animation,'hkaInterleavedUncompressedAnimation','transforms',transform_array)
        if nf:g.member_ptr(animation,'hkaInterleavedUncompressedAnimation','floats',g.add(schema.tid('hkReal'),np.asarray(arrays[name+'_floats'],dtype='<f4').tobytes(),description['frames'],align=4))
        binding=g.obj('hkaAnimationBinding');bindings.append(binding)
        g.member_ptr(binding,'hkaAnimationBinding','originalSkeletonName',g.string(name))
        g.member_ptr(binding,'hkaAnimationBinding','animation',animation)
        g.member_ptr(binding,'hkaAnimationBinding','transformTrackToBoneIndices',g.add(schema.tid('hkInt16'),np.arange(nt,dtype='<i2').tobytes(),nt,align=2))
        if nf:g.member_ptr(binding,'hkaAnimationBinding','floatTrackToFloatSlotIndices',g.add(schema.tid('hkInt16'),np.array([0],dtype='<i2').tobytes(),1,align=2))
    for member,objects,target_type in [('skeletons',skeletons,'hkaSkeleton'),('animations',animations,'hkaAnimation'),('bindings',bindings,'hkaAnimationBinding')]:
        ti=schema.tid('hkRefPtr',schema.tid(target_type));a=g.add(ti,bytes(8*len(objects)),len(objects),align=8)
        for i,obj in enumerate(objects):g.ptr(a,i*8,obj,ti)
        g.member_ptr(container,'hkaAnimationContainer',member,a)
    return g.pack()

def check_pointer_graph(path):
    s=Schema(path);ranges=[]
    for info,off,n in s.items[1:]:assert info&0xffffff<len(s.types) and off<len(s.data) and n>0
    for ti,p in s.patches:
        assert ti<len(s.types) and p+8<=len(s.data)
        index=struct.unpack_from('<Q',s.data,p)[0];assert 0<index<len(s.items),(ti,p,index)
    return {'item_count':len(s.items)-1,'patch_count':len(s.patches),'pointer_graph_valid':True}

def annotation_names(path):
    s=Schema(path);result={}
    def ptr(item,field):
        off=s.items[item][1]+field;return struct.unpack_from('<Q',s.data,off)[0]
    def string(index):
        _,off,n=s.items[index];return s.data[off:off+n].split(b'\0')[0].decode('utf-8')
    for i,(info,off,n) in enumerate(s.items):
        if not i or info&0xffffff!=s.tid('hkaAnimationBinding'):continue
        name=string(ptr(i,s.member('hkaAnimationBinding','originalSkeletonName').offset))
        animation=ptr(i,s.member('hkaAnimationBinding','animation').offset)
        tracks=ptr(animation,s.member('hkaAnimation','annotationTracks').offset)
        assert tracks and s.items[tracks][0]&0xffffff==s.tid('hkaAnnotationTrack')
        size=s.types[s.tid('hkaAnnotationTrack')].byte_size
        base=s.items[tracks][1];field=s.member('hkaAnnotationTrack','trackName').offset
        result[name]=[string(struct.unpack_from('<Q',s.data,base+j*size+field)[0]) for j in range(s.items[tracks][2])]
    return result

