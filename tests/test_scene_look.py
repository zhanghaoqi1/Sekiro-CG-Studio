import copy,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from gparam_transfer import materialize_fresh_look
class SceneLookTests(unittest.TestCase):
 def test_fresh_inherit_is_explicit_without_changing_existing(self):
  d={'mode':'inherit','profileId':10,'values':{'Enable':True},'references':[{'id':10}]}
  g={'groups':{'lighting':{'mode':'inherit','profileId':10,'values':{'0':1.25},'references':[]}}}
  old={'duration':30,'nativeCutIndex':0,'camera':{'nativeDof':d},'nativeGparam':g}
  fresh={'camera':{},'duration':30,'actors':{}}
  p={'cuts':[old,fresh]};before=copy.deepcopy(p);out=materialize_fresh_look(p,{})
  self.assertEqual(p,before);self.assertEqual(out['cuts'][0],old)
  self.assertEqual(out['cuts'][1]['camera']['nativeDof']['mode'],'override')
  self.assertEqual(out['cuts'][1]['nativeGparam']['groups']['lighting']['mode'],'override')
 def test_fresh_user_overrides_survive(self):
  d={'mode':'override','profileId':10,'values':{'Enable':False}}
  p={'cuts':[{'camera':{'nativeDof':d},'nativeGparam':{'groups':{}}}]}
  self.assertEqual(materialize_fresh_look(p,{})['cuts'][0]['camera']['nativeDof'],d)
 def test_map_bank_inheritance_preserved_as_reference(self):
  from native_gparam import validate_overrides
  g={'mode':'inherit','profileId':0,'seedOnly':True,'values':{'0':123},'references':[{'kind':'begin','start':0,'bank':1,'id':0}]}
  p={'nativeGparam':{'groups':[{'key':'fog','selector':'Fog'}]},'cuts':[{'camera':{},'nativeGparam':{'groups':{'fog':g}}}]}
  result=materialize_fresh_look(p,{})
  self.assertEqual(result['cuts'][0]['nativeGparam']['groups']['fog']['mode'],'inherit')
  rows=validate_overrides(result);self.assertEqual((rows[0]['bank'],rows[0]['id']),(1,0));self.assertTrue(rows[0]['referenceOnly'])
if __name__=='__main__':unittest.main()
