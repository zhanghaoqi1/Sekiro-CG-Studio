"""Source-typed native environment groups, portable snapshots, per-cut native export."""
from pathlib import Path
import base64,hashlib,json,math,subprocess,uuid,copy
from native_dof import verify_snapshot
SELECTORS={'SSAO ':'Ssao','ShadowParam':'Shadow','Glow Filter ':'Glow','LightShaft':'LightShaft','LightSet':'Light','Fog':'Fog','Tone Map':'ToneMap','Bloom':'Bloom','ColorGrading':'ColorGrading','VolumetricFog':'VolumetricFog'}
def validate_value(t,v):
 if t in ('BoolA','BoolB'):
  if type(v) is not bool:raise ValueError('GPARAM 开关类型无效')
 elif t in ('Float2','Float3','Float4'):
  keys=list('XYZW'[:int(t[-1])])
  if not isinstance(v,dict) or set(v)!=set(keys):raise ValueError('GPARAM 向量类型无效')
  for x in v.values():validate_value('Float',x)
 elif t=='Float':
  if type(v) not in (int,float) or not math.isfinite(v) or abs(v)>3.4028234663852886e38:raise ValueError('GPARAM Float32 数值无效')
 elif t in ('IntA','IntB'):
  if type(v) is not int or not -2147483648<=v<=2147483647:raise ValueError('GPARAM Int32 数值无效')
 else:raise ValueError('暂不支持 GPARAM 类型 '+str(t))

def validate_overrides(project):
 data=project.get('nativeGparam');groups={g['key']:g for g in (data or {}).get('groups',[])};rows=[]
 for index,cut in enumerate(project['cuts']):
  for key,d in cut.get('nativeGparam',{}).get('groups',{}).items():
   if d.get('mode')=='inherit':
    if cut.get('nativeCutIndex') is None and d.get('seedOnly'):
     refs=d.get('references',[])
     if any(r.get('animated') for r in refs):raise ValueError('新建分镜的外部 GPARAM 含动画引用，不能静默替换')
     ref=next((r for r in refs if r['kind']=='begin' and r['start']==0 and r['bank']>=0 and r['id']>=0),None)
     if ref is not None:rows.append(dict(index=index,group=key,selector=groups[key]['selector'],referenceOnly=True,bank=ref['bank'],id=ref['id']))
    continue
   if d.get('mode')!='override' or key not in groups:raise ValueError('请读取匹配的原生 GPARAM 分组')
   group=groups[key];fields={f['key']:f for f in group['fields']};values=d.get('values',{})
   if type(d.get('profileId')) is not int or not any(p['id']==d['profileId'] for p in group['profiles']):raise ValueError('GPARAM 源编号无效')
   if set(values)!=set(fields):raise ValueError('GPARAM 字段缺失或包含未知字段')
   for k,v in values.items():validate_value(fields[k]['type'],v)
   rows.append(dict(index=index,group=key,selector=group.get('selector'),profileId=d['profileId'],values=values))
 return rows

