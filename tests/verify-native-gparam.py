"""Run explicitly with a native fixture; writes only to the supplied new output directory."""
import sys,json,copy,shutil,hashlib,argparse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from config import configure
from assets import run_native
from native_dof import inspect_gparam,export_dof
from native_gparam import load_native_gparam,export_gparam,run_adapter

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--bundle',required=True);ap.add_argument('--gparam',required=True);ap.add_argument('--output',required=True);a=ap.parse_args();c=configure();out=Path(a.output).resolve();out.mkdir(parents=True,exist_ok=False)
 source=Path(a.bundle).resolve();meta=run_native(c,'bundleRead',source=str(source),cache=str(out/'source-readback'));m=json.loads(Path(meta['mqb']).read_text('utf-8-sig'))
 dof=inspect_gparam(a.gparam,c);p=dict(cgId=10000030,native=dict(source=str(source),metadata=meta),nativeDof=dof,cuts=[dict(id=str(i),nativeCutIndex=i,duration=cut['Duration'],camera={}) for i,cut in enumerate(m['Cuts'])])
 common=load_native_gparam(p,c);p['nativeGparam']=common['data']
 for cut,config in zip(p['cuts'],common['cuts']):cut['nativeGparam']=config
 profile=dof['profiles'][0];p['cuts'][0]['camera']['nativeDof']=dict(mode='override',profileId=profile['id'],values=copy.deepcopy(profile['values']));p['cuts'][0]['camera']['nativeDof']['values']['Lens F']=4.0
 # Distinct per-cut values and native references for all supported groups.
 for index,cut in enumerate(p['cuts'][:2]):
  for group in p['nativeGparam']['groups']:
   cfg=cut['nativeGparam']['groups'][group['key']];cfg['mode']='override';field=next((f for f in group['fields'] if f['type']=='Float'),group['fields'][0]);value=cfg['values'][field['key']]
   if isinstance(value,dict):cfg['values'][field['key']]['X']+=index+.25
   elif field['type'].startswith('Int'):cfg['values'][field['key']]=index+1
   elif field['type']=='Float':cfg['values'][field['key']]+=index+.25
 def export(folder):
  (folder/'cutscene').mkdir(parents=True);shutil.copyfile(source,folder/'cutscene/s10_00_0030.cutscenebnd.dcx');dr=export_dof(p,folder,c);gr=export_gparam(p,folder,c);return dr,gr
 first=out/'first';dr,gr=export(first);second=out/'repeat';dr2,gr2=export(second)
 for relative in ['param/drawparam/s10_00_0030.gparam.dcx','cutscene/s10_00_0030.cutscenebnd.dcx']:
  assert (first/relative).read_bytes()==(second/relative).read_bytes(),relative+' repeated export is not deterministic'
 assert not set(r['id'] for r in dr['assigned'])&set(r['id'] for r in gr['assigned'])
 exported=first/'cutscene/s10_00_0030.cutscenebnd.dcx';rm=run_native(c,'bundleRead',source=str(exported),cache=str(out/'reimport-readback'));reimported=copy.deepcopy(p);reimported['native']={'source':str(exported),'metadata':rm};reimported['nativeDof']=inspect_gparam(first/'param/drawparam/s10_00_0030.gparam.dcx',c)
 reloaded=load_native_gparam(reimported,c)
 for assignment in gr['assigned']:
  cfg=reloaded['cuts'][assignment['index']]['groups'][assignment['group']];assert cfg['mode']=='inherit' and cfg['profileId']==assignment['id'] and not cfg['seedOnly']
 # Unsupported mappings and changed snapshot hashes fail explicitly.
 failed=0
 bad=copy.deepcopy(p);bad['cuts'][0]['nativeGparam']['groups']['unsupported']={'mode':'override','profileId':0,'values':{}}
 try:export_gparam(bad,out/'unsupported',c)
 except ValueError:failed+=1
 bad=copy.deepcopy(p);bad['nativeGparam']['source']['sha256']='0'*64
 try:export_gparam(bad,out/'bad-source',c)
 except ValueError:failed+=1
 assert failed==2
 report=dict(passed=True,groups=[g['name'] for g in p['nativeGparam']['groups']],cuts=len(p['cuts']),commonAssigned=gr['assigned'],dofAssigned=dr['assigned'],repeatedExportByteExact=True,reimportReferencesVerified=True,originalRowsPreserved=gr['originalRowsPreserved'],mqbOtherFieldsPreserved=gr['mqbOtherFieldsPreserved'],unsupportedRejected=True,gameTested=False)
 (out/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(report,ensure_ascii=True))
if __name__=='__main__':main()
