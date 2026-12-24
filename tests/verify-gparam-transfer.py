"""Opt-in real GPARAM/MQB transplant proof; writes only to a fresh output folder."""
import argparse,copy,json,shutil,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from config import configure
from assets import run_native
from native_dof import inspect_gparam,load_native_dof,export_dof,effective_cut_profiles
from native_gparam import load_native_gparam,export_gparam
from gparam_transfer import canonicalize_gparam

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--bundle',required=True);ap.add_argument('--target',required=True);ap.add_argument('--donor',required=True);ap.add_argument('--output',required=True);ap.add_argument('--partial',action='store_true');a=ap.parse_args()
 c=configure();out=Path(a.output).resolve();out.mkdir(parents=True,exist_ok=False);bundle=Path(a.bundle).resolve()
 meta=run_native(c,'bundleRead',source=str(bundle),cache=str(out/'source-readback'));m=json.loads(Path(meta['mqb']).read_text('utf-8-sig'))
 target=inspect_gparam(a.target,c);donor=inspect_gparam(a.donor,c)
 p=dict(cgId=10000030,native=dict(source=str(bundle),metadata=meta),nativeDof=target,cuts=[dict(id=str(i),duration=row['Duration'],nativeCutIndex=i,camera={}) for i,row in enumerate(m['Cuts'])])
 common=load_native_gparam(p,c);p['nativeGparam']=common['data']
 for cut,config in zip(p['cuts'],common['cuts']):cut['nativeGparam']=config
 p['nativeDof']=donor
 for cut in p['cuts']:cut['camera']['nativeDof']=dict(mode='inherit',profileId=donor['profiles'][0]['id'],values=copy.deepcopy(donor['profiles'][0]['values']))
 # Preserve donor explicit camera-focus behaviour and a visible lens distinction.
 p['cuts'][0]['camera']['nativeDof']['values']['Lens F']=16.0
 if a.partial:
  copied=copy.deepcopy(p['cuts'][0]['camera']['nativeDof'])
  p['cuts'][0]['camera']['nativeDof']=dict(mode='inherit',profileId=target['profiles'][0]['id'],values=copy.deepcopy(target['profiles'][0]['values']))
  p['cuts'][0]['camera']['nativeDof']['values']['Lens F']=8.0
  p['cuts'][0]['camera']['clips']=[dict(start=10,end=20,camera=dict(nativeDof=copied))]
 before=copy.deepcopy(p);normalized=canonicalize_gparam(p,c);assert p==before
 assert normalized['nativeGparam']==before['nativeGparam'];assert normalized['nativeDof']['source']==target['source']
 results=[]
 for name in ('first','repeat'):
  folder=out/name;(folder/'cutscene').mkdir(parents=True);shutil.copyfile(bundle,folder/'cutscene/s10_00_0030.cutscenebnd.dcx')
  d=export_dof(normalized,folder,c);g=export_gparam(normalized,folder,c);assert d['originalRowsPreserved'] and g['originalRowsPreserved'];results.append((d,g))
 for relative in ('cutscene/s10_00_0030.cutscenebnd.dcx','param/drawparam/s10_00_0030.gparam.dcx'):
  assert (out/'first'/relative).read_bytes()==(out/'repeat'/relative).read_bytes()
 exported=out/'first/cutscene/s10_00_0030.cutscenebnd.dcx';rm=run_native(c,'bundleRead',source=str(exported),cache=str(out/'reimport-readback'))
 reimported=dict(native=dict(source=str(exported),metadata=rm),cuts=copy.deepcopy(p['cuts']))
 loaded=load_native_dof(reimported,c,str(out/'first/param/drawparam/s10_00_0030.gparam.dcx'))
 for actual,expected in zip(loaded['cuts'],normalized['cuts']):
  desired=effective_cut_profiles(expected,normalized['nativeDof']);observed=effective_cut_profiles(dict(duration=expected['duration'],camera=dict(nativeDof=actual)),loaded['data'])
  assert [(r['start'],r['end'],r['profile']['values']) for r in desired]==[(r['start'],r['end'],r['profile']['values']) for r in observed]
 assert all(r[0]['mqbOtherFieldsPreserved'] and r[0]['timedIntervalsVerified'] for r in results)
 # An unedited reimport uses its existing native segment references without
 # appending redundant rows/capsules on the next export.
 reimported['nativeDof']=loaded['data'];reimported['cgId']=p['cgId']
 for cut,config in zip(reimported['cuts'],loaded['cuts']):cut['camera']={'nativeDof':config}
 rereport=export_dof(reimported,out/'unchanged-reimport',c)
 assert not rereport['assigned']
 assert Path(rereport['gparam']).read_bytes()==(out/'first/param/drawparam/s10_00_0030.gparam.dcx').read_bytes()
 report=dict(passed=True,sourceProjectUnchanged=True,targetEnvironmentSnapshotPreserved=True,originalRowsPreserved=True,mqbOtherFieldsIncludingMasksPreserved=True,timedIntervalsVerified=True,partialOverlay=a.partial,repeatedExportByteExact=True,reimportLensAndFocusExact=True,unchangedReimportDoesNotAppendRows=True,cuts=len(p['cuts']),donor=donor['source']['sha256'],target=target['source']['sha256'],gameTested=False)
 (out/'result.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(report))
if __name__=='__main__':main()
