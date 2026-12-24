import base64,copy,hashlib,sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from gparam_transfer import canonicalize_gparam
from native_dof import effective_cut_profile
from export_native import scene_signature
from test_native_dof_overlays import VALUES

def snapshot(raw):return dict(name='source.gparam.dcx',bytesBase64=base64.b64encode(raw).decode(),sha256=hashlib.sha256(raw).hexdigest())
class GparamTransferTests(unittest.TestCase):
 def fixture(self):
  donor=dict(VALUES,**{'Lens F':16.0});target=dict(VALUES,**{'Lens F':4.0})
  data=dict(profiles=[dict(id=30,values=target)],fields=[dict(name=k,type='BoolA' if type(v)is bool else 'Float') for k,v in target.items()])
  p=dict(fps=30,cgId=10000030,map='m10_00',anchor=[0,0,0],actors=[],assets={},nativeGparam=dict(source=snapshot(b'target'),groups=[{'key':'lighting'}]),nativeDof=dict(source=snapshot(b'donor'),profiles=[dict(id=70,values=donor)]),cuts=[dict(id='cut',name='cut0010',duration=30,actors={},events=[],camera=dict(nativeDof=dict(mode='inherit',profileId=70,values=donor),focusClips=[dict(start=0,end=30,focus=[1,2,3])]))])
  return p,data
 def normalize(self,p,data):
  with patch('native_dof.run_adapter',return_value=data):return canonicalize_gparam(p,{})
 def test_rebase_preserves_environment_and_donor_values_without_mutation(self):
  p,data=self.fixture();before=copy.deepcopy(p);out=self.normalize(p,data)
  self.assertEqual(p,before);self.assertEqual(out['nativeGparam'],p['nativeGparam']);self.assertEqual(out['nativeDof']['source'],p['nativeGparam']['source'])
  d=out['cuts'][0]['camera']['nativeDof'];self.assertEqual((d['mode'],d['profileId'],d['values']['Lens F']),('override',30,16.0));self.assertEqual(out['cuts'][0]['camera']['focusClips'],p['cuts'][0]['camera']['focusClips'])
  self.assertEqual(scene_signature(out),scene_signature(p));self.assertIs(canonicalize_gparam(out,{}),out)
 def test_full_overlay_and_base_rebased_and_signature_unchanged(self):
  p,data=self.fixture();p['cuts'][0]['camera']['clips']=[dict(start=0,end=30,camera=copy.deepcopy(p['cuts'][0]['camera']))];p['cuts'][0]['camera']['clips'][0]['camera']['nativeDof']['values']['FocusDist']=42.
  out=self.normalize(p,data);self.assertEqual(scene_signature(out),scene_signature(p));effective=effective_cut_profile(out['cuts'][0],out['nativeDof']);self.assertEqual(effective['values']['FocusDist'],42.)
 def test_missing_metadata_uses_explicit_camera_values(self):
  p,data=self.fixture();p.pop('nativeDof');out=self.normalize(p,data);self.assertEqual(out['cuts'][0]['camera']['nativeDof']['profileId'],30)
 def test_missing_values_resolve_donor_row(self):
  p,data=self.fixture();p['cuts'][0]['camera']['nativeDof'].pop('values');out=self.normalize(p,data);self.assertEqual(out['cuts'][0]['camera']['nativeDof']['values']['Lens F'],16.)
 def test_invalid_and_incompatible_fields_fail_without_mutation(self):
  for name,value in [('unknown',1.),('Enable',1),('Lens F',0.)]:
   p,data=self.fixture();p['cuts'][0]['camera']['nativeDof']['values'][name]=value;before=copy.deepcopy(p)
   with self.assertRaises(ValueError):self.normalize(p,data)
   self.assertEqual(p,before)
 def test_corrupt_snapshot_rejected_before_adapter(self):
  p,data=self.fixture();p['nativeGparam']['source']['sha256']='bad'
  with patch('native_dof.run_adapter') as adapter,self.assertRaises(ValueError):canonicalize_gparam(p,{})
  adapter.assert_not_called()
if __name__=='__main__':unittest.main()
