import unittest,sys,copy,tempfile,base64,hashlib
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from native_dof import export_dof
VALUES={'Enable':True,'UseCameraFocus':True,'Lens F':8.,'Av (絞り値)':1.,'FilmSize(mm)':.024,'NearEnd':0.,'NearStart':10.,'FarStart':100.,'FarEnd':200.,'FocusDist':100.,'LinearCoCFactorNear':1.,'LinearCoCFactorFar':1.}
class NativeDofOverlayTests(unittest.TestCase):
 def project(self):
  raw=b'test gparam snapshot';return dict(cgId=11039999,nativeDof=dict(source=dict(bytesBase64=base64.b64encode(raw).decode(),sha256=hashlib.sha256(raw).hexdigest()),profiles=[dict(id=10,values=copy.deepcopy(VALUES))]),cuts=[dict(duration=30,camera=dict(nativeDof=dict(mode='inherit',profileId=10,values=copy.deepcopy(VALUES))))])
 def overlay(self,start=0,end=30,mode='override',lens=16):return dict(start=start,end=end,camera=dict(nativeDof=dict(mode=mode,profileId=10,values=dict(VALUES,**{'Lens F':lens}))))
 def export(self,p):
  with tempfile.TemporaryDirectory() as folder,patch('native_dof.run_adapter',return_value={'passed':True}) as adapter:
   result=export_dof(p,folder,dict(templateBundle='template.dcx'));return result,adapter.call_args.kwargs
 def test_whole_cut_overlay_promotes_its_profile(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay()];before=copy.deepcopy(p)
  result,args=self.export(p);self.assertTrue(result['passed']);self.assertEqual(args['profiles'],[dict(index=0,profileId=10,values=dict(VALUES,**{'Lens F':16}))]);self.assertEqual(p,before)
 def test_partial_conflicting_overlay_exports_three_timed_intervals(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(10,20)]
  _,args=self.export(p);self.assertEqual([(r['start'],r['end'],r['values']['Lens F']) for r in args['profiles']],[(0,9,8),(10,20,16),(21,30,8)])
 def test_same_profile_values_allow_partial_override_inherit_and_profile_id_differences(self):
  p=self.project();overlay=self.overlay(10,20,lens=8);overlay['camera']['nativeDof']['profileId']=25;p['cuts'][0]['camera']['clips']=[overlay]
  _,args=self.export(p);self.assertEqual(args['profiles'],[])
 def test_no_overlays_keeps_existing_override_and_inherit_behavior(self):
  p=self.project();_,args=self.export(p);self.assertEqual(args['profiles'],[]);p['cuts'][0]['camera']['nativeDof']['mode']='override'
  _,args=self.export(p);self.assertEqual(args['profiles'][0]['values'],VALUES)
 def test_latest_full_cut_overlay_shadows_earlier_conflicts(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(10,20,lens=32),self.overlay(lens=16)]
  _,args=self.export(p);self.assertEqual(args['profiles'][0]['values']['Lens F'],16)
 def test_partial_override_after_full_overlay_retains_all_visible_intervals(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(lens=16),self.overlay(10,20,lens=32)]
  _,args=self.export(p);self.assertEqual([(r['start'],r['end'],r['values']['Lens F']) for r in args['profiles']],[(0,9,16),(10,20,32),(21,30,16)])
 def test_full_inherited_overlay_with_different_values_gets_explicit_assignment(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(mode='inherit',lens=16)]
  _,args=self.export(p);self.assertEqual(args['profiles'][0]['values']['Lens F'],16)
 def test_overlay_outside_cut_does_not_conflict_with_native_configuration(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(40,60,lens=32)]
  _,args=self.export(p);self.assertEqual(args['profiles'],[])
 def test_zero_length_conflict_at_inclusive_overlay_boundary_exports_one_frame(self):
  p=self.project();p['cuts'][0]['camera']['clips']=[self.overlay(30,30,lens=32)]
  _,args=self.export(p);self.assertEqual([(r['start'],r['end'],r['values']['Lens F']) for r in args['profiles']],[(0,29,8),(30,30,32)])
 def test_no_native_data_or_overlay_preserves_optional_dof_export(self):
  p=dict(cgId=11039999,cuts=[dict(duration=30,camera={})])
  with tempfile.TemporaryDirectory() as folder,patch('native_dof.run_adapter') as adapter:
   self.assertIsNone(export_dof(p,folder,{}));adapter.assert_not_called()
 def test_focus_only_blur_overlay_never_requires_gparam_override(self):
  p=self.project();p['cuts'][0]['camera']['focusClips']=[dict(start=10,end=20,blur=90,focus=[1,2,3])];_,args=self.export(p);self.assertEqual(args['profiles'],[])
if __name__=='__main__':unittest.main()