def run_adapter(c,action,**args):
 from config import ROOT
 folder=ROOT/'work/native-gparam/requests';folder.mkdir(parents=True,exist_ok=True);req=folder/(uuid.uuid4().hex+'.json');res=req.with_suffix('.result.json')
 req.write_text(json.dumps(dict(c,action=action,result=str(res),selectors=SELECTORS,**args),ensure_ascii=False),encoding='utf8')
 p=subprocess.run([c['powershell'],'-NoProfile','-File',str(Path(__file__).with_name('gparam_native.ps1')),'-Request',str(req)],capture_output=True,text=True,encoding='utf8',errors='replace',creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if p.returncode:raise ValueError((p.stderr or p.stdout)[-5000:])
 return json.loads(res.read_text('utf-8-sig'))

def load_native_gparam(project,c,path=None,internal=False):
 from native_dof import load_native_dof
 from assets import run_native
 from config import ROOT
 # Reuse DOF discovery and require a single shared immutable source when present.
 if not path and project.get('nativeGparam'):snapshot=project['nativeGparam']['source'];b=verify_snapshot(snapshot)
 elif not path and project.get('nativeDof'):snapshot=project['nativeDof']['source'];b=verify_snapshot(snapshot)
 else:
  dof=load_native_dof(project,c,path);snapshot=dof['data']['source'];b=verify_snapshot(snapshot)
 if (path or not project.get('nativeGparam')) and project.get('nativeDof') and project['nativeDof']['source']['sha256']!=snapshot['sha256']:raise ValueError('通用参数和景深必须读取同一 GPARAM 源；请先重新读取景深源')
 data=run_adapter(c,'read',snapshot=snapshot);data.update(schemaVersion=1,source=snapshot)
 native=project.get('native') or {};mqb=(native.get('metadata') or {}).get('mqb')
 if not mqb or not Path(mqb).is_file():mqb=run_native(c,'bundleRead',source=native.get('source') or c['templateBundle'],cache=str(ROOT/'work/native-gparam/source'/uuid.uuid4().hex))['mqb']
 m=json.loads(Path(mqb).read_text('utf-8-sig'));cuts=[]
 inherited_index=0
 for i,cut in enumerate(project['cuts']):
  if cut.get('nativeCutIndex') is not None:inherited_index=cut['nativeCutIndex']
  source=m['Cuts'][min(inherited_index,len(m['Cuts'])-1)];configs={}
  for g in data['groups']:
   refs=[]
   for tl in source['Timelines']:
    for d in tl['Dispositions']:
     if m.get('Resources') and m['Resources'][d['ResourceIndex']].get('Unk48')==187:continue
     fields={f['Name']:f for f in d.get('CustomData',[])};sel=g['selector']
     for kind in ('begin','end'):
      k=kind+sel+'Id'
      if k in fields:refs.append(dict(kind=kind,start=d['StartFrame'],bank=fields.get(kind+sel+'Bank',{}).get('Value',-1),id=fields[k]['Value'],animated=bool(fields[k].get('Sequences'))))
   ids={p['id'] for p in g['profiles']}
   for r in refs:
    if r['bank']==0 and r['id']>=0 and r['id'] not in ids:raise ValueError(g['name']+' 源配置缺少原 CG 引用编号 '+str(r['id']))
   ref=next((r for r in refs if r['kind']=='begin' and r['bank']==0 and r['id'] in ids and r['start']==0),None)
   p=next((p for p in g['profiles'] if ref and p['id']==ref['id']),g['profiles'][0])
   configs[g['key']]=dict(mode='inherit',profileId=p['id'],values=copy.deepcopy(p['values']),references=refs,seedOnly=ref is None)
  cuts.append(dict(groups=configs))
 return dict(data=data,cuts=cuts,lightMovie=m) if internal else dict(data=data,cuts=cuts)

def export_gparam(project,output,c,*,standalone=False):
 from export_native import native_name
 rows=validate_overrides(project);data=project.get('nativeGparam')
 from actor_lights import prepare
 edits=prepare(project,rows,validate_value)
 if not data:return None
 verify_snapshot(data['source'])
 if project.get('nativeDof') and project['nativeDof']['source']['sha256']!=data['source']['sha256']:raise ValueError('通用参数和景深 GPARAM 源快照不同，不能合并导出')
 name=native_name(project['cgId']);target=Path(output)/'param/drawparam'/(name+'.gparam.dcx')
 return run_adapter(c,'export',standalone=standalone,snapshot=data['source'],rows=rows,lightEdits=edits,source=str(target) if target.is_file() else None,output=str(output),name=name,templateBundle=c['templateBundle'])

def auto_import(project,c):
 try:
  result=load_native_gparam(project,c,internal=True)
  project['nativeGparam']=result['data']
  for cut,config in zip(project['cuts'],result['cuts']):cut['nativeGparam']=config
  from actor_lights import import_lights
  import_lights(project,result['data'],result['lightMovie'])
 except ValueError:pass # An optional or unsupported sidecar cannot block scene import.
