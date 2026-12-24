import copy,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from native_dof import effective_cut_profiles
import test_native_dof_overlays as fixtures

class DofSegmentsTests(unittest.TestCase):
 def setUp(self):self.fixture=fixtures.NativeDofOverlayTests();self.p=self.fixture.project()
 def rows(self,p=None):return [(r['start'],r['end'],r['profile']['values']['Lens F']) for r in effective_cut_profiles((p or self.p)['cuts'][0],(p or self.p)['nativeDof'])]
 def test_destination_beats_legacy_overlay_without_losing_explicit_look(self):
  clip=self.fixture.overlay(0,20,lens=16)
  base=self.p['cuts'][0]['camera']['nativeDof']
  self.p['cuts'][0]['camera']['clips']=[clip]
  d=clip['camera']['nativeDof'];d['references']=[]
  self.assertEqual(self.rows()[0][2],base['values']['Lens F'])
  d['transplantedFrom']={'name':'explicit'}
  self.assertEqual(self.rows()[0][2],16)
 def test_imported_intervals_preserved_and_base_override_replaces_them(self):
  base=self.p['cuts'][0]['camera']['nativeDof'];base['segments']=[dict(start=0,end=9,**copy.deepcopy(base)),dict(start=10,end=30,mode='inherit',profileId=10,values=dict(base['values'],**{'Lens F':32}))]
  self.assertEqual(self.rows(),[(0,9,8),(10,30,32)]);base['mode']='override';self.assertEqual(self.rows(),[(0,30,8)])
 def test_fractional_boundaries_use_inclusive_integer_samples(self):
  self.p['cuts'][0]['camera']['clips']=[self.fixture.overlay(10.2,20.7)];self.assertEqual(self.rows(),[(0,10,8),(11,20,16),(21,30,8)])
 def test_last_overlay_wins_at_touching_endpoints(self):
  self.p['cuts'][0]['camera']['clips']=[self.fixture.overlay(0,15,lens=16),self.fixture.overlay(15,30,lens=32)];self.assertEqual(self.rows(),[(0,14,16),(15,30,32)])
 def test_duration335_overlay0to300_keeps_target_tail(self):
  self.p['cuts'][0]['duration']=335;self.p['cuts'][0]['camera']['clips']=[self.fixture.overlay(0,300)];self.assertEqual(self.rows(),[(0,300,16),(301,335,8)])
 def test_nested_native_intervals_inside_overlay(self):
  clip=self.fixture.overlay(0,20,mode='inherit',lens=16);clip['camera']['nativeDof']['segments']=[dict(start=5,end=15,mode='inherit',profileId=10,values=dict(clip['camera']['nativeDof']['values'],**{'Lens F':32}))];self.p['cuts'][0]['camera']['clips']=[clip]
  self.assertEqual(self.rows(),[(0,4,16),(5,15,32),(16,20,16),(21,30,8)])
 def test_unchanged_imported_intervals_do_not_append_native_profiles(self):
  base=self.p['cuts'][0]['camera']['nativeDof'];second=dict(base['values'],**{'Lens F':32});self.p['nativeDof']['profiles'].append(dict(id=20,values=second))
  base['segments']=[dict(start=0,end=9,mode='inherit',profileId=10,values=copy.deepcopy(base['values'])),dict(start=10,end=30,mode='inherit',profileId=20,values=second)]
  base['references']=[dict(kind='begin',bank=0,id=10,start=0,end=9),dict(kind='begin',bank=0,id=20,start=10,end=30)]
  _,args=self.fixture.export(self.p);self.assertEqual(args['profiles'],[])
if __name__=='__main__':unittest.main()
